jest.mock('../src/config/prisma', () => ({
  $transaction: jest.fn(),
  visit: { updateMany: jest.fn() },
  invitation: { updateMany: jest.fn() },
  qrToken: { updateMany: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const {
  CHECK_IN_GRACE_MS,
  DEFAULT_INTERVAL_MS,
  expireStale,
  startExpiryJob,
} = require('../src/jobs/expiryJob');

const NOW = new Date('2026-12-07T12:00:00Z');

function silentLogger() {
  return { info: jest.fn(), error: jest.fn(), warn: jest.fn() };
}

describe('Süre dolumu görevi (#63)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((work) => work(prisma));
    prisma.visit.updateMany.mockResolvedValue({ count: 2 });
    prisma.invitation.updateMany.mockResolvedValue({ count: 1 });
    prisma.qrToken.updateMany.mockResolvedValue({ count: 4 });
  });

  describe('expireStale', () => {
    test('Bitişten 30 dk sonrası geçmiş PLANNED ziyaretler EXPIRED olmalı', async () => {
      await expireStale({ now: NOW });

      expect(CHECK_IN_GRACE_MS).toBe(30 * 60 * 1000);
      expect(prisma.visit.updateMany).toHaveBeenCalledWith({
        where: { status: 'PLANNED', scheduledEnd: { lt: new Date('2026-12-07T11:30:00Z') } },
        data: { status: 'EXPIRED' },
      });
    });

    test('Yalnızca açık davetler (PENDING, SENT) ve süresi dolan ziyaretlerin davetleri kapanmalı', async () => {
      await expireStale({ now: NOW });

      expect(prisma.invitation.updateMany).toHaveBeenCalledWith({
        where: { status: { in: ['PENDING', 'SENT'] }, visit: { status: 'EXPIRED' } },
        data: { status: 'EXPIRED' },
      });
    });

    test('Süresi geçen ya da ziyareti kapanan ACTIVE QR lar EXPIRED olmalı', async () => {
      await expireStale({ now: NOW });

      expect(prisma.qrToken.updateMany).toHaveBeenCalledWith({
        where: {
          status: 'ACTIVE',
          OR: [{ validUntil: { lt: NOW } }, { visit: { status: 'EXPIRED' } }],
        },
        data: { status: 'EXPIRED' },
      });
    });

    test('Giriş yapılmış, kullanılmış ya da iptal edilmiş kayıtlara dokunmamalı', async () => {
      await expireStale({ now: NOW });

      const visitWhere = prisma.visit.updateMany.mock.calls[0][0].where;
      const tokenWhere = prisma.qrToken.updateMany.mock.calls[0][0].where;
      const invitationWhere = prisma.invitation.updateMany.mock.calls[0][0].where;

      expect(visitWhere.status).toBe('PLANNED');
      expect(tokenWhere.status).toBe('ACTIVE');
      expect(invitationWhere.status.in).not.toContain('CANCELLED');
    });

    test('Üç güncelleme tek transaction içinde olmalı ve sayıları dönmeli', async () => {
      const result = await expireStale({ now: NOW });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ visits: 2, invitations: 1, qrTokens: 4 });
    });

    test('Idempotent: ikinci çalışmada kapanacak kayıt kalmadıysa 0 dönmeli', async () => {
      await expireStale({ now: NOW });

      prisma.visit.updateMany.mockResolvedValue({ count: 0 });
      prisma.invitation.updateMany.mockResolvedValue({ count: 0 });
      prisma.qrToken.updateMany.mockResolvedValue({ count: 0 });

      const second = await expireStale({ now: NOW });

      expect(second).toEqual({ visits: 0, invitations: 0, qrTokens: 0 });
      // Aynı koşullarla çalışır; koşullar yalnızca açık kayıtları seçtiği için zarar vermez.
      expect(prisma.visit.updateMany.mock.calls[1]).toEqual(prisma.visit.updateMany.mock.calls[0]);
    });

    test('now verilmezse şimdiki zamanı kullanmalı', async () => {
      jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });

      try {
        await expireStale();
      } finally {
        jest.useRealTimers();
      }

      expect(prisma.qrToken.updateMany.mock.calls[0][0].where.OR[0]).toEqual({
        validUntil: { lt: NOW },
      });
    });
  });

  describe('startExpiryJob', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    test('Başlangıçta bir kez, sonra her 5 dakikada bir çalışmalı', async () => {
      const run = jest.fn().mockResolvedValue({ visits: 0, invitations: 0, qrTokens: 0 });
      const job = startExpiryJob({ run, logger: silentLogger() });

      await job.firstRun;
      expect(run).toHaveBeenCalledTimes(1);
      expect(DEFAULT_INTERVAL_MS).toBe(5 * 60 * 1000);

      await jest.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
      expect(run).toHaveBeenCalledTimes(2);

      await jest.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS * 2);
      expect(run).toHaveBeenCalledTimes(4);

      job.stop();
      await jest.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS * 3);
      expect(run).toHaveBeenCalledTimes(4);
    });

    test('Önceki çalışma bitmeden yenisi başlamamalı', async () => {
      let finish;
      const run = jest
        .fn()
        .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
        .mockResolvedValue({ visits: 0, invitations: 0, qrTokens: 0 });
      const job = startExpiryJob({ run, intervalMs: 1000, logger: silentLogger() });

      await jest.advanceTimersByTimeAsync(3000);
      expect(run).toHaveBeenCalledTimes(1);

      finish({ visits: 0, invitations: 0, qrTokens: 0 });
      await job.firstRun;
      await jest.advanceTimersByTimeAsync(1000);
      expect(run).toHaveBeenCalledTimes(2);

      job.stop();
    });

    test('Kapatılan kayıt sayısını kişisel veri olmadan loglamalı', async () => {
      const logger = silentLogger();
      const run = jest.fn().mockResolvedValue({ visits: 3, invitations: 2, qrTokens: 6 });
      const job = startExpiryJob({ run, logger });

      await job.firstRun;
      job.stop();

      expect(logger.info).toHaveBeenCalledWith('Süre dolumu: 3 ziyaret, 2 davet, 6 QR kapatıldı.');
    });

    test('Değişiklik yoksa log yazmamalı', async () => {
      const logger = silentLogger();
      const run = jest.fn().mockResolvedValue({ visits: 0, invitations: 0, qrTokens: 0 });
      const job = startExpiryJob({ run, logger });

      await job.firstRun;
      job.stop();

      expect(logger.info).not.toHaveBeenCalled();
    });

    test('Hata olursa yalnızca hata kodunu loglamalı ve sonraki çalışmalar sürmeli', async () => {
      const logger = silentLogger();
      const error = Object.assign(new Error('Can\'t reach database server at db:5432 (aos)'), {
        code: 'P1001',
      });
      const run = jest
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValue({ visits: 1, invitations: 0, qrTokens: 0 });
      const job = startExpiryJob({ run, logger });

      await job.firstRun;
      expect(logger.error).toHaveBeenCalledWith('Süre dolumu görevi başarısız: P1001');
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain('5432');

      await jest.advanceTimersByTimeAsync(DEFAULT_INTERVAL_MS);
      expect(run).toHaveBeenCalledTimes(2);
      expect(logger.info).toHaveBeenCalledTimes(1);

      job.stop();
    });
  });

  test('app.js yüklendiğinde görev otomatik başlamamalı', () => {
    jest.isolateModules(() => {
      jest.doMock('../src/jobs/expiryJob', () => ({ startExpiryJob: jest.fn() }));
      require('../src/app');
      const { startExpiryJob: mockedStart } = require('../src/jobs/expiryJob');

      expect(mockedStart).not.toHaveBeenCalled();
    });
  });
});
