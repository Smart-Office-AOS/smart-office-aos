const { startRetentionJob } = require('../src/jobs/retentionJob');
const { daysFromEnv } = require('../src/config/retention');

describe('Saklama görevi (#143)', () => {
  test('değişiklik olunca yalnızca sayıları loglamalı, hatada durmamalı', async () => {
    const logger = { info: jest.fn(), error: jest.fn() };
    const run = jest.fn().mockResolvedValue({
      changed: true, visitors: 2, loginAttempts: 3, notifications: 0, sessions: 1, accountTokens: 0,
    });
    const job = startRetentionJob({ logger, run, intervalMs: 60 * 60 * 1000 });
    await job.firstRun;
    job.stop();
    expect(logger.info.mock.calls[0][0]).toContain('2 ziyaretçi anonimleşti');

    const failing = startRetentionJob({
      logger,
      run: jest.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'P1001' })),
    });
    await failing.firstRun;
    failing.stop();
    expect(logger.error).toHaveBeenCalledWith('Saklama görevi başarısız: P1001');
  });

  test('değişiklik yoksa loglamamalı', async () => {
    const logger = { info: jest.fn(), error: jest.fn() };
    const job = startRetentionJob({ logger, run: jest.fn().mockResolvedValue({ changed: false }) });
    await job.firstRun;
    job.stop();
    expect(logger.info).not.toHaveBeenCalled();
  });

  test('geçersiz ortam değeri varsayılana düşmeli', () => {
    process.env.RETENTION_TEST_DAYS = '-5';
    expect(daysFromEnv('RETENTION_TEST_DAYS', 30)).toBe(30);
    process.env.RETENTION_TEST_DAYS = '1.5';
    expect(daysFromEnv('RETENTION_TEST_DAYS', 30)).toBe(30);
    process.env.RETENTION_TEST_DAYS = '45';
    expect(daysFromEnv('RETENTION_TEST_DAYS', 30)).toBe(45);
    delete process.env.RETENTION_TEST_DAYS;
  });
});
