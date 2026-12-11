// Hafta 7 — Saklama ve anonimleştirme (K23, #143)
const retentionService = require('../../src/services/retentionService');
const reportService = require('../../src/services/reportService');
const { prisma, resetTransactionalData, createUser } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const daysAgo = (n) => new Date(NOW.getTime() - n * DAY);
// Eski ziyaretler sabit bir ayda: raporu aynı aralıkla önce ve sonra alırız.
const OLD_DAY = new Date('2025-01-15T09:00:00.000Z');

let host;
let admin;

async function visitorWithVisits(name, visits) {
  const visitor = await prisma.visitor.create({
    data: { fullName: name, email: `int-${name.replace(/\s/g, '').toLowerCase()}@example.com`, phone: '05550000000', company: 'Demo A.Ş.', createdAt: daysAgo(800) },
  });
  for (const { start, status, checkedOutAt = null } of visits) {
    await prisma.visit.create({
      data: {
        visitorId: visitor.id,
        hostId: host.id,
        purpose: 'Saklama testi',
        scheduledStart: start,
        scheduledEnd: new Date(start.getTime() + 2 * 60 * 60 * 1000),
        status,
        checkedInAt: status === 'CHECKED_OUT' ? start : null,
        checkedOutAt,
      },
    });
  }
  return visitor;
}

beforeAll(async () => {
  await resetTransactionalData();
  host = await createUser();
  admin = await createUser({ roles: ['ADMIN'] });
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

test('Süresi dolan ziyaretçiler anonimleşmeli, eski kayıtlar silinmeli, rapor sayıları değişmemeli', async () => {
  const outDone = new Date(OLD_DAY.getTime() + 60 * 60 * 1000);
  const old = await visitorWithVisits('Eski Ziyaretci', [{ start: OLD_DAY, status: 'CHECKED_OUT', checkedOutAt: outDone }]);
  const cancelled = await visitorWithVisits('Iptal Ziyaretci', [{ start: OLD_DAY, status: 'CANCELLED' }]);
  const recent = await visitorWithVisits('Yeni Ziyaretci', [
    { start: daysAgo(30), status: 'CHECKED_OUT', checkedOutAt: daysAgo(30) },
  ]);
  const mixed = await visitorWithVisits('Karisik Ziyaretci', [
    { start: OLD_DAY, status: 'CHECKED_OUT', checkedOutAt: outDone },
    { start: daysAgo(10), status: 'CHECKED_OUT', checkedOutAt: daysAgo(10) },
  ]);
  const open = await visitorWithVisits('Acik Ziyaretci', [{ start: OLD_DAY, status: 'PLANNED' }]);
  const noVisit = await prisma.visitor.create({ data: { fullName: 'Ziyaretsiz Kayit', createdAt: daysAgo(400) } });

  await prisma.loginAttempt.createMany({
    data: [
      { email: 'int-eski@smartoffice.test', success: false, createdAt: daysAgo(91) },
      { email: 'int-yeni@smartoffice.test', success: false, createdAt: daysAgo(10) },
    ],
  });
  await prisma.notification.createMany({
    data: [
      { userId: host.id, type: 'EMERGENCY_ENDED', title: 'Okunmuş eski', body: '-', readAt: daysAgo(181), createdAt: daysAgo(190) },
      { userId: host.id, type: 'EMERGENCY_ENDED', title: 'Okunmamış eski', body: '-', createdAt: daysAgo(400) },
      { userId: host.id, type: 'EMERGENCY_ENDED', title: 'Okunmuş yeni', body: '-', readAt: daysAgo(5) },
    ],
  });
  await prisma.session.createMany({
    data: [
      { userId: host.id, refreshTokenHash: 'int-s1', expiresAt: daysAgo(25), revokedAt: daysAgo(31) },
      { userId: host.id, refreshTokenHash: 'int-s2', expiresAt: daysAgo(31) },
      { userId: host.id, refreshTokenHash: 'int-s3', expiresAt: new Date(NOW.getTime() + 5 * DAY) },
      { userId: host.id, refreshTokenHash: 'int-s4', expiresAt: daysAgo(2), revokedAt: daysAgo(9) },
    ],
  });
  await prisma.accountToken.createMany({
    data: [
      { userId: host.id, purpose: 'PASSWORD_RESET', tokenHash: 'int-t1', expiresAt: daysAgo(40), createdAt: daysAgo(40) },
      { userId: host.id, purpose: 'PASSWORD_RESET', tokenHash: 'int-t2', expiresAt: new Date(NOW.getTime() + DAY) },
    ],
  });

  const viewer = { id: admin.id, roles: ['ADMIN'] };
  const range = { from: '2025-01-01', to: '2025-01-31' };
  const reportNow = new Date('2025-02-01T12:00:00.000Z');
  const before = await reportService.summary(viewer, range, reportNow);

  const result = await retentionService.applyRetention({ now: NOW });
  expect(result).toMatchObject({
    visitors: 3,
    loginAttempts: 1,
    notifications: 1,
    sessions: 2,
    accountTokens: 1,
    changed: true,
  });

  const byId = async (v) => prisma.visitor.findUnique({ where: { id: v.id } });
  for (const v of [old, cancelled, noVisit]) {
    const row = await byId(v);
    expect(row).toMatchObject({ fullName: retentionService.ANONYMOUS_NAME, email: null, phone: null });
    expect(row.anonymizedAt).not.toBeNull();
    expect(row.company).toBe(v.company ?? null);
  }
  for (const v of [recent, mixed, open]) {
    const row = await byId(v);
    expect(row.anonymizedAt).toBeNull();
    expect(row.fullName).toBe(v.fullName);
  }

  // Ziyaret kayıtları silinmez; rapor sayıları aynı kalır.
  expect(await prisma.visit.count({ where: { visitorId: old.id } })).toBe(1);
  const after = await reportService.summary(viewer, range, reportNow);
  expect(after).toEqual(before);

  expect(await prisma.loginAttempt.count()).toBe(1);
  expect((await prisma.notification.findMany()).map((n) => n.title).sort()).toEqual(['Okunmamış eski', 'Okunmuş yeni']);
  expect((await prisma.session.findMany()).map((s) => s.refreshTokenHash).sort()).toEqual(['int-s3', 'int-s4']);
  expect((await prisma.accountToken.findMany()).map((t) => t.tokenHash)).toEqual(['int-t2']);

  const audits = await prisma.auditLog.findMany({ where: { action: 'RETENTION_APPLIED' } });
  expect(audits).toHaveLength(1);
  expect(audits[0]).toMatchObject({ actorId: null, entityType: 'RETENTION' });
  expect(audits[0].metadata).toMatchObject({ visitors: 3, days: { visitor: 365, loginAttempt: 90, notification: 180, session: 30 } });
  expect(JSON.stringify(audits[0])).not.toContain('Eski Ziyaretci');

  // İkinci çalışma değişiklik yapmaz, denetim de yazmaz.
  const second = await retentionService.applyRetention({ now: NOW });
  expect(second).toMatchObject({ visitors: 0, loginAttempts: 0, notifications: 0, sessions: 0, accountTokens: 0, changed: false });
  expect(await prisma.auditLog.count({ where: { action: 'RETENTION_APPLIED' } })).toBe(1);
});

test('anonymizeVisitor zaten anonim kayıtta değişiklik yapmamalı; süreler parametreyle değişebilmeli', async () => {
  const visitor = await visitorWithVisits('Tek Ziyaretci', [
    { start: daysAgo(20), status: 'CHECKED_OUT', checkedOutAt: daysAgo(20) },
  ]);

  const first = await retentionService.anonymizeVisitor(prisma, visitor.id);
  const firstRow = await prisma.visitor.findUnique({ where: { id: visitor.id } });
  const second = await retentionService.anonymizeVisitor(prisma, visitor.id);
  const secondRow = await prisma.visitor.findUnique({ where: { id: visitor.id } });

  expect(first).toBe(true);
  expect(second).toBe(false);
  expect(secondRow.anonymizedAt).toEqual(firstRow.anonymizedAt);

  // 10 günlük süreyle 20 gün önce ayrılmış ziyaretçi de kapsama girer.
  const other = await visitorWithVisits('Kisa Sure', [
    { start: daysAgo(20), status: 'CHECKED_OUT', checkedOutAt: daysAgo(20) },
  ]);
  const result = await retentionService.applyRetention({
    now: NOW,
    days: { visitor: 10, loginAttempt: 90, notification: 180, session: 30 },
  });
  expect(result.visitors).toBeGreaterThanOrEqual(1);
  expect((await prisma.visitor.findUnique({ where: { id: other.id } })).anonymizedAt).not.toBeNull();
});
