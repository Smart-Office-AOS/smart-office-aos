// Rapor dışa aktarma (RPT-05, K17, K19): Excel (xlsx) ve PDF. Satırlar reportService'ten
// gelir; burada yalnızca sütun başlıkları, Türkçe etiketler ve biçimlendirme var.
const prisma = require('../config/prisma');
const reportService = require('./reportService');
const auditService = require('./auditService');
const { buildXlsx } = require('../utils/xlsxWriter');
const { buildPdf } = require('../utils/pdfTable');

const FORMATS = {
  xlsx: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { contentType: 'application/pdf', extension: 'pdf' },
};

const TITLES = {
  visits: 'Ziyaret raporu',
  attendance: 'Devam raporu',
  parcels: 'Kargo raporu',
  reservations: 'Rezervasyon raporu',
};

const LABELS = {
  visitStatus: { PLANNED: 'Planlandı', CHECKED_IN: 'İçeride', CHECKED_OUT: 'Çıktı', CANCELLED: 'İptal', EXPIRED: 'Süresi doldu' },
  visitSource: { INVITED: 'Davetli', WALK_IN: 'Davetsiz' },
  method: { QR_LOCATION: 'QR + konum', QR_ONLY: 'Yalnızca QR', MANUAL: 'Elle' },
  review: { NOT_REQUIRED: '', PENDING: 'İnceleme bekliyor', APPROVED: 'Onaylandı', REJECTED: 'Reddedildi' },
  parcelStatus: { WAITING: 'Bekliyor', DELIVERED: 'Teslim edildi', RETURNED: 'İade', CANCELLED: 'İptal' },
  reservationStatus: { ACTIVE: 'Etkin', CANCELLED: 'İptal', AUTO_CANCELLED: 'Otomatik iptal' },
  resourceType: { ROOM: 'Oda', DESK: 'Masa' },
};

const dateTimeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

const dateTime = (value) => (value ? dateTimeFormat.format(new Date(value)) : '');
const time = (value) => (value ? timeFormat.format(new Date(value)) : '');
const dateLabel = (isoDate) => isoDate.split('-').reverse().join('.');
const label = (map, value) => map[value] ?? value ?? '';

// value: satırdan hücre değeri. Excel'de sayı olarak kalsın diye süreler number döner.
const COLUMNS = {
  visits: [
    { header: 'Tarih', width: 11, pdf: 1, value: (row) => dateLabel(row.date) },
    { header: 'Ziyaretçi', width: 22, pdf: 1.6, value: (row) => row.visitorName },
    { header: 'Firma', width: 18, pdf: 1.3, value: (row) => row.visitorCompany ?? '' },
    { header: 'Ev sahibi', width: 20, pdf: 1.5, value: (row) => row.hostName },
    { header: 'Departman', width: 18, pdf: 1.3, value: (row) => row.department ?? '' },
    { header: 'Amaç', width: 24, pdf: 1.8, value: (row) => row.purpose },
    { header: 'Kaynak', width: 10, pdf: 0.8, value: (row) => label(LABELS.visitSource, row.source) },
    { header: 'Durum', width: 12, pdf: 0.9, value: (row) => label(LABELS.visitStatus, row.status) },
    { header: 'Giriş', width: 8, pdf: 0.6, value: (row) => time(row.checkedInAt) },
    { header: 'Çıkış', width: 8, pdf: 0.6, value: (row) => time(row.checkedOutAt) },
    { header: 'Süre (dk)', width: 10, pdf: 0.7, value: (row) => row.durationMinutes },
  ],
  attendance: [
    { header: 'Tarih', width: 11, pdf: 1, value: (row) => dateLabel(row.date) },
    { header: 'Çalışan', width: 22, pdf: 1.8, value: (row) => row.employeeName },
    { header: 'Departman', width: 18, pdf: 1.5, value: (row) => row.department ?? '' },
    { header: 'Giriş', width: 8, pdf: 0.7, value: (row) => time(row.checkInAt) },
    { header: 'Çıkış', width: 8, pdf: 0.7, value: (row) => time(row.checkOutAt) },
    { header: 'Süre (dk)', width: 10, pdf: 0.8, value: (row) => row.workMinutes },
    { header: 'Geç', width: 6, pdf: 0.5, value: (row) => (row.isLate ? 'Evet' : '') },
    { header: 'Yöntem', width: 13, pdf: 1, value: (row) => label(LABELS.method, row.method) },
    { header: 'İnceleme', width: 16, pdf: 1.2, value: (row) => label(LABELS.review, row.reviewStatus) },
  ],
  parcels: [
    { header: 'Geliş', width: 17, pdf: 1.2, value: (row) => dateTime(row.arrivedAt) },
    { header: 'Alıcı', width: 22, pdf: 1.6, value: (row) => row.recipientName },
    { header: 'Departman', width: 18, pdf: 1.4, value: (row) => row.department ?? '' },
    { header: 'Kargo firması', width: 16, pdf: 1.2, value: (row) => row.carrier ?? '' },
    { header: 'Durum', width: 13, pdf: 1, value: (row) => label(LABELS.parcelStatus, row.status) },
    { header: 'Teslim', width: 17, pdf: 1.2, value: (row) => dateTime(row.deliveredAt) },
    { header: 'Bekleme (dk)', width: 12, pdf: 0.9, value: (row) => row.waitMinutes },
  ],
  reservations: [
    { header: 'Tarih', width: 11, pdf: 1, value: (row) => dateLabel(row.date) },
    { header: 'Oda / masa', width: 20, pdf: 1.5, value: (row) => row.resourceName },
    { header: 'Tür', width: 7, pdf: 0.6, value: (row) => label(LABELS.resourceType, row.resourceType) },
    { header: 'Kişi', width: 22, pdf: 1.6, value: (row) => row.userName },
    { header: 'Departman', width: 18, pdf: 1.4, value: (row) => row.department ?? '' },
    { header: 'Başlangıç', width: 9, pdf: 0.8, value: (row) => time(row.startAt) },
    { header: 'Bitiş', width: 9, pdf: 0.8, value: (row) => time(row.endAt) },
    { header: 'Durum', width: 14, pdf: 1.1, value: (row) => label(LABELS.reservationStatus, row.status) },
    { header: 'Kullanım onayı', width: 14, pdf: 1, value: (row) => (row.checkedIn ? 'Evet' : '') },
  ],
};

function fileName(type, range, extension) {
  return `rapor-${type}-${range.from}_${range.to}.${extension}`;
}

// actor: { id, roles, ipAddress } -> { buffer, contentType, fileName, rows }
async function exportReport(actor, type, format, filters = {}) {
  const output = FORMATS[format];
  const { rows, range } = await reportService.exportRows(actor, type, filters);
  const columns = COLUMNS[type];
  const values = rows.map((row) => columns.map((column) => column.value(row)));

  const subtitle = `${dateLabel(range.from)} – ${dateLabel(range.to)} · ${rows.length} kayıt`;
  const buffer =
    format === 'xlsx'
      ? buildXlsx({
          sheet: TITLES[type],
          columns: columns.map((column) => ({ header: column.header, width: column.width })),
          rows: values,
        })
      : await buildPdf({
          title: TITLES[type],
          subtitle: `${subtitle} · Oluşturulma: ${dateTime(new Date())}`,
          columns: columns.map((column) => ({ header: column.header, width: column.pdf })),
          rows: values.map((cells) => cells.map((cell) => (cell === null || cell === undefined ? '' : cell))),
          footer: 'Smart Office AOS',
        });

  // AUD-01: rapor dışa aktarma kritik işlemdir. Kişisel veri yazılmaz, yalnızca filtreler.
  await auditService.recordFor(prisma, actor, {
    action: auditService.AUDIT_ACTIONS.REPORT_EXPORTED,
    entityType: auditService.ENTITY_TYPES.REPORT,
    entityId: null,
    metadata: {
      type,
      format,
      from: range.from,
      to: range.to,
      departmentId: filters.departmentId ?? undefined,
      rows: rows.length,
    },
  });

  return {
    buffer,
    contentType: output.contentType,
    fileName: fileName(type, range, output.extension),
    rows: rows.length,
  };
}

module.exports = { FORMATS, COLUMNS, exportReport };
