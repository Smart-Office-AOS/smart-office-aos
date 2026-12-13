// OpenAPI belgesi uygulamayla aynı uçları anlatıyor mu (#168)?
// Uç listesi uygulamanın kendisinden çıkarılır (tests/support/routeList.js); yeni bir uç
// eklenip docs/api/openapi.yaml'a yazılmazsa ya da belgede artık olmayan bir uç kalırsa test kırılır.
// Roller (x-roles) yetki taramasının beklenen tablosuyla (tests/support/routeRoles.js) karşılaştırılır.
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { listRoutes } = require('./support/routeList');
const { PUBLIC, KIOSK, EXPECTED } = require('./support/routeRoles');

const SPEC_PATH = path.join(__dirname, '../../docs/api/openapi.yaml');
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const spec = YAML.parse(fs.readFileSync(SPEC_PATH, 'utf8'));
const prefix = spec.servers[0].url.replace(/\/$/, '');

// Belgedeki işlemler "GET /api/visits/:id" biçiminde, uygulamanın listesiyle karşılaştırılabilir.
function specOperations() {
  const ops = new Map();
  for (const [p, item] of Object.entries(spec.paths)) {
    for (const method of METHODS) {
      if (!item[method]) continue;
      const route = `${method.toUpperCase()} ${prefix}${p === '/' ? '' : p.replace(/\{(\w+)\}/g, ':$1')}`;
      ops.set(route, item[method]);
    }
  }
  return ops;
}

// app.js'te app.get ile doğrudan bağlı olduğu için listRoutes() bunu görmez.
const appRoutes = [...listRoutes(), 'GET /api/health'];
const ops = specOperations();

test('belge OpenAPI 3.1 ve /api altında', () => {
  expect(spec.openapi).toBe('3.1.0');
  expect(prefix).toBe('/api');
});

test('uygulamadaki her uç belgede var', () => {
  const missingInDoc = appRoutes.filter((route) => !ops.has(route));
  expect(missingInDoc).toEqual([]);
});

test('belgedeki her uç uygulamada var', () => {
  const extraInDoc = [...ops.keys()].filter((route) => !appRoutes.includes(route));
  expect(extraInDoc).toEqual([]);
});

test('x-roles yetki taramasının beklenen tablosuyla aynı', () => {
  const wrong = [];
  for (const [route, roles] of Object.entries(EXPECTED)) {
    const actual = ops.get(route)?.['x-roles'];
    if (JSON.stringify([...(actual || [])].sort()) !== JSON.stringify([...roles].sort())) wrong.push(`${route}: ${actual} != ${roles}`);
  }
  expect(wrong).toEqual([]);
});

test('kimlik doğrulama şeması uca uygun', () => {
  const wrong = [];
  for (const [route, op] of ops) {
    const schemes = (op.security ?? spec.security).flatMap((item) => Object.keys(item));
    let expected;
    if (route === 'GET /api/health') expected = [];
    else if (route === 'POST /api/auth/refresh' || route === 'POST /api/auth/logout') expected = ['refreshCookie'];
    else if (PUBLIC.has(route)) expected = [];
    else if (KIOSK(route)) expected = ['kioskKey'];
    else expected = ['bearerAuth'];
    if (JSON.stringify(schemes) !== JSON.stringify(expected)) wrong.push(`${route}: ${schemes} != ${expected}`);
  }
  expect(wrong).toEqual([]);
});

test('her işlemin özeti, operationId ve en az bir başarılı yanıtı var', () => {
  const wrong = [];
  const ids = new Set();
  for (const [route, op] of ops) {
    if (!op.summary || !op.operationId) wrong.push(`${route}: özet ya da operationId yok`);
    if (ids.has(op.operationId)) wrong.push(`${route}: operationId tekrar ediyor`);
    ids.add(op.operationId);
    if (!Object.keys(op.responses || {}).some((status) => /^2\d\d$/.test(status))) wrong.push(`${route}: 2xx yanıt yok`);
  }
  expect(wrong).toEqual([]);
});
