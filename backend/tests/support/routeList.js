// app.js'te bağlı bütün uç noktaları uygulamanın kendisinden çıkarır.
// Hem yetki taraması (integration/routeAccess.int.test.js) hem OpenAPI uç listesi testi
// (openapi.test.js) bunu kullanır; böylece iki test aynı listeye bakar (#150, #168).
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../../src');

// "GET /api/visits/:id" biçiminde liste döner. app.get ile doğrudan bağlanan
// GET /api/health bu listede yoktur; ihtiyaç duyan test onu ayrıca ekler.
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

module.exports = { listRoutes };
