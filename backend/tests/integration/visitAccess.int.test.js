const request = require('supertest');

const { prisma, resetTransactionalData, createUser, createDepartment } = require('./helpers');
const app = require('../../src/app');
const mailService = require('../../src/services/mailService');
const { jwt, JWT_SECRET } = require('../../src/config/jwt');

// H3-8 (#64): HTTP katmanından gerçek veritabanına kadar yetki ve yeniden gönderme.
// Route birim testleri sahte Prisma kullanır; burada rol kontrolü, sahiplik filtresi
// ve QR iptali aynı istek zincirinde birlikte doğrulanır.

const HOUR = 60 * 60 * 1000;

function tokenFor(user, roles) {
  return jwt.sign({ sub: user.id, email: user.email, roles }, JWT_SECRET, { expiresIn: '15m' });
}

function auth(user, roles) {
  return { Authorization: `Bearer ${tokenFor(user, roles)}` };
}

let host;
let otherEmployee;
let receptionist;
let manager;

// Ziyareti ev sahibi olarak API üzerinden oluşturur. QR'lar ancak başlangıçtan sonra
// geçerli olduğundan, oluşturduktan sonra başlangıç geçmişe çekilir.
async function createVisitAsHost() {
  const res = await request(app)
    .post('/api/visits')
    .set(auth(host, ['EMPLOYEE']))
    .send({
      visitorName: 'Entegrasyon Ziyaretçi',
      visitorEmail: 'int-ziyaretci@example.com',
      hostId: host.id,
      purpose: 'Yetki testi',
      scheduledStart: new Date(Date.now() + HOUR).toISOString(),
      scheduledEnd: new Date(Date.now() + 3 * HOUR).toISOString(),
    });

  expect(res.status).toBe(201);

  const past = new Date(Date.now() - 60_000);
  await prisma.visit.update({ where: { id: res.body.data.id }, data: { scheduledStart: past } });
  await prisma.qrToken.updateMany({ where: { visitId: res.body.data.id }, data: { validFrom: past } });

  return res.body.data;
}

describe('Ziyaret yetkileri ve yeniden gönderme, gerçek veritabanı', () => {
  beforeAll(() => {
    // E-posta kuyruğu testin dışında; gönderim mailService testlerinde ayrıca doğrulanır.
    jest.spyOn(mailService, 'queueInvitationDelivery').mockImplementation(() => {});
    // Beklenen 4xx yanıtlarında errorMiddleware'in logu test çıktısını kirletmesin.
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  beforeEach(async () => {
    await resetTransactionalData();
    [host, otherEmployee, receptionist, manager] = await Promise.all([
      createUser({ roles: ['EMPLOYEE'] }),
      createUser({ roles: ['EMPLOYEE'] }),
      createUser({ roles: ['RECEPTION'] }),
      createUser({ roles: ['DEPT_MANAGER'] }),
    ]);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await resetTransactionalData();
    await prisma.$disconnect();
  });

  test('Yeniden gönderme sonrası eski QR QR_REVOKED vermeli, yeni QR çalışmalı', async () => {
    const visit = await createVisitAsHost();
    const oldQr = visit.qrCodes;

    const resend = await request(app)
      .post(`/api/visits/${visit.id}/resend`)
      .set(auth(host, ['EMPLOYEE']));

    expect(resend.status).toBe(200);
    const newQr = resend.body.data.qrCodes;
    expect(newQr.checkIn).not.toBe(oldQr.checkIn);

    const scan = (qr, scanType) =>
      request(app)
        .post('/api/reception/scan')
        .set(auth(receptionist, ['RECEPTION']))
        .send({ qr, scanType });

    for (const [qr, scanType] of [
      [oldQr.checkIn, 'CHECK_IN'],
      [oldQr.checkOut, 'CHECK_OUT'],
    ]) {
      const rejected = await scan(qr, scanType);
      expect(rejected.status).toBe(422);
      expect(rejected.body.code).toBe('QR_REVOKED');
    }

    // Eski QR ile yapılan denemeler ziyareti değiştirmemeli ve loglanmalı.
    expect((await prisma.visit.findUnique({ where: { id: visit.id } })).status).toBe('PLANNED');
    expect(
      await prisma.qrScanLog.count({ where: { result: 'REJECTED_REVOKED', qrToken: { visitId: visit.id } } })
    ).toBe(2);

    const accepted = await scan(newQr.checkIn, 'CHECK_IN');
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.visit.status).toBe('CHECKED_IN');

    // Her an yalnızca bir giriş ve bir çıkış QR'ı aktif olabilir.
    const tokens = await prisma.qrToken.groupBy({
      by: ['status'],
      where: { visitId: visit.id },
      _count: true,
    });
    const byStatus = Object.fromEntries(tokens.map((row) => [row.status, row._count]));
    expect(byStatus.REVOKED).toBe(2);
    expect(byStatus.ACTIVE).toBe(1);
  });

  describe('EMPLOYEE ve DEPT_MANAGER resepsiyon uç noktalarında 403 almalı', () => {
    const endpoints = [
      ['post', '/api/reception/scan', { qr: 'aos1.x.y', scanType: 'CHECK_IN' }],
      ['post', '/api/reception/manual', { visitId: 'VISIT_ID', action: 'CHECK_IN', reason: 'Yetkisiz manuel giriş denemesi' }],
      ['post', '/api/reception/walk-ins', { visitorName: 'Yetkisiz', hostId: 'HOST_ID', purpose: 'Deneme', immediateCheckIn: true }],
      ['get', '/api/reception/today'],
      ['get', '/api/reception/hosts'],
    ];

    test.each([['EMPLOYEE'], ['DEPT_MANAGER']])('%s', async (role) => {
      const visit = await createVisitAsHost();
      const caller = role === 'EMPLOYEE' ? host : manager;

      for (const [method, path, body] of endpoints) {
        // Gövde geçerli olsun ki 403 doğrulamadan değil, rol kontrolünden gelsin.
        const payload = body && JSON.parse(
          JSON.stringify(body).replace('VISIT_ID', visit.id).replace('HOST_ID', host.id)
        );
        const res = await request(app)[method](path).set(auth(caller, [role])).send(payload);

        expect({ path, status: res.status }).toEqual({ path, status: 403 });
      }

      // Reddedilen istekler hiçbir şey değiştirmemeli.
      expect((await prisma.visit.findUnique({ where: { id: visit.id } })).status).toBe('PLANNED');
      expect(await prisma.visit.count()).toBe(1);
      expect(await prisma.qrScanLog.count()).toBe(0);
    });

    test('RECEPTION aynı uç noktaya erişebilmeli (kontrol)', async () => {
      const res = await request(app)
        .get('/api/reception/today')
        .set(auth(receptionist, ['RECEPTION']));

      expect(res.status).toBe(200);
    });
  });

  test('Çalışan başka çalışanın davetini okuyamamalı, iptal edememeli, yeniden gönderememeli (404)', async () => {
    const visit = await createVisitAsHost();
    const intruder = auth(otherEmployee, ['EMPLOYEE']);

    const read = await request(app).get(`/api/visits/${visit.id}`).set(intruder);
    const cancel = await request(app).post(`/api/visits/${visit.id}/cancel`).set(intruder);
    const resend = await request(app).post(`/api/visits/${visit.id}/resend`).set(intruder);
    const list = await request(app).get('/api/visits').set(intruder);

    // 403 değil 404: başkasına ait bir ziyaretin var olduğu bile belli olmamalı.
    for (const res of [read, cancel, resend]) {
      expect(res.status).toBe(404);
    }
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toContain(visit.id);

    // Ziyaret, QR'lar ve davet hiç değişmemeli; audit'e iptal ya da yeniden gönderme düşmemeli.
    const after = await prisma.visit.findUnique({ where: { id: visit.id }, include: { invitation: true } });
    expect(after.status).toBe('PLANNED');
    expect(after.invitation.resendCount).toBe(0);
    expect(await prisma.qrToken.count({ where: { visitId: visit.id, status: 'ACTIVE' } })).toBe(2);
    expect(
      await prisma.auditLog.count({ where: { entityId: visit.id, action: { in: ['VISIT_CANCELLED', 'VISIT_RESENT'] } } })
    ).toBe(0);

    // Kontrol: ev sahibi kendi ziyaretini okuyabilmeli.
    const own = await request(app).get(`/api/visits/${visit.id}`).set(auth(host, ['EMPLOYEE']));
    expect(own.status).toBe(200);
  });

  test('EMPLOYEE rolü de olan yönetici departmanının ziyaretlerini görür; arama kapsamı aşmaz', async () => {
    const department = await createDepartment();
    const lead = await createUser({ roles: ['EMPLOYEE', 'DEPT_MANAGER'], departmentId: department.id });
    await prisma.department.update({ where: { id: department.id }, data: { managerId: lead.id } });
    await prisma.user.update({ where: { id: host.id }, data: { departmentId: department.id } });

    const visit = await createVisitAsHost();

    // Başka departmandaki çalışanın ziyareti, aynı aramaya uyacak amaçla
    const outsiderVisit = await request(app)
      .post('/api/visits')
      .set(auth(otherEmployee, ['EMPLOYEE']))
      .send({
        visitorName: 'Dış Ziyaretçi',
        visitorEmail: 'int-dis@example.com',
        hostId: otherEmployee.id,
        purpose: 'Yetki testi',
        scheduledStart: new Date(Date.now() + HOUR).toISOString(),
        scheduledEnd: new Date(Date.now() + 2 * HOUR).toISOString(),
      });
    expect(outsiderVisit.status).toBe(201);

    const leadAuth = auth(lead, ['EMPLOYEE', 'DEPT_MANAGER']);
    const list = await request(app).get('/api/visits').set(leadAuth);
    expect(list.status).toBe(200);
    expect(list.body.data.map((item) => item.id)).toEqual([visit.id]);

    const search = await request(app).get('/api/visits?search=Yetki').set(leadAuth);
    expect(search.body.data.map((item) => item.id)).toEqual([visit.id]);

    const detail = await request(app).get(`/api/visits/${outsiderVisit.body.data.id}`).set(leadAuth);
    expect(detail.status).toBe(404);
  });

  test('departmanı olmayan yönetici kendi davetini görür', async () => {
    const res = await request(app)
      .post('/api/visits')
      .set(auth(manager, ['DEPT_MANAGER']))
      .send({
        visitorName: 'Yönetici Ziyaretçisi',
        visitorEmail: 'int-yonetici@example.com',
        hostId: manager.id,
        purpose: 'Kendi daveti',
        scheduledStart: new Date(Date.now() + HOUR).toISOString(),
        scheduledEnd: new Date(Date.now() + 2 * HOUR).toISOString(),
      });
    expect(res.status).toBe(201);

    const list = await request(app).get('/api/visits').set(auth(manager, ['DEPT_MANAGER']));
    expect(list.body.data.map((item) => item.id)).toEqual([res.body.data.id]);
  });

  test('tarama geçmişindeki IP adresi ev sahibine boş, resepsiyona dolu döner (elle inceleme)', async () => {
    const visit = await createVisitAsHost();
    const token = await prisma.qrToken.findFirst({ where: { visitId: visit.id, type: 'CHECK_IN' } });
    await prisma.qrScanLog.create({
      data: { qrTokenId: token.id, scannedById: receptionist.id, scanType: 'CHECK_IN', result: 'SUCCESS', ipAddress: '10.0.0.7' },
    });
    const logsOf = (res) => res.body.data.qrTokens.flatMap((item) => item.scanLogs);

    const asHost = await request(app).get(`/api/visits/${visit.id}`).set(auth(host, ['EMPLOYEE']));
    expect(asHost.status).toBe(200);
    expect(logsOf(asHost)).toHaveLength(1);
    expect(logsOf(asHost)[0].ipAddress).toBeNull();

    const asReception = await request(app).get(`/api/visits/${visit.id}`).set(auth(receptionist, ['RECEPTION']));
    expect(logsOf(asReception)[0].ipAddress).toBe('10.0.0.7');
  });
});
