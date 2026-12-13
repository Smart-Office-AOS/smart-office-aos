// Rapor dışa aktarma koruması (güvenlik taraması F7): kullanıcı başına dakikalık sınır ve
// aynı anda tek dışa aktarma. Dosya üretimi taklit edilir; sınırlar gerçek ara katmandan geçer.
jest.mock('../src/services/reportExportService', () => ({ exportReport: jest.fn() }));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const reportExportService = require('../src/services/reportExportService');
const { REPORT_EXPORT_RATE_LIMIT_PER_MINUTE } = require('../src/config/reports');

const FILE = {
  contentType: 'application/pdf',
  fileName: 'rapor-visits-2026-12-01_2026-12-07.pdf',
  buffer: Buffer.from('%PDF-1.4'),
};

function bearer(userId) {
  const token = jwt.sign({ sub: userId, email: `${userId}@ornek.test`, roles: ['RECEPTION'] }, process.env.JWT_SECRET, {
    expiresIn: '15m',
  });
  return `Bearer ${token}`;
}

function exportAs(userId) {
  return request(app)
    .get('/api/reports/visits/export')
    .query({ from: '2026-12-01', to: '2026-12-07', format: 'pdf' })
    .set('Authorization', bearer(userId));
}

beforeEach(() => {
  reportExportService.exportReport.mockReset();
  reportExportService.exportReport.mockResolvedValue(FILE);
});

test('kullanıcı başına dakikalık sınır aşılınca 429 RATE_LIMITED ve Retry-After döner', async () => {
  const userId = '71111111-1111-4111-8111-111111111111';

  for (let i = 0; i < REPORT_EXPORT_RATE_LIMIT_PER_MINUTE; i += 1) {
    expect((await exportAs(userId)).status).toBe(200);
  }

  const limited = await exportAs(userId);
  expect(limited.status).toBe(429);
  expect(limited.body.code).toBe('RATE_LIMITED');
  expect(limited.headers['retry-after']).toBe('60');
  expect(reportExportService.exportReport).toHaveBeenCalledTimes(REPORT_EXPORT_RATE_LIMIT_PER_MINUTE);

  // Sınır kullanıcıya özeldir: başka bir kullanıcı etkilenmez.
  expect((await exportAs('72222222-2222-4222-8222-222222222222')).status).toBe(200);
});

test('aynı kullanıcının ikinci dışa aktarması ilki bitmeden 429 alır; ilki bitince yenisi açılır', async () => {
  const userId = '73333333-3333-4333-8333-333333333333';
  let finishFirst;
  reportExportService.exportReport.mockImplementationOnce(
    () => new Promise((resolve) => {
      finishFirst = () => resolve(FILE);
    })
  );

  const first = exportAs(userId).then((res) => res);
  // İlk istek servise ulaşana kadar bekle.
  await new Promise((resolve) => {
    const check = () => (finishFirst ? resolve() : setImmediate(check));
    check();
  });

  const second = await exportAs(userId);
  expect(second.status).toBe(429);
  expect(second.body.code).toBe('RATE_LIMITED');

  finishFirst();
  expect((await first).status).toBe(200);
  expect((await exportAs(userId)).status).toBe(200);
});

test('başarısız dışa aktarma kullanıcının sırasını kilitli bırakmaz', async () => {
  const userId = '74444444-4444-4444-8444-444444444444';
  jest.spyOn(console, 'error').mockImplementation(() => {});
  reportExportService.exportReport.mockRejectedValueOnce(
    Object.assign(new Error('Dışa aktarılacak satır sayısı çok fazla.'), { statusCode: 400, code: 'EXPORT_TOO_LARGE' })
  );

  expect((await exportAs(userId)).status).toBe(400);
  expect((await exportAs(userId)).status).toBe(200);
});
