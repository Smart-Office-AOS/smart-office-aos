// Hafta 7 genel kontrol (#150) — yetki taraması.
// app.js'te bağlı bütün uç noktalar otomatik çıkarılır. Her uç nokta:
//  1) oturumsuz çağrıldığında 401 dönmeli (herkese açık liste dışında),
//  2) her rol için 403 dönüp dönmediği aşağıdaki beklenen tabloyla karşılaştırılır.
// Yeni bir uç nokta eklenince bu test, tabloya eklenene kadar kırmızı kalır; böylece
// yetkisi düşünülmemiş bir uç nokta sessizce yayına giremez.
const fs = require('fs');
const crypto = require('crypto');
const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTransactionalData, createUser, authHeaders } = require('./helpers');
const { listRoutes } = require('../support/routeList');

const { PUBLIC, KIOSK, ROLES, EXPECTED } = require('../support/routeRoles');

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
