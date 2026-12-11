// Hafta 6 — dışa aktarma satır sınırı (K17): 5000 satırı aşan aralık yarım dosya üretmeden reddedilir.
jest.mock('../src/config/prisma', () => ({
  parcel: { findMany: jest.fn(), count: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const { exportRows } = require('../src/services/reportService');
const { REPORT_MAX_ROWS } = require('../src/config/reports');

const reception = { id: 'u-reception', roles: ['RECEPTION'] };
const range = { from: '2026-12-01', to: '2026-12-07' };

beforeEach(() => {
  prisma.parcel.findMany.mockResolvedValue([]);
});

test(`${REPORT_MAX_ROWS} satırı aşan dışa aktarma EXPORT_TOO_LARGE ile reddedilir`, async () => {
  prisma.parcel.count.mockResolvedValue(REPORT_MAX_ROWS + 1);
  await expect(exportRows(reception, 'parcels', range)).rejects.toMatchObject({
    statusCode: 400,
    code: 'EXPORT_TOO_LARGE',
  });
  expect(prisma.parcel.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: REPORT_MAX_ROWS }));
});

test('sınırdaki aralık kabul edilir', async () => {
  prisma.parcel.count.mockResolvedValue(REPORT_MAX_ROWS);
  await expect(exportRows(reception, 'parcels', range)).resolves.toMatchObject({
    rows: [],
    range: { from: '2026-12-01', to: '2026-12-07', days: 7 },
  });
});
