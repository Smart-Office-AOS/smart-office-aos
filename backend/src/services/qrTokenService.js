
const crypto = require('crypto');
const prisma = require('../config/prisma');

const QR_PREFIX = 'aos1';
const QR_SECRET_BYTES = 32;

const ERROR_CODES = {
  QR_INVALID: 422,
  QR_EXPIRED: 422,
  QR_NOT_YET_VALID: 422,
  QR_REVOKED: 422,
  QR_USED: 409,
};

function httpError(code, message) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = ERROR_CODES[code] || 422;
  return error;
}

function hashSecret(secret) {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function safeHashEqual(receivedSecret, storedHash) {
  if (
    typeof storedHash !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(storedHash)
  ) {
    return false;
  }

  const receivedHash = Buffer.from(hashSecret(receivedSecret), 'hex');
  const savedHash = Buffer.from(storedHash, 'hex');

  return crypto.timingSafeEqual(receivedHash, savedHash);
}

function parseQr(qr) {
  if (typeof qr !== 'string') {
    throw httpError('QR_INVALID', 'QR kodu geçersiz.');
  }

  const parts = qr.split('.');

  if (
    parts.length !== 3 ||
    parts[0] !== QR_PREFIX ||
    !parts[1] ||
    !/^[A-Za-z0-9_-]+$/.test(parts[2])
  ) {
    throw httpError('QR_INVALID', 'QR kodu geçersiz.');
  }

  return {
    tokenId: parts[1],
    secret: parts[2],
  };
}

function generateSecret() {
  return crypto.randomBytes(QR_SECRET_BYTES).toString('base64url');
}

async function createToken({
  visitId,
  type,
  validFrom,
  validUntil,
  db = prisma,
}) {
  const secret = generateSecret();

  const token = await db.qrToken.create({
    data: {
      visitId,
      type,
      tokenHash: hashSecret(secret),
      validFrom,
      validUntil,
    },
  });

  return {
    id: token.id,
    type: token.type,
    qr: `${QR_PREFIX}.${token.id}.${secret}`,
    validFrom: token.validFrom,
    validUntil: token.validUntil,
  };
}

// K2 (Hafta 3 ekip kararı): QR geçerlilik pencereleri ziyaret saatlerinden türetilir.
// Giriş: başlangıçtan 30 dk önce … bitişten 30 dk sonra (erken/geç gelen ziyaretçi).
// Çıkış: başlangıçtan 30 dk önce … bitişten 4 sa sonra (uzayan toplantıda çalışmaya devam eder).
// Çıkış da giriş kadar erken açılır (#85): erken girip başlangıçtan önce ayrılan ziyaretçi
// QR ile çıkabilsin. Girişsiz çıkışı durum makinesi engellediği için erken açılması
// güvenliği değiştirmez.
const MINUTE_MS = 60 * 1000;
const EARLY_OPEN_MS = 30 * MINUTE_MS;
const CHECK_IN_LATE_MS = 30 * MINUTE_MS;
const CHECK_OUT_LATE_MS = 4 * 60 * MINUTE_MS;

function validityWindows(scheduledStart, scheduledEnd) {
  const start = new Date(scheduledStart).getTime();
  const end = new Date(scheduledEnd).getTime();

  return {
    CHECK_IN: {
      validFrom: new Date(start - EARLY_OPEN_MS),
      validUntil: new Date(end + CHECK_IN_LATE_MS),
    },
    CHECK_OUT: {
      validFrom: new Date(start - EARLY_OPEN_MS),
      validUntil: new Date(end + CHECK_OUT_LATE_MS),
    },
  };
}

function isValidWindow({ validFrom, validUntil } = {}) {
  return (
    validFrom instanceof Date &&
    validUntil instanceof Date &&
    !Number.isNaN(validFrom.getTime()) &&
    !Number.isNaN(validUntil.getTime()) &&
    validUntil > validFrom
  );
}

// İki token üretir. Ziyaret akışı scheduledStart/scheduledEnd verir ve K2 pencereleri
// uygulanır; validFrom/validUntil verilirse iki token da tam o aralıkta geçerli olur
// (testlerde belirli bir zaman durumunu kurmak için).
async function generateForVisit({
  visitId,
  scheduledStart,
  scheduledEnd,
  validFrom,
  validUntil,
  db = prisma,
}) {
  const fromSchedule = scheduledStart !== undefined || scheduledEnd !== undefined;

  const windows = fromSchedule
    ? validityWindows(scheduledStart, scheduledEnd)
    : {
        CHECK_IN: { validFrom, validUntil },
        CHECK_OUT: { validFrom, validUntil },
      };

  const scheduleOk =
    !fromSchedule ||
    isValidWindow({ validFrom: new Date(scheduledStart), validUntil: new Date(scheduledEnd) });

  if (
    !visitId ||
    !scheduleOk ||
    !isValidWindow(windows.CHECK_IN) ||
    !isValidWindow(windows.CHECK_OUT)
  ) {
    throw httpError('QR_INVALID', 'QR geçerlilik bilgileri hatalı.');
  }

  const [checkIn, checkOut] = await Promise.all(
    ['CHECK_IN', 'CHECK_OUT'].map((type) =>
      createToken({ visitId, type, ...windows[type], db })
    )
  );

  return { checkIn, checkOut };
}

function getRejectedResult(code) {
  const results = {
    QR_INVALID: 'REJECTED_INVALID',
    QR_USED: 'REJECTED_USED',
    QR_EXPIRED: 'REJECTED_EXPIRED',
    QR_REVOKED: 'REJECTED_REVOKED',
    QR_NOT_YET_VALID: 'REJECTED_NOT_YET_VALID',
  };

  return results[code] || 'REJECTED_INVALID_STATE';
}

async function writeScanLog({
  db = prisma,
  tokenId,
  scannedById,
  scanType,
  result,
  reason,
  ipAddress,
}) {
  return db.qrScanLog.create({
    data: {
      qrTokenId: tokenId,
      scannedById,
      scanType,
      result,
      reason,
      ipAddress,
    },
  });
}

async function verifyAndConsume({
  qr,
  scanType,
  scannedById = null,
  ipAddress = null,
  db = prisma,
  logDb = db,
}) {
  let tokenId = null;

  try {
    if (!['CHECK_IN', 'CHECK_OUT'].includes(scanType)) {
      throw httpError('QR_INVALID', 'QR işlem türü geçersiz.');
    }

    const parsed = parseQr(qr);

    const token = await db.qrToken.findUnique({
      where: { id: parsed.tokenId },
    });

    // Log yalnızca var olan token'a bağlanır. Uydurma bir kimlik yazılırsa yabancı
    // anahtar hatası log kaydını düşürür ve sahte QR denemesi iz bırakmaz.
    tokenId = token ? token.id : null;

    if (!token || !safeHashEqual(parsed.secret, token.tokenHash)) {
      throw httpError('QR_INVALID', 'QR kodu geçersiz.');
    }

    if (token.type !== scanType) {
      throw httpError('QR_INVALID', 'QR kodu işlem türüyle eşleşmiyor.');
    }

    const now = new Date();

    if (token.status === 'REVOKED') {
      throw httpError('QR_REVOKED', 'QR kodu iptal edilmiş.');
    }

    if (token.status === 'USED' || token.usedAt) {
      throw httpError('QR_USED', 'QR kodu daha önce kullanılmış.');
    }

    if (now < token.validFrom) {
      throw httpError('QR_NOT_YET_VALID', 'QR kodu henüz geçerli değil.');
    }

    if (now > token.validUntil || token.status === 'EXPIRED') {
      throw httpError('QR_EXPIRED', 'QR kodunun süresi dolmuş.');
    }

    const consumed = await db.qrToken.updateMany({
      where: {
        id: token.id,
        status: 'ACTIVE',
        usedAt: null,
        validFrom: { lte: now },
        validUntil: { gte: now },
      },
      data: {
        status: 'USED',
        usedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw httpError(
        'QR_USED',
        'QR kodu kullanılmış veya artık geçerli değil.'
      );
    }

    await writeScanLog({
      db,
      tokenId: token.id,
      scannedById,
      scanType,
      result: 'SUCCESS',
      reason: null,
      ipAddress,
    });

    return {
      success: true,
      tokenId: token.id,
      visitId: token.visitId,
      scanType,
      usedAt: now,
    };
  } catch (error) {
    const code = ERROR_CODES[error.code] ? error.code : 'QR_INVALID';

    await writeScanLog({
      db: logDb,
      tokenId,
      scannedById,
      scanType: ['CHECK_IN', 'CHECK_OUT'].includes(scanType)
        ? scanType
        : 'CHECK_IN',
      result: getRejectedResult(code),
      reason: code,
      ipAddress,
    }).catch(() => {});

    if (ERROR_CODES[error.code]) {
      throw error;
    }

    throw httpError('QR_INVALID', 'QR kodu doğrulanamadı.');
  }
}

async function revokeForVisit(visitId, db = prisma) {
  if (!visitId) {
    throw httpError('QR_INVALID', 'Ziyaret bilgisi geçersiz.');
  }

  return db.qrToken.updateMany({
    where: {
      visitId,
      status: 'ACTIVE',
    },
    data: {
      status: 'REVOKED',
      revokedAt: new Date(),
    },
  });
}

// QR'ı TÜKETMEDEN ve tarama kaydı yazmadan çözer (kiosk davet sorgusu, KSK-03 / K4).
// Geçersiz, sahte ya da değiştirilmiş QR için null döner; ayrıntı vermez.
async function peek(qr, db = prisma) {
  let parsed;
  try {
    parsed = parseQr(qr);
  } catch {
    return null;
  }

  const token = await db.qrToken.findUnique({
    where: { id: parsed.tokenId },
    include: {
      visit: {
        include: {
          visitor: { select: { fullName: true } },
          host: { select: { firstName: true, lastName: true } },
        },
      },
    },
  });

  if (!token || !safeHashEqual(parsed.secret, token.tokenHash)) return null;
  return token;
}

module.exports = {
  peek,
  generateForVisit,
  validityWindows,
  verifyAndConsume,
  revokeForVisit,
};
