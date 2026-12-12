// H8-7 (#158): yük sırasında sunucu kaynaklarını örnekler (Linux /proc). Her aralıkta node (arka uç)
// ve tüm postgres süreçleri için CPU (önceki örnekten bu yana fark; 100 = bir çekirdek), RSS ve
// yük veritabanındaki bağlantı sayısını CSV'ye yazar. `ps %cpu` ömür boyu ortalama verdiği için kullanılmaz.
//
//   node loadtest/sample.js --pid <arka uç pid> --out loadtest/results/raw/vu30-1.csv --seconds 330
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : fallback;
};
const backendPid = Number(arg('pid'));
const out = arg('out');
const seconds = Number(arg('seconds', 330));
const intervalMs = Number(arg('interval', 2000));
const dbName = arg('db', 'smart_office_load');
if (!backendPid || !out) {
  console.error('Kullanım: node sample.js --pid <pid> --out <dosya.csv> [--seconds 330] [--interval 2000]');
  process.exit(1);
}

const TICKS = Number(execFileSync('getconf', ['CLK_TCK']).toString().trim());
const PAGE = Number(execFileSync('getconf', ['PAGESIZE']).toString().trim());

function stat(pid) {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return { ticks: Number(fields[11]) + Number(fields[12]), rss: Number(fields[21]) * PAGE };
  } catch {
    return null;
  }
}

function postgresPids() {
  return fs.readdirSync('/proc').filter((name) => /^\d+$/.test(name)).filter((pid) => {
    try {
      return fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim().startsWith('postgres');
    } catch {
      return false;
    }
  });
}

function connections() {
  const sql = `SELECT count(*) FROM pg_stat_activity WHERE datname = '${dbName}'`;
  try {
    return Number(execFileSync('su', ['postgres', '-c', `psql -Atc "${sql}"`]).toString().trim());
  } catch {
    return '';
  }
}

function snapshot() {
  const node = stat(backendPid);
  let pgTicks = 0;
  let pgRss = 0;
  for (const pid of postgresPids()) {
    const s = stat(pid);
    if (s) { pgTicks += s.ticks; pgRss += s.rss; }
  }
  return { at: Date.now(), node, pgTicks, pgRss };
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, 'saniye,node_cpu_yuzde,node_rss_mb,postgres_cpu_yuzde,postgres_rss_mb,db_baglanti\n');
let previous = snapshot();
const started = previous.at;
const timer = setInterval(() => {
  const current = snapshot();
  if (!current.node) {
    clearInterval(timer);
    return;
  }
  const elapsed = (current.at - previous.at) / 1000;
  const nodeCpu = ((current.node.ticks - previous.node.ticks) / TICKS / elapsed) * 100;
  // Bu aralıkta biten postgres süreçleri farkı eksiye çekebilir; o örnek 0 sayılır.
  const pgCpu = Math.max(0, ((current.pgTicks - previous.pgTicks) / TICKS / elapsed) * 100);
  fs.appendFileSync(out, [
    ((current.at - started) / 1000).toFixed(0), nodeCpu.toFixed(1), (current.node.rss / 1048576).toFixed(1),
    pgCpu.toFixed(1), (current.pgRss / 1048576).toFixed(1), connections(),
  ].join(',') + '\n');
  previous = current;
  if (current.at - started >= seconds * 1000) clearInterval(timer);
}, intervalMs);
