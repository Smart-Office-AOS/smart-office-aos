
jest.mock('../src/config/prisma', () => ({
  $transaction: jest.fn(),
  visit: {
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  qrToken: {
    updateMany: jest.fn(),
  },
  invitation: {
    updateMany: jest.fn(),
  },
  qrScanLog: {
    create: jest.fn(),
  },
}));

jest.mock('../src/services/notificationService', () => ({
  NOTIFICATION_TYPES: { VISITOR_CHECKED_IN: 'VISITOR_CHECKED_IN', WALK_IN_ARRIVED: 'WALK_IN_ARRIVED' },
  notifyLater: jest.fn(),
}));

jest.mock('../src/services/qrTokenService', () => ({
  verifyAndConsume: jest.fn(),
}));

const prisma = require('../src/config/prisma');
const qrTokenService = require('../src/services/qrTokenService');

const visitService = require('../src/services/visitService');

describe('Visit Service - State Machine', () => {
  let tx;

  const visitId = 'visit-123';
  const tokenId = 'token-123';
  const hostId = 'host-123';

  beforeEach(() => {
    jest.clearAllMocks();

    tx = {
      visit: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      qrToken: {
        updateMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      invitation: {
        updateMany: jest.fn(),
      },
      qrScanLog: {
        create: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    prisma.$transaction.mockImplementation(async (work) => work(tx));

    prisma.qrScanLog.create.mockResolvedValue({});

    qrTokenService.verifyAndConsume.mockResolvedValue({
      success: true,
      tokenId,
      visitId,
      scanType: 'CHECK_IN',
      usedAt: new Date(),
    });

    tx.visit.updateMany.mockResolvedValue({ count: 1 });

    tx.visit.findUnique.mockResolvedValue({
      id: visitId,
      status: 'CHECKED_IN',
    });
  });

  describe('checkIn', () => {
    test('PLANNED ziyareti CHECKED_IN durumuna geçirmeli', async () => {
      tx.visit.findUnique
        .mockResolvedValueOnce({
          id: visitId,
          status: 'PLANNED',
        })
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CHECKED_IN',
        });

      const result = await visitService.checkIn({
        qr: 'valid-check-in-qr',
        scannedById: hostId,
        ipAddress: '127.0.0.1',
      });

      expect(result.status).toBe('CHECKED_IN');

      // QR ile giriş aynı transaction içinde audit'e yazılır; QR değeri yazılmaz.
      expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
      const auditData = tx.auditLog.create.mock.calls[0][0].data;
      expect(auditData).toMatchObject({ action: 'CHECK_IN', entityId: visitId, actorId: hostId });
      expect(JSON.stringify(auditData)).not.toContain('valid-check-in-qr');

      expect(qrTokenService.verifyAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({
          qr: 'valid-check-in-qr',
          scanType: 'CHECK_IN',
          scannedById: hostId,
          db: tx,
          logDb: prisma,
        })
      );

      expect(tx.visit.updateMany).toHaveBeenCalledWith({
        where: {
          id: visitId,
          status: 'PLANNED',
        },
        data: expect.objectContaining({
          status: 'CHECKED_IN',
          checkedInAt: expect.any(Date),
        }),
      });
    });

    test('CHECKED_IN durumundaki ziyarete tekrar giriş yapılmasını reddetmeli', async () => {
      tx.visit.findUnique.mockResolvedValue({
        id: visitId,
        status: 'CHECKED_IN',
      });

      await expect(
        visitService.checkIn({
          qr: 'valid-check-in-qr',
          scannedById: hostId,
        })
      ).rejects.toMatchObject({
        code: 'INVALID_STATE',
        statusCode: 409,
      });

      expect(tx.visit.updateMany).not.toHaveBeenCalled();

      expect(prisma.qrScanLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          qrTokenId: tokenId,
          result: 'REJECTED_INVALID_STATE',
          reason: 'INVALID_STATE',
        }),
      });
    });
  });

  describe('checkOut', () => {
    test('CHECKED_IN ziyareti CHECKED_OUT durumuna geçirmeli', async () => {
      qrTokenService.verifyAndConsume.mockResolvedValue({
        success: true,
        tokenId,
        visitId,
        scanType: 'CHECK_OUT',
        usedAt: new Date(),
      });

      tx.visit.findUnique
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CHECKED_IN',
        })
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CHECKED_OUT',
        });

      const result = await visitService.checkOut({
        qr: 'valid-check-out-qr',
        scannedById: hostId,
      });

      expect(result.status).toBe('CHECKED_OUT');

      expect(qrTokenService.verifyAndConsume).toHaveBeenCalledWith(
        expect.objectContaining({
          qr: 'valid-check-out-qr',
          scanType: 'CHECK_OUT',
          db: tx,
        })
      );

      expect(tx.visit.updateMany).toHaveBeenCalledWith({
        where: {
          id: visitId,
          status: 'CHECKED_IN',
        },
        data: expect.objectContaining({
          status: 'CHECKED_OUT',
          checkedOutAt: expect.any(Date),
        }),
      });
    });

    test('PLANNED ziyarete giriş yapılmadan çıkış yapılmasını reddetmeli', async () => {
      qrTokenService.verifyAndConsume.mockResolvedValue({
        success: true,
        tokenId,
        visitId,
        scanType: 'CHECK_OUT',
        usedAt: new Date(),
      });

      tx.visit.findUnique.mockResolvedValue({
        id: visitId,
        status: 'PLANNED',
      });

      await expect(
        visitService.checkOut({
          qr: 'valid-check-out-qr',
          scannedById: hostId,
        })
      ).rejects.toMatchObject({
        code: 'INVALID_STATE',
        statusCode: 409,
      });

      expect(tx.visit.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('cancelVisit', () => {
    test('PLANNED ziyareti iptal etmeli ve aktif QR tokenlarını iptal etmeli', async () => {
      tx.visit.findUnique
        .mockResolvedValueOnce({
          id: visitId,
          status: 'PLANNED',
        })
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CANCELLED',
        });

      const result = await visitService.cancelVisit(visitId);

      expect(result.status).toBe('CANCELLED');

      expect(tx.visit.updateMany).toHaveBeenCalledWith({
        where: {
          id: visitId,
          status: 'PLANNED',
        },
        data: {
          status: 'CANCELLED',
        },
      });

      expect(tx.qrToken.updateMany).toHaveBeenCalledWith({
        where: {
          visitId,
          status: 'ACTIVE',
        },
        data: {
          status: 'REVOKED',
          revokedAt: expect.any(Date),
        },
      });

      expect(tx.invitation.updateMany).toHaveBeenCalledWith({
        where: {
          visitId,
          status: {
            in: ['PENDING', 'SENT'],
          },
        },
        data: {
          status: 'CANCELLED',
          cancelledAt: expect.any(Date),
        },
      });
    });

    test('CHECKED_IN ziyareti iptal etmeyi reddetmeli', async () => {
      tx.visit.findUnique.mockResolvedValue({
        id: visitId,
        status: 'CHECKED_IN',
      });

      await expect(
        visitService.cancelVisit(visitId)
      ).rejects.toMatchObject({
        code: 'INVALID_STATE',
        statusCode: 409,
      });

      expect(tx.visit.updateMany).not.toHaveBeenCalled();
      expect(tx.qrToken.updateMany).not.toHaveBeenCalled();
    });

    test('Olmayan ziyaret için 404 döndürmeli', async () => {
      tx.visit.findUnique.mockResolvedValue(null);

      await expect(
        visitService.cancelVisit(visitId)
      ).rejects.toMatchObject({
        code: 'VISIT_NOT_FOUND',
        statusCode: 404,
      });
    });

    test('Boş ziyaret ID değerini reddetmeli', async () => {
      await expect(
        visitService.cancelVisit('')
      ).rejects.toMatchObject({
        code: 'INVALID_VISIT_ID',
        statusCode: 400,
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    test('EMPLOYEE başka bir kullanıcının ziyaretini iptal edememeli (IDOR)', async () => {
      const anotherVisitId = 'another-user-visit';
      const employeeId = 'employee-123';

      tx.visit.findFirst.mockResolvedValue(null);

      await expect(
        visitService.cancelVisit(
          anotherVisitId,
          {
            id: employeeId,
            ipAddress: '127.0.0.1',
          },
          {
            id: employeeId,
            roles: ['EMPLOYEE'],
          }
        )
      ).rejects.toMatchObject({
        code: 'VISIT_NOT_FOUND',
        statusCode: 404,
      });

      expect(tx.visit.findFirst).toHaveBeenCalledWith({
        where: {
          id: anotherVisitId,
          hostId: employeeId,
        },
      });

      expect(tx.visit.updateMany).not.toHaveBeenCalled();
      expect(tx.qrToken.updateMany).not.toHaveBeenCalled();
      expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('resendInvitation', () => {
    test('EMPLOYEE başka bir kullanıcının davetini yeniden gönderememeli (IDOR)', async () => {
      const anotherVisitId = 'another-user-visit';
      const employeeId = 'employee-123';

      tx.visit.findFirst.mockResolvedValue(null);

      await expect(
        visitService.resendInvitation(
          anotherVisitId,
          {
            id: employeeId,
            ipAddress: '127.0.0.1',
          },
          {
            id: employeeId,
            roles: ['EMPLOYEE'],
          }
        )
      ).rejects.toMatchObject({
        code: 'VISIT_NOT_FOUND',
        statusCode: 404,
      });

      expect(tx.visit.findFirst).toHaveBeenCalledWith({
        where: {
          id: anotherVisitId,
          hostId: employeeId,
        },
        include: expect.any(Object),
      });

      expect(tx.qrToken.updateMany).not.toHaveBeenCalled();
      expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('Transaction', () => {
    test('Durum geçişlerini Serializable transaction içinde çalıştırmalı', async () => {
      tx.visit.findUnique
        .mockResolvedValueOnce({
          id: visitId,
          status: 'PLANNED',
        })
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CHECKED_IN',
        });

      await visitService.checkIn({
        qr: 'valid-check-in-qr',
      });

      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({
          isolationLevel: 'Serializable',
        })
      );
    });

    test('Transaction çakışmasında işlemi tekrar denemeli', async () => {
      const conflict = Object.assign(
        new Error('Transaction conflict'),
        {
          code: 'P2034',
        }
      );

      prisma.$transaction
        .mockRejectedValueOnce(conflict)
        .mockImplementationOnce(async (work) => work(tx));

      tx.visit.findUnique
        .mockResolvedValueOnce({
          id: visitId,
          status: 'PLANNED',
        })
        .mockResolvedValueOnce({
          id: visitId,
          status: 'CHECKED_IN',
        });

      await visitService.checkIn({
        qr: 'valid-check-in-qr',
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });
  });
});
