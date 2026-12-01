
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const qrTokenService = require('./qrTokenService');

const MAX_TX_RETRIES = 3;

const TRANSITIONS = {
  CHECK_IN: {
    from: 'PLANNED',
    to: 'CHECKED_IN',
    timestampField: 'checkedInAt',
    scanType: 'CHECK_IN',
  },
  CHECK_OUT: {
    from: 'CHECKED_IN',
    to: 'CHECKED_OUT',
    timestampField: 'checkedOutAt',
    scanType: 'CHECK_OUT',
  },
};

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function invalidState(message = 'Ziyaret mevcut durumundan bu işleme geçirilemez.') {
  return httpError(409, 'INVALID_STATE', message);
}

async function runSerializable(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (error.code !== 'P2034') {
        throw error;
      }

      if (attempt >= MAX_TX_RETRIES) {
        throw httpError(
          409,
          'TRANSACTION_CONFLICT',
          'İşlem çakıştı, lütfen tekrar deneyin.'
        );
      }
    }
  }
}

async function logInvalidState({
  tokenId,
  scannedById,
  scanType,
  ipAddress,
}) {
  try {
    await prisma.qrScanLog.create({
      data: {
        qrTokenId: tokenId,
        scannedById,
        scanType,
        result: 'REJECTED_INVALID_STATE',
        reason: 'INVALID_STATE',
        ipAddress,
      },
    });
  } catch (error) {
    // Log hatası asıl işlem hatasını değiştirmemelidir.
  }
}

async function processQrTransition({
  qr,
  scanType,
  scannedById = null,
  ipAddress = null,
}) {
  const transition = TRANSITIONS[scanType];

  if (!transition) {
    throw httpError(422, 'QR_INVALID', 'QR işlem türü geçersiz.');
  }

  let qrResult = null;

  try {
    return await runSerializable(async (tx) => {
      qrResult = await qrTokenService.verifyAndConsume({
        qr,
        scanType,
        scannedById,
        ipAddress,
        db: tx,
        logDb: prisma,
      });

      const visit = await tx.visit.findUnique({
        where: { id: qrResult.visitId },
      });

      if (!visit) {
        throw httpError(404, 'VISIT_NOT_FOUND', 'Ziyaret bulunamadı.');
      }

      if (visit.status !== transition.from) {
        throw invalidState();
      }

      const now = new Date();

      const updated = await tx.visit.updateMany({
        where: {
          id: visit.id,
          status: transition.from,
        },
        data: {
          status: transition.to,
          [transition.timestampField]: now,
        },
      });

      if (updated.count !== 1) {
        throw invalidState();
      }

      return tx.visit.findUnique({
        where: { id: visit.id },
      });
    });
  } catch (error) {
    // Transaction geri alındıktan sonra başarısız durum geçişini logla.
    if (error.code === 'INVALID_STATE' && qrResult) {
      await logInvalidState({
        tokenId: qrResult.tokenId,
        scannedById,
        scanType,
        ipAddress,
      });
    }

    throw error;
  }
}

async function checkIn({ qr, scannedById = null, ipAddress = null }) {
  return processQrTransition({
    qr,
    scanType: 'CHECK_IN',
    scannedById,
    ipAddress,
  });
}

async function checkOut({ qr, scannedById = null, ipAddress = null }) {
  return processQrTransition({
    qr,
    scanType: 'CHECK_OUT',
    scannedById,
    ipAddress,
  });
}

async function cancelVisit(visitId) {
  if (!visitId) {
    throw httpError(400, 'INVALID_VISIT_ID', 'Ziyaret bilgisi geçersiz.');
  }

  return runSerializable(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
    });

    if (!visit) {
      throw httpError(404, 'VISIT_NOT_FOUND', 'Ziyaret bulunamadı.');
    }

    if (visit.status !== 'PLANNED') {
      throw invalidState(
        'Yalnızca planlanmış ziyaretler iptal edilebilir.'
      );
    }

    const updated = await tx.visit.updateMany({
      where: {
        id: visitId,
        status: 'PLANNED',
      },
      data: {
        status: 'CANCELLED',
      },
    });

    if (updated.count !== 1) {
      throw invalidState();
    }

    await tx.qrToken.updateMany({
      where: {
        visitId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    await tx.invitation.updateMany({
      where: {
        visitId,
        status: { in: ['PENDING', 'SENT'] },
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
      },
    });

    return tx.visit.findUnique({
      where: { id: visitId },
    });
  });
}

module.exports = {
  checkIn,
  checkOut,
  cancelVisit,
};
