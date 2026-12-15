// REL-03 (H8-8, #159): geri yükleme provasında iki veritabanını karşılaştırır. Her tablo için satır
// sayısını ve tablonun tüm içeriğinin özetini (md5, satırlar metin olarak sıralanır) yazar; fark varsa
// çıkış kodu 1 olur. Kayıt içeriği ekrana yazılmaz (kişisel veri olabilir), yalnızca özet.
//
//   SOURCE_DATABASE_URL=<kaynak url> TARGET_DATABASE_URL=<hedef url> node scripts/backup/compare-db.js
//
// Adresler ortam değişkeniyle verilir: komut satırındaki parolayı aynı makinedeki her kullanıcı `ps`
// ile okuyabilir. Eski kullanım (adresler argüman olarak) çalışmaya devam eder ama uyarı yazar.
const path = require('node:path');
const { PrismaClient } = require(path.join(__dirname, '..', '..', 'backend', 'node_modules', '@prisma/client'));

async function describe(url) {
  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    const tables = await prisma.$queryRawUnsafe(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
    );
    const result = {};
    for (const { table_name: table } of tables) {
      const [row] = await prisma.$queryRawUnsafe(
        `SELECT count(*)::int AS rows, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS digest FROM "${table}" t`,
      );
      result[table] = row;
    }
    return result;
  } finally {
    await prisma.$disconnect();
  }
}

(async () => {
  const args = process.argv.slice(2);
  const source = process.env.SOURCE_DATABASE_URL || args[0];
  const target = process.env.TARGET_DATABASE_URL || args[1];
  if (!source || !target) {
    console.error('Kullanım: SOURCE_DATABASE_URL=<kaynak url> TARGET_DATABASE_URL=<hedef url> node scripts/backup/compare-db.js');
    process.exit(2);
  }
  if (args.length) {
    console.error('Uyarı: adresleri argüman olarak vermek parolayı komut satırında gösterir; SOURCE_DATABASE_URL ve TARGET_DATABASE_URL kullanın.');
  }
  const [a, b] = await Promise.all([describe(source), describe(target)]);
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  let differences = 0;
  console.log('| Tablo | Kaynak satır | Hedef satır | İçerik özeti aynı |');
  console.log('|---|---:|---:|:---:|');
  for (const name of names) {
    const same = a[name] && b[name] && a[name].rows === b[name].rows && a[name].digest === b[name].digest;
    if (!same) differences += 1;
    console.log(`| ${name} | ${a[name]?.rows ?? '—'} | ${b[name]?.rows ?? '—'} | ${same ? 'evet' : '**hayır**'} |`);
  }
  console.log(`\n${names.length} tablo, ${differences} fark.`);
  process.exitCode = differences ? 1 : 0;
})();
