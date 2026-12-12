// H8-7 (#158): results/*.json (k6 özeti) ve results/raw/*.csv (kaynak örnekleri) dosyalarından
// rapor tablolarını Markdown olarak üretir. Elle sayı yazılmaz; rapor bu çıktıdan kopyalanır.
//   node loadtest/summarize.js [etiket ...]
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, 'results');
const labels = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();

const ms = (value) => (value === undefined ? '—' : value.toFixed(1));
const pct = (value) => `${(value * 100).toFixed(2)}`;

function resources(label) {
  const file = path.join(dir, 'raw', `${label}.csv`);
  if (!fs.existsSync(file)) return null;
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').slice(1).map((line) => line.split(',').map(Number));
  // İlk örnek k6'nın başlangıcını (oturum açma) içerir; ortalamaya katılır, ayrıca gösterilmez.
  const col = (i) => rows.map((row) => row[i]).filter((v) => !Number.isNaN(v));
  const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const max = (list) => Math.max(...list);
  return {
    nodeCpuAvg: avg(col(1)), nodeCpuMax: max(col(1)), nodeRssMax: max(col(2)),
    pgCpuAvg: avg(col(3)), pgCpuMax: max(col(3)), pgRssMax: max(col(4)), connMax: max(col(5)), samples: rows.length,
  };
}

const runs = labels.map((label) => ({ label, ...JSON.parse(fs.readFileSync(path.join(dir, `${label}.json`), 'utf8')), res: resources(label) }));

console.log('### Koşu özeti\n');
console.log('| Koşu | Sanal kullanıcı (karma + resepsiyon) | Süre | İstek | İstek/sn | Hata % | p50 ms | p95 ms | Maks ms |');
console.log('|---|---|---|---:|---:|---:|---:|---:|---:|');
for (const run of runs) {
  const d = run.totals.duration;
  console.log(`| ${run.label} | ${run.vus} (${run.mixedVus} + ${run.receptionVus}) | ${run.duration} | ${run.totals.requests} | ${run.totals.rps.toFixed(1)} | ${pct(run.totals.failRate)} | ${ms(d.med)} | ${ms(d['p(95)'])} | ${ms(d.max)} |`);
}

console.log('\n### Sunucu kaynakları (2 sn aralıklı örnek; CPU % = çekirdek yüzdesi, 4 çekirdek = 400)\n');
console.log('| Koşu | Node CPU ort. | Node CPU maks. | Node RSS maks. MB | PostgreSQL CPU ort. | PostgreSQL CPU maks. | PostgreSQL RSS maks. MB | DB bağlantısı maks. | Örnek |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const { label, res } of runs) {
  if (!res) { console.log(`| ${label} | — | — | — | — | — | — | — | 0 |`); continue; }
  console.log(`| ${label} | ${res.nodeCpuAvg.toFixed(1)} | ${res.nodeCpuMax.toFixed(1)} | ${res.nodeRssMax.toFixed(0)} | ${res.pgCpuAvg.toFixed(1)} | ${res.pgCpuMax.toFixed(1)} | ${res.pgRssMax.toFixed(0)} | ${res.connMax} | ${res.samples} |`);
}

const NAMES = {
  giris: 'Giriş (POST /auth/login)', kullanici: 'GET /users/me', bildirim_sayisi: 'GET /notifications/unread-count',
  genel_bakis_ozet: 'Genel bakış: GET /reports/summary (ADMIN)', genel_bakis_doluluk: 'Genel bakış: GET /reports/occupancy (ADMIN)',
  ziyaret_listesi: 'GET /visits (ziyaret listesi)', davet_olustur: 'POST /visits (davet oluşturma)',
  rezervasyon_listesi: 'GET /reservations/me', bildirim_listesi: 'GET /notifications', qr_okutma: 'POST /reception/scan (QR okutma)',
};
for (const run of runs) {
  console.log(`\n### Uç noktalar: ${run.label}\n`);
  console.log('| Uç nokta | İstek | Hata % | p50 ms | p95 ms | Maks ms |');
  console.log('|---|---:|---:|---:|---:|---:|');
  for (const [name, title] of Object.entries(NAMES)) {
    const e = run.endpoints[name];
    if (!e) continue;
    console.log(`| ${title} | ${e.count ?? 0} | ${pct(e.failRate ?? 0)} | ${ms(e.med)} | ${ms(e['p(95)'])} | ${ms(e.max)} |`);
  }
}
