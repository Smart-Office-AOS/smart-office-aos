// Hafta 7 genel kontrol (#150) — yetki taraması.
// app.js'te bağlı bütün uç noktalar otomatik çıkarılır. Her uç nokta:
//  1) oturumsuz çağrıldığında 401 dönmeli (herkese açık liste dışında),
//  2) her rol için 403 dönüp dönmediği aşağıdaki beklenen tabloyla karşılaştırılır.
// Yeni bir uç nokta eklenince bu test, tabloya eklenene kadar kırmızı kalır; böylece
// yetkisi düşünülmemiş bir uç nokta sessizce yayına giremez.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders } = require('./helpers');

const SRC = path.join(__dirname, '../../src');

function listRoutes() {
  const appSource = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  const modules = Object.fromEntries(
    [...appSource.matchAll(/const (\w+) = require\('\.\/routes\/(\w+)'\)/g)].map((m) => [m[1], m[2]])
  );
  const routes = [];
  for (const [, prefix, name] of appSource.matchAll(/app\.use\('([^']+)', (\w+)\)/g)) {
    const router = require(path.join(SRC, 'routes', modules[name]));
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const suffix = layer.route.path === '/' ? '' : layer.route.path;
      for (const method of Object.keys(layer.route.methods)) routes.push(`${method.toUpperCase()} ${prefix}${suffix}`);
    }
  }
  return routes;
}

// Oturum gerektirmeyen uç noktalar. Kiosk uç noktaları cihaz anahtarı ister (yoksa 401).
const PUBLIC = new Set([
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  'POST /api/auth/verify-email',
]);
const KIOSK = (route) => route.includes('/api/kiosk/') || route === 'GET /api/attendance/display-qr';

const ROLES = ['EMPLOYEE', 'DEPT_MANAGER', 'RECEPTION', 'ADMIN'];
const ALL = ['ADMIN', 'DEPT_MANAGER', 'EMPLOYEE', 'RECEPTION'];
const A = ['ADMIN'];
const AR = ['ADMIN', 'RECEPTION'];
const AM = ['ADMIN', 'DEPT_MANAGER'];
const ARM = ['ADMIN', 'DEPT_MANAGER', 'RECEPTION'];

// Rol katmanında hangi rollerin geçtiği (API sözleşmesi §20 yetki özeti ve rol-yetki matrisi).
// Kaynak sahipliği (başkasının kaydı) bunun üstüne servislerde ayrıca denetlenir ve
// ilgili modülün entegrasyon testinde kontrol edilir.
const EXPECTED = {
  'GET /api/users/me': ALL,
  'GET /api/users/admin': A,
  'GET /api/users': A,
  'GET /api/users/:id': A,
  'POST /api/users': A,
  'PATCH /api/users/:id': A,
  'PATCH /api/users/:id/status': A,
  'PUT /api/users/:id/roles': A,
  'POST /api/users/:id/resend-verification': A,
  'GET /api/departments': ALL,
  'GET /api/departments/:id': AM,
  'POST /api/departments': A,
  'PATCH /api/departments/:id': A,
  'PUT /api/departments/:id/manager': A,
  'GET /api/audit-logs': A,
  'POST /api/visits': ALL,
  'GET /api/visits': ALL,
  'GET /api/visits/:id': ALL,
  'POST /api/visits/:id/cancel': ALL,
  'POST /api/visits/:id/resend': ALL,
  'POST /api/reception/scan': AR,
  'POST /api/reception/manual': AR,
  'POST /api/reception/walk-ins': AR,
  'GET /api/reception/today': AR,
  'GET /api/reception/hosts': AR,
  'GET /api/notifications': ALL,
  'GET /api/notifications/unread-count': ALL,
  'POST /api/notifications/read-all': ALL,
  'POST /api/notifications/:id/read': ALL,
  'POST /api/attendance/scan': ALL,
  'GET /api/attendance/me': ALL,
  'GET /api/attendance': AM,
  'GET /api/attendance/reviews': AR,
  'GET /api/attendance/corrections/me': ALL,
  'GET /api/attendance/corrections': AM,
  'POST /api/attendance/corrections/:id/decision': AM,
  'POST /api/attendance/:id/review': AR,
  'POST /api/attendance/:id/corrections': ALL,
  'POST /api/leave-requests': ALL,
  'GET /api/leave-requests/me': ALL,
  'GET /api/leave-requests': AM,
  'POST /api/leave-requests/:id/decision': AM,
  'POST /api/leave-requests/:id/cancel': ALL,
  'POST /api/parcels': AR,
  'GET /api/parcels/me': ALL,
  'GET /api/parcels': AR,
  'POST /api/parcels/:id/deliver': AR,
  'POST /api/parcels/:id/return': AR,
  'POST /api/parcels/:id/cancel': AR,
  'GET /api/resources': ALL,
  'GET /api/resources/:id': ALL,
  'GET /api/resources/:id/availability': ALL,
  'POST /api/resources': A,
  'PATCH /api/resources/:id': A,
  'POST /api/reservations': ALL,
  'GET /api/reservations/calendar': ALL,
  'GET /api/reservations/me': ALL,
  'GET /api/reservations': A,
  'POST /api/reservations/:id/cancel': ALL,
  'POST /api/reservations/:id/check-in': ALL,
  'GET /api/reservations/:id/ics': ALL,
  'GET /api/reports/occupancy': ARM,
  'GET /api/reports/summary': ARM,
  'GET /api/reports/:type/export': ARM,
  'GET /api/reports/:type': ARM,
  'POST /api/emergencies': A,
  'GET /api/emergencies/active': AR,
  'GET /api/emergencies': A,
  'GET /api/emergencies/:id/report': A,
  'GET /api/emergencies/:id': AR,
  'PATCH /api/emergencies/:id/people/:personId': AR,
  'POST /api/emergencies/:id/end': A,
  'POST /api/data-requests': ALL,
  'GET /api/data-requests/me': ALL,
  'GET /api/data-requests/visitors': AR,
  'GET /api/data-requests': A,
  'GET /api/data-requests/:id/export': ALL,
  'GET /api/data-requests/:id': ALL,
  'POST /api/data-requests/:id/decide': A,
};

const fakeId = crypto.randomUUID();
const toUrl = (route) => route.split(' ')[1].replace(/:(\w+)/g, (_, name) => (name === 'type' ? 'visits' : fakeId));

let users;

beforeAll(async () => {
  // Uydurma kimliklerle yapılan istekler 404 üretir; hata logu test çıktısını boğmasın.
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await resetTransactionalData();
  users = {};
  for (const role of ROLES) users[role] = await createUser({ roles: [role] });
});

afterAll(async () => {
  await resetTransactionalData();
  await prisma.$disconnect();
});

const send = (route, headers = {}) => {
  const [method] = route.split(' ');
  const req = request(app)[method.toLowerCase()](toUrl(route)).set('Origin', 'http://localhost:5173').set(headers);
  return method === 'GET' ? req : req.send({});
};

test('bütün uç noktalar listelenir', () => {
  expect(listRoutes().length).toBeGreaterThan(80);
});

test('oturumsuz istek 401 alır (herkese açık uç noktalar dışında)', async () => {
  const wrong = [];
  for (const route of listRoutes()) {
    if (PUBLIC.has(route) || route === 'GET /api/health') continue;
    const res = await send(route);
    if (res.status !== 401) wrong.push(`${route} -> ${res.status}`);
  }
  expect(wrong).toEqual([]);
});

test('rol matrisi beklenenle aynı', async () => {
  const actual = {};
  for (const route of listRoutes()) {
    if (PUBLIC.has(route) || KIOSK(route)) continue;
    const allowed = [];
    for (const role of ROLES) {
      const res = await send(route, authHeaders(users[role], [role]));
      if (res.status !== 403 || !['FORBIDDEN', undefined].includes(res.body.code)) allowed.push(role);
    }
    actual[route] = allowed.sort();
  }
  if (process.env.ROUTE_MATRIX_OUT) fs.writeFileSync(process.env.ROUTE_MATRIX_OUT, JSON.stringify(actual, null, 1));
  expect(actual).toEqual(EXPECTED);
});
