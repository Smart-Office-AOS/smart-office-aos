// #100, #101 — Devam: QR + konumla giriş/çıkış, inceleme, liste, düzeltme talepleri
const request = require('supertest');
const app = require('../../src/app');
const attendanceQrService = require('../../src/services/attendanceQrService');
const {
  prisma, resetTransactionalData, createUser, createKiosk, createDepartment, authHeaders, flushBackground, tally,
} = require('./helpers');

const IN_OFFICE = { lat: 41.0371, lng: 28.9851, accuracy: 15 };
const FAR_AWAY = { lat: 41.1, lng: 29.1, accuracy: 15 };

let kiosk;
let department;
let manager;
let employee;

const freshQr = () => attendanceQrService.issue(kiosk.device.id).qr;
const scan = (user, location = IN_OFFICE, qr = freshQr()) =>
  request(app).post('/api/attendance/scan').set(authHeaders(user)).send({ qr, location });

async function backdateOpenRecord(userId, minutes) {
  const record = await prisma.attendanceRecord.findFirst({ where: { userId, checkOutAt: null } });
  await prisma.attendanceRecord.update({
    where: { id: record.id },
    data: { checkInAt: new Date(Date.now() - minutes * 60000) },
  });
  return record;
}

describe('Devam API (#100, #101)', () => {
  beforeEach(async () => {
    await resetTransactionalData();
    kiosk = await createKiosk();
    manager = await createUser({ roles: ['DEPT_MANAGER'] });
    department = await createDepartment({ managerId: manager.id });
    await prisma.user.update({ where: { id: manager.id }, data: { departmentId: department.id } });
    employee = await createUser({ roles: ['EMPLOYEE'], departmentId: department.id });
  });
  afterAll(() => prisma.$disconnect());

  describe('display-qr ve tarama', () => {
    test('kiosk anahtarıyla yenilenen QR alınır; anahtarsız 401', async () => {
      const res = await request(app).get('/api/attendance/display-qr').set('X-Kiosk-Key', kiosk.key);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ qr: expect.stringMatching(/^att1\./), refreshInSeconds: 30 });
      expect(res.body.data.svg).toMatch(/^<svg/);
      expect((await request(app).get('/api/attendance/display-qr')).status).toBe(401);
    });

    test('ofiste: giriş sonra çıkış, inceleme gerekmez, koordinat saklanmaz', async () => {
      const checkIn = await scan(employee);
      expect(checkIn.status).toBe(201);
      expect(checkIn.body.data).toMatchObject({ action: 'CHECK_IN', locationStatus: 'OK', needsReview: false });

      await backdateOpenRecord(employee.id, 120);
      const checkOut = await scan(employee);
      expect(checkOut.status).toBe(200);
      expect(checkOut.body.data.action).toBe('CHECK_OUT');
      expect(checkOut.body.data.record.workMinutes).toBeGreaterThanOrEqual(119);

      const stored = await prisma.attendanceRecord.findFirst({ where: { userId: employee.id } });
      expect(stored).toMatchObject({ checkInMethod: 'QR_LOCATION', checkInAccuracyM: 15, reviewStatus: 'NOT_REQUIRED' });
      expect(JSON.stringify(stored)).not.toContain('41.037');
    });

    test.each([
      ['konumsuz', null, 'MISSING'],
      ['uzakta', FAR_AWAY, 'OUTSIDE'],
      ['kesinliği düşük', { ...IN_OFFICE, accuracy: 500 }, 'INACCURATE'],
    ])('%s tarama kaydı açar ama resepsiyon incelemesine düşer', async (_, location, status) => {
      const res = await scan(employee, location);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ locationStatus: status, needsReview: true });
      expect(res.body.data.record).toMatchObject({ checkInMethod: 'QR_ONLY', reviewStatus: 'PENDING' });
    });

    test('süresi geçmiş ya da sahte QR kayıt oluşturmaz', async () => {
      const old = attendanceQrService.issue(kiosk.device.id, new Date(Date.now() - 5 * 60000)).qr;
      expect((await scan(employee, IN_OFFICE, old)).body.code).toBe('ATTENDANCE_QR_EXPIRED');
      expect((await scan(employee, IN_OFFICE, 'att1.x.1765000000.sahte')).body.code).toBe('ATTENDANCE_QR_INVALID');
      expect(await prisma.attendanceRecord.count()).toBe(0);
    });

    test('tarama kullanıcı oturumu ister: kiosk anahtarı tek başına yetmez (401)', async () => {
      const res = await request(app)
        .post('/api/attendance/scan')
        .set('X-Kiosk-Key', kiosk.key)
        .send({ qr: freshQr(), location: IN_OFFICE });
      expect(res.status).toBe(401);
      expect(await prisma.attendanceRecord.count()).toBe(0);
    });

    test('kullanıcı oturumu (JWT) display-qr almaz (401)', async () => {
      const res = await request(app).get('/api/attendance/display-qr').set(authHeaders(employee));
      expect(res.status).toBe(401);
    });

    test('art arda ikinci tarama çıkış sayılmaz (409)', async () => {
      await scan(employee);
      const again = await scan(employee);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('ALREADY_CHECKED_IN');
    });

    test('aynı anda gelen 5 taramadan yalnızca bir kayıt açılır', async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => scan(employee).then((res) => (res.status === 201 ? res : Promise.reject(res.status))))
      );
      expect(tally(results).fulfilled).toBe(1);
      expect(await prisma.attendanceRecord.count({ where: { userId: employee.id } })).toBe(1);
    });
  });

  describe('resepsiyon incelemesi (ATT-06)', () => {
    test('resepsiyon bekleyenleri görür, onaylar; çalışana bildirim gider', async () => {
      const reception = await createUser({ roles: ['RECEPTION'] });
      const scanRes = await scan(employee, null);
      const recordId = scanRes.body.data.record.id;

      const list = await request(app).get('/api/attendance/reviews').set(authHeaders(reception, ['RECEPTION']));
      expect(list.body.data.map((r) => r.id)).toEqual([recordId]);

      const decided = await request(app)
        .post(`/api/attendance/${recordId}/review`)
        .set(authHeaders(reception, ['RECEPTION']))
        .send({ decision: 'APPROVED', note: 'Kartla girdiğini gördüm' });
      expect(decided.status).toBe(200);
      expect(decided.body.data.reviewStatus).toBe('APPROVED');

      await flushBackground();
      expect(await prisma.notification.count({ where: { userId: employee.id, type: 'ATTENDANCE_REVIEW_DECIDED' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'ATTENDANCE_REVIEWED', entityId: recordId } })).toBe(1);
    });

    test('çalışan inceleme listesine erişemez (403)', async () => {
      expect((await request(app).get('/api/attendance/reviews').set(authHeaders(employee))).status).toBe(403);
    });
  });

  describe('listeler (ATT-03, ATT-04)', () => {
    test('çalışan yalnızca kendi kayıtlarını görür', async () => {
      const other = await createUser({ departmentId: department.id });
      await scan(employee);
      await scan(other);

      const mine = await request(app).get('/api/attendance/me').set(authHeaders(employee));
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.summary.openRecord).not.toBeNull();
      expect((await request(app).get('/api/attendance').set(authHeaders(employee))).status).toBe(403);
    });

    test('yönetici yalnızca kendi departmanını görür, ADMIN hepsini', async () => {
      const outsider = await createUser();
      await scan(employee);
      await scan(outsider);
      const admin = await createUser({ roles: ['ADMIN'] });

      const managerView = await request(app).get('/api/attendance').set(authHeaders(manager, ['DEPT_MANAGER']));
      expect(managerView.body.data.map((r) => r.user.id)).toEqual([employee.id]);

      const adminView = await request(app).get('/api/attendance').set(authHeaders(admin, ['ADMIN']));
      expect(adminView.body.data).toHaveLength(2);
    });

    test('geç kalma raporu: lateOnly yalnızca eşikten sonra gelenleri döner', async () => {
      const day = '2026-12-01';
      await prisma.attendanceRecord.createMany({
        data: [
          { userId: employee.id, workDate: new Date(day), checkInAt: new Date(`${day}T06:05:00Z`), checkOutAt: new Date(`${day}T14:00:00Z`), checkInMethod: 'QR_LOCATION' },
          { userId: manager.id, workDate: new Date(day), checkInAt: new Date(`${day}T07:30:00Z`), checkOutAt: new Date(`${day}T15:00:00Z`), checkInMethod: 'QR_LOCATION' },
        ],
      });
      const admin = await createUser({ roles: ['ADMIN'] });

      const res = await request(app)
        .get(`/api/attendance?from=${day}&to=${day}&lateOnly=true`)
        .set(authHeaders(admin, ['ADMIN']));
      expect(res.body.data.map((r) => r.user.id)).toEqual([manager.id]);
      expect(res.body.lateAfter).toBe('09:15');
    });

    test('62 günden uzun aralık 400', async () => {
      const res = await request(app).get('/api/attendance/me?from=2026-01-01&to=2026-12-01').set(authHeaders(employee));
      expect(res.body.code).toBe('RANGE_TOO_LONG');
    });
  });

  describe('düzeltme talepleri (ATT-05, LEA-03)', () => {
    async function closedRecord(user) {
      return prisma.attendanceRecord.create({
        data: {
          userId: user.id,
          workDate: new Date('2026-12-01'),
          checkInAt: new Date('2026-12-01T06:00:00Z'),
          checkOutAt: new Date('2026-12-01T10:00:00Z'),
          checkInMethod: 'QR_LOCATION',
        },
      });
    }
    const correctionBody = {
      checkInAt: '2026-12-01T06:00:00Z',
      checkOutAt: '2026-12-01T14:00:00Z',
      reason: 'Çıkışta QR okutmayı unuttum, 17:00\'de çıktım.',
    };

    test('çalışan talep açar, yönetici onaylar; kayıt güncellenir, bildirimler gider', async () => {
      const record = await closedRecord(employee);
      const created = await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(employee)).send(correctionBody);
      expect(created.status).toBe(201);
      await flushBackground();
      expect(await prisma.notification.count({ where: { userId: manager.id, type: 'CORRECTION_REQUESTED' } })).toBe(1);

      const list = await request(app).get('/api/attendance/corrections?status=PENDING').set(authHeaders(manager, ['DEPT_MANAGER']));
      expect(list.body.data[0]).toMatchObject({ id: created.body.data.id, canDecide: true });

      const decided = await request(app)
        .post(`/api/attendance/corrections/${created.body.data.id}/decision`)
        .set(authHeaders(manager, ['DEPT_MANAGER']))
        .send({ decision: 'APPROVED' });
      expect(decided.status).toBe(200);

      const updated = await prisma.attendanceRecord.findUnique({ where: { id: record.id } });
      expect(updated.checkOutAt.toISOString()).toBe('2026-12-01T14:00:00.000Z');
      await flushBackground();
      expect(await prisma.notification.count({ where: { userId: employee.id, type: 'CORRECTION_DECIDED' } })).toBe(1);
    });

    // H8-6 (#157): yönetici ve ADMIN aynı anda (ya da çift tıklamayla) karar verirse yalnızca biri geçer.
    test('aynı talebe eşzamanlı onay ve ret: biri 200, diğeri 409 ALREADY_DECIDED; tek audit kaydı', async () => {
      const record = await closedRecord(employee);
      const created = await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(employee)).send(correctionBody);
      const id = created.body.data.id;
      const decide = (body) =>
        request(app).post(`/api/attendance/corrections/${id}/decision`).set(authHeaders(manager, ['DEPT_MANAGER'])).send(body);

      const results = await Promise.all([
        decide({ decision: 'APPROVED' }),
        decide({ decision: 'REJECTED', note: 'Kayıt doğru.' }),
        decide({ decision: 'APPROVED' }),
      ]);
      const statuses = results.map((res) => res.status).sort();
      expect(statuses).toEqual([200, 409, 409]);
      expect(results.filter((res) => res.status === 409).every((res) => res.body.code === 'ALREADY_DECIDED')).toBe(true);

      const winner = results.find((res) => res.status === 200).body.data;
      const stored = await prisma.attendanceCorrection.findUnique({ where: { id } });
      expect(stored.status).toBe(winner.status);
      expect(await prisma.auditLog.count({ where: { entityId: id, action: 'ATTENDANCE_CORRECTION_DECIDED' } })).toBe(1);
      // Kayıt yalnızca onay kazandıysa değişir.
      const after = await prisma.attendanceRecord.findUnique({ where: { id: record.id } });
      expect(after.checkOutAt.toISOString()).toBe(stored.status === 'APPROVED' ? '2026-12-01T14:00:00.000Z' : '2026-12-01T10:00:00.000Z');
    });

    test('kapalı kayıtta çıkışsız düzeltme 400 CHECK_OUT_REQUIRED', async () => {
      const record = await closedRecord(employee);
      const res = await request(app)
        .post(`/api/attendance/${record.id}/corrections`)
        .set(authHeaders(employee))
        .send({ ...correctionBody, checkOutAt: null });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('CHECK_OUT_REQUIRED');
    });

    test('talep açıkken kapanan kayıt, çıkışsız düzeltme onaylanınca yeniden açılmaz', async () => {
      const record = await prisma.attendanceRecord.create({
        data: {
          userId: employee.id,
          workDate: new Date('2026-12-01'),
          checkInAt: new Date('2026-12-01T06:00:00Z'),
          checkInMethod: 'QR_LOCATION',
        },
      });
      const created = await request(app)
        .post(`/api/attendance/${record.id}/corrections`)
        .set(authHeaders(employee))
        .send({ checkInAt: '2026-12-01T05:30:00Z', reason: 'Girişte QR okutmayı geç yaptım.' });
      expect(created.status).toBe(201);

      // Talep beklerken kayıt kapanır ve çalışan ertesi gün yeni giriş yapar
      await prisma.attendanceRecord.update({ where: { id: record.id }, data: { checkOutAt: new Date('2026-12-01T14:00:00Z') } });
      await prisma.attendanceRecord.create({
        data: { userId: employee.id, workDate: new Date('2026-12-02'), checkInAt: new Date('2026-12-02T06:00:00Z'), checkInMethod: 'QR_LOCATION' },
      });

      const decided = await request(app)
        .post(`/api/attendance/corrections/${created.body.data.id}/decision`)
        .set(authHeaders(manager, ['DEPT_MANAGER']))
        .send({ decision: 'APPROVED' });
      expect(decided.status).toBe(200);

      const updated = await prisma.attendanceRecord.findUnique({ where: { id: record.id } });
      expect(updated.checkInAt.toISOString()).toBe('2026-12-01T05:30:00.000Z');
      expect(updated.checkOutAt.toISOString()).toBe('2026-12-01T14:00:00.000Z');
    });

    test('başkasının kaydı için talep 404, aynı kayda ikinci bekleyen talep 409', async () => {
      const record = await closedRecord(employee);
      const other = await createUser({ departmentId: department.id });
      expect((await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(other)).send(correctionBody)).status).toBe(404);

      await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(employee)).send(correctionBody);
      const second = await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(employee)).send(correctionBody);
      expect(second.body.code).toBe('CORRECTION_PENDING');
    });

    test('yönetici kendi talebini onaylayamaz; yöneticinin talebini yalnızca ADMIN onaylar', async () => {
      const record = await closedRecord(manager);
      const created = await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(manager, ['DEPT_MANAGER'])).send(correctionBody);
      const id = created.body.data.id;

      const self = await request(app).post(`/api/attendance/corrections/${id}/decision`).set(authHeaders(manager, ['DEPT_MANAGER'])).send({ decision: 'APPROVED' });
      expect(self.status).toBe(403);
      expect(self.body.code).toBe('SELF_APPROVAL_FORBIDDEN');

      const otherManager = await createUser({ roles: ['DEPT_MANAGER'], departmentId: department.id });
      await prisma.department.update({ where: { id: department.id }, data: { managerId: otherManager.id } });
      const peer = await request(app).post(`/api/attendance/corrections/${id}/decision`).set(authHeaders(otherManager, ['DEPT_MANAGER'])).send({ decision: 'APPROVED' });
      expect(peer.body.code).toBe('ADMIN_APPROVAL_REQUIRED');

      const admin = await createUser({ roles: ['ADMIN'] });
      const ok = await request(app).post(`/api/attendance/corrections/${id}/decision`).set(authHeaders(admin, ['ADMIN'])).send({ decision: 'REJECTED', note: 'Kayıt doğru.' });
      expect(ok.status).toBe(200);
      expect(ok.body.data.status).toBe('REJECTED');
    });

    test('başka departmanın talebi yönetici için 404', async () => {
      const outsider = await createUser();
      const record = await closedRecord(outsider);
      const created = await request(app).post(`/api/attendance/${record.id}/corrections`).set(authHeaders(outsider)).send(correctionBody);
      const res = await request(app).post(`/api/attendance/corrections/${created.body.data.id}/decision`).set(authHeaders(manager, ['DEPT_MANAGER'])).send({ decision: 'APPROVED' });
      expect(res.status).toBe(404);
    });
  });
});
