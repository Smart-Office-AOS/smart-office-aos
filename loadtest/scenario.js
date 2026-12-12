// H8-7 (#158): karma kullanıcı akışı ve resepsiyon QR okutma (k6).
// Önce `node loadtest/prepare.js` çalışmış olmalı (data/users.json, data/qr-codes.json).
//
//   k6 run -e VUS=30 -e DURATION=5m -e LABEL=vu30-1 loadtest/scenario.js
//
// Sanal kullanıcıların yaklaşık %10'u resepsiyon (QR okutma), kalan karma akışın %10'u ADMIN
// (genel bakış), geri kalanı çalışandır. Her sanal kullanıcı oturumu bir kez açar, 10 dakikada bir
// yeniler (erişim belirteci 15 dk geçerli) ve yinelemeler arasında 1-3 sn bekler.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const BASE = __ENV.BASE_URL || 'http://localhost:3200';
const VUS = Number(__ENV.VUS || 30);
const DURATION = __ENV.DURATION || '5m';
const LABEL = __ENV.LABEL || `vu${VUS}`;
const RECEPTION_VUS = Math.max(2, Math.round(VUS * 0.1));
const MIXED_VUS = VUS - RECEPTION_VUS;

const accounts = JSON.parse(open('./data/users.json'));
const qrCodes = new SharedArray('qr', () => JSON.parse(open('./data/qr-codes.json')));

export const options = {
  scenarios: {
    karma: { executor: 'constant-vus', exec: 'mixed', vus: MIXED_VUS, duration: DURATION },
    resepsiyon: { executor: 'constant-vus', exec: 'reception', vus: RECEPTION_VUS, duration: DURATION },
  },
  // Hedef eşik yok (SRS §4.2). k6 etiketli alt metrikleri yalnızca eşikte adı geçenler için
  // hesapladığından her uç nokta, her zaman geçen bir koşulla listelenir.
  thresholds: Object.fromEntries(
    ['giris', 'kullanici', 'bildirim_sayisi', 'genel_bakis_ozet', 'genel_bakis_doluluk', 'ziyaret_listesi',
      'davet_olustur', 'rezervasyon_listesi', 'bildirim_listesi', 'qr_okutma'].flatMap((name) => [
      [`http_req_duration{name:${name}}`, ['max>=0']],
      [`http_reqs{name:${name}}`, ['count>=0']],
      [`http_req_failed{name:${name}}`, ['rate>=0']],
    ]),
  ),
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };
let session = null; // { token, at }

function login(account) {
  const res = http.post(`${BASE}/api/auth/login`, JSON.stringify(account), { headers: JSON_HEADERS, tags: { name: 'giris' } });
  check(res, { 'giriş 200': (r) => r.status === 200 });
  if (res.status !== 200) return null;
  return { token: res.json('data.accessToken') ?? res.json('accessToken'), at: Date.now() };
}

function ensureSession(account) {
  if (!session || Date.now() - session.at > 10 * 60 * 1000) session = login(account);
  return session;
}

function get(path, name) {
  const res = http.get(`${BASE}${path}`, { headers: { Authorization: `Bearer ${session.token}` }, tags: { name } });
  check(res, { [`${name} 200`]: (r) => r.status === 200 });
  return res;
}

function isoDate(offsetDays) {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function mixed() {
  const vu = exec.vu.idInTest;
  const isAdmin = vu % 10 === 0;
  const pool = isAdmin ? accounts.admins : accounts.employees;
  const account = pool[vu % pool.length];
  if (!ensureSession(account)) return sleep(2);

  get('/api/users/me', 'kullanici');
  get('/api/notifications/unread-count', 'bildirim_sayisi');

  if (isAdmin) {
    get(`/api/reports/summary?from=${isoDate(-6)}&to=${isoDate(0)}`, 'genel_bakis_ozet');
    get('/api/reports/occupancy', 'genel_bakis_doluluk');
  }

  get('/api/visits?page=1&limit=20', 'ziyaret_listesi');

  if (!isAdmin && Math.random() < 0.3) {
    const start = new Date(Date.now() + (2 + Math.floor(Math.random() * 48)) * 3_600_000);
    const res = http.post(`${BASE}/api/visits`, JSON.stringify({
      visitorName: `Yük Davetli ${vu}-${exec.vu.iterationInScenario}`,
      visitorEmail: `yuk-davetli-${vu}-${exec.vu.iterationInScenario}@example.com`,
      hostId: accounts.hostIds[vu % accounts.hostIds.length],
      purpose: 'Yük testi daveti',
      scheduledStart: start.toISOString(),
      scheduledEnd: new Date(start.getTime() + 3_600_000).toISOString(),
    }), { headers: { ...JSON_HEADERS, Authorization: `Bearer ${session.token}` }, tags: { name: 'davet_olustur' } });
    check(res, { 'davet_olustur 201': (r) => r.status === 201 });
  }

  if (!isAdmin) get('/api/reservations/me?scope=upcoming', 'rezervasyon_listesi');
  get('/api/notifications?page=1&limit=20', 'bildirim_listesi');

  sleep(1 + Math.random() * 2);
}

export function reception() {
  const vu = exec.vu.idInTest;
  const account = accounts.receptions[vu % accounts.receptions.length];
  if (!ensureSession(account)) return sleep(2);

  // Her yineleme tek bir QR kullanır; kodlar yinelemeler arasında paylaşılmaz.
  const index = exec.scenario.iterationInTest;
  if (index >= qrCodes.length) {
    exec.test.abort(`QR kodu kalmadı (${qrCodes.length}); prepare.js --qr değerini artırın.`);
  }
  const res = http.post(`${BASE}/api/reception/scan`, JSON.stringify({ qr: qrCodes[index], scanType: 'CHECK_IN' }), {
    headers: { ...JSON_HEADERS, Authorization: `Bearer ${session.token}` },
    tags: { name: 'qr_okutma' },
  });
  check(res, { 'qr_okutma 200': (r) => r.status === 200 });
  sleep(1 + Math.random() * 2);
}

// Uç nokta başına özet: results/<LABEL>.json. Tablolar bu dosyalardan üretilir (summarize.js).
export function handleSummary(data) {
  const endpoints = {};
  for (const [key, metric] of Object.entries(data.metrics)) {
    const match = key.match(/^http_req_duration\{name:(.+)\}$/);
    if (match) endpoints[match[1]] = metric.values;
  }
  for (const [key, metric] of Object.entries(data.metrics)) {
    const match = key.match(/^http_reqs\{name:(.+)\}$/);
    if (match && endpoints[match[1]]) endpoints[match[1]].count = metric.values.count;
    const failed = key.match(/^http_req_failed\{name:(.+)\}$/);
    if (failed && endpoints[failed[1]]) endpoints[failed[1]].failRate = metric.values.rate;
  }
  const summary = {
    label: LABEL,
    vus: VUS,
    mixedVus: MIXED_VUS,
    receptionVus: RECEPTION_VUS,
    duration: DURATION,
    totals: {
      requests: data.metrics.http_reqs.values.count,
      rps: data.metrics.http_reqs.values.rate,
      failRate: data.metrics.http_req_failed.values.rate,
      duration: data.metrics.http_req_duration.values,
      checksPassRate: data.metrics.checks.values.rate,
    },
    endpoints,
  };
  return {
    [`results/${LABEL}.json`]: JSON.stringify(summary, null, 2),
    stdout: `${LABEL}: ${summary.totals.requests} istek, ${summary.totals.rps.toFixed(1)} istek/sn, hata oranı ${(summary.totals.failRate * 100).toFixed(2)}%\n`,
  };
}
