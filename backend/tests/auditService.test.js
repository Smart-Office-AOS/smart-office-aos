jest.mock('../src/config/prisma', () => ({
  $transaction: jest.fn(),
  auditLog: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const {
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  record,
  recordFor,
  sanitizeMetadata,
  listAuditLogs,
} = require('../src/services/auditService');

const tx = { auditLog: { create: jest.fn() } };

describe('auditService (#61)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    tx.auditLog.create.mockResolvedValue({ id: 'log-1' });
  });

  describe('record', () => {
    test('Kaydı verilen transaction istemcisiyle yazmalı', async () => {
      await record(tx, {
        actorId: 'user-1',
        action: AUDIT_ACTIONS.VISIT_CREATED,
        entityType: ENTITY_TYPES.VISIT,
        entityId: 'visit-1',
        metadata: { visitorName: 'Ayşe' },
        ipAddress: '127.0.0.1',
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorId: 'user-1',
          action: 'VISIT_CREATED',
          entityType: 'VISIT',
          entityId: 'visit-1',
          metadata: { visitorName: 'Ayşe' },
          ipAddress: '127.0.0.1',
        },
      });
      // Ana prisma istemcisi kullanılmamalı (aksi halde geri alınan işlemin kaydı kalır).
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    test('İşlemi yapan yoksa (sistem görevi) actorId null yazılmalı', async () => {
      await record(tx, { action: 'VISIT_CANCELLED', entityType: 'VISIT', entityId: 'v-1' });

      expect(tx.auditLog.create.mock.calls[0][0].data.actorId).toBeNull();
      expect(tx.auditLog.create.mock.calls[0][0].data.metadata).toBeUndefined();
    });

    test.each([
      'VISIT_CREATED',
      'VISIT_CANCELLED',
      'VISIT_RESENT',
      'CHECK_IN',
      'CHECK_OUT',
      'MANUAL_OVERRIDE',
      'WALK_IN_CREATED',
    ])('%s ziyaret olayı tanımlı olmalı', (action) => {
      expect(AUDIT_ACTIONS[action]).toBe(action);
    });

    test('Bilinmeyen eylem adı kayıt yazılmadan hata vermeli', () => {
      expect(() =>
        record(tx, { action: 'VISIT_CREATD', entityType: 'VISIT', entityId: 'v-1' })
      ).toThrow('Bilinmeyen denetim eylemi');
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    test('Bilinmeyen varlık türü kayıt yazılmadan hata vermeli', () => {
      expect(() =>
        record(tx, { action: 'CHECK_IN', entityType: 'ZIYARET', entityId: 'v-1' })
      ).toThrow('Bilinmeyen denetim varlık türü');
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    test('Sabit listeler değiştirilememeli', () => {
      expect(Object.isFrozen(AUDIT_ACTIONS)).toBe(true);
      expect(Object.isFrozen(ENTITY_TYPES)).toBe(true);
    });
  });

  describe('recordFor', () => {
    test('actor bilgisinden actorId ve ipAddress almalı', async () => {
      await recordFor(
        tx,
        { id: 'admin-1', ipAddress: '10.0.0.5' },
        {
          action: 'CHECK_IN',
          entityType: 'VISIT',
          entityId: 'v-1',
          metadata: { scanType: 'CHECK_IN' },
        }
      );

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorId: 'admin-1',
          action: 'CHECK_IN',
          entityType: 'VISIT',
          entityId: 'v-1',
          metadata: { scanType: 'CHECK_IN' },
          ipAddress: '10.0.0.5',
        },
      });
    });
  });

  describe('Hassas veri sızıntısı', () => {
    const qr = 'aos1.11111111-1111-4111-8111-111111111111.c2VjcmV0LWRlZ2VyLW9ybmVrLTMyLWJheXQ';

    test('Parola, secret, token ve QR anahtarları metadata dan çıkarılmalı', async () => {
      await record(tx, {
        actorId: 'user-1',
        action: 'MANUAL_OVERRIDE',
        entityType: 'VISIT',
        entityId: 'v-1',
        metadata: {
          reason: 'QR okunmadı, kimlik kontrol edildi',
          password: 'Gecici123!',
          newPassword: 'Yeni123!',
          passwordHash: '$2a$12$abc',
          secret: 'gizli',
          qr_secret: 'gizli2',
          token: 'jwt',
          refreshToken: 'yenileme',
          tokenHash: 'hash',
          qr,
          QR_VALUE: qr,
          nested: { accessToken: 'erisim', keep: 'evet' },
          list: [{ secret: 'liste-gizli', name: 'Ali' }],
        },
      });

      const { metadata } = tx.auditLog.create.mock.calls[0][0].data;

      expect(metadata).toEqual({
        reason: 'QR okunmadı, kimlik kontrol edildi',
        nested: { keep: 'evet' },
        list: [{ name: 'Ali' }],
      });

      const written = JSON.stringify(tx.auditLog.create.mock.calls);
      for (const value of ['Gecici123!', 'Yeni123!', '$2a$12', 'gizli', 'jwt', 'yenileme', 'erisim', qr]) {
        expect(written).not.toContain(value);
      }
      expect(written).not.toMatch(/"(password|secret|token)"/i);
    });

    test('QR değeri masum bir alana konsa bile maskelenmeli', () => {
      expect(sanitizeMetadata({ note: qr, scanned: [qr] })).toEqual({
        note: '[GIZLENDI]',
        scanned: ['[GIZLENDI]'],
      });
    });

    test('Kimlik alanları (qrTokenId gibi) korunmalı, girdi nesnesi değiştirilmemeli', () => {
      const input = { qrTokenId: 'qr-1', scanType: 'CHECK_OUT', secret: 'x', at: new Date(0) };
      const output = sanitizeMetadata(input);

      expect(output).toEqual({ qrTokenId: 'qr-1', scanType: 'CHECK_OUT', at: new Date(0) });
      expect(input.secret).toBe('x');
    });

    test('İlkel değerler ve null olduğu gibi kalmalı', () => {
      expect(sanitizeMetadata(null)).toBeNull();
      expect(sanitizeMetadata(5)).toBe(5);
      expect(sanitizeMetadata('metin')).toBe('metin');
    });
  });

  describe('listAuditLogs', () => {
    const log = {
      id: 'log-1',
      actorId: 'admin-1',
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: 'user-2',
      metadata: { roles: ['EMPLOYEE'] },
      ipAddress: '127.0.0.1',
      createdAt: new Date('2026-12-01T08:00:00Z'),
      actor: { id: 'admin-1', firstName: 'Ad', lastName: 'Min', email: 'admin@smartoffice.test' },
    };

    beforeEach(() => {
      prisma.auditLog.findMany.mockReturnValue('findMany');
      prisma.auditLog.count.mockReturnValue('count');
      prisma.$transaction.mockResolvedValue([[log], 41]);
    });

    test('Süzgeçleri where koşuluna çevirmeli, en yeni kayıt önce gelmeli', async () => {
      const from = new Date('2026-12-01T00:00:00Z');
      const to = new Date('2026-12-02T00:00:00Z');

      const result = await listAuditLogs({
        page: 3,
        limit: 20,
        actorId: 'admin-1',
        action: 'USER_CREATED',
        entityType: 'USER',
        entityId: 'user-2',
        from,
        to,
      });

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            actorId: 'admin-1',
            action: 'USER_CREATED',
            entityType: 'USER',
            entityId: 'user-2',
            createdAt: { gte: from, lte: to },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: 40,
          take: 20,
        })
      );
      expect(prisma.auditLog.count).toHaveBeenCalledWith({
        where: prisma.auditLog.findMany.mock.calls[0][0].where,
      });
      expect(result.pagination).toEqual({ page: 3, limit: 20, total: 41, totalPages: 3 });
      expect(result.data[0]).toEqual({
        id: 'log-1',
        action: 'USER_CREATED',
        entityType: 'USER',
        entityId: 'user-2',
        metadata: { roles: ['EMPLOYEE'] },
        ipAddress: '127.0.0.1',
        createdAt: log.createdAt,
        actor: log.actor,
      });
    });

    test('Süzgeç yoksa where boş olmalı; silinmiş kullanıcının kaydında actor null', async () => {
      prisma.$transaction.mockResolvedValue([[{ ...log, actorId: null, actor: null }], 1]);

      const result = await listAuditLogs({ page: 1, limit: 20 });

      expect(prisma.auditLog.findMany.mock.calls[0][0].where).toEqual({});
      expect(result.data[0].actor).toBeNull();
    });

    test('Yalnızca başlangıç tarihi verilirse sadece gte kullanılmalı', async () => {
      const from = new Date('2026-12-01T00:00:00Z');
      await listAuditLogs({ page: 1, limit: 20, from });

      expect(prisma.auditLog.findMany.mock.calls[0][0].where).toEqual({
        createdAt: { gte: from },
      });
    });
  });
});
