// Üretim kurulumu: rolleri, kiosk bilgilendirme metinlerini (KVKK, İSG) ve ilk yöneticiyi
// oluşturur. Seed'in yerine geçer; seed üretimde çalıştırılmaz. Tekrar çalıştırılabilir:
// var olan kayda dokunmaz, ADMIN rolünde kullanıcı varsa yeni yönetici açmaz.
//
//   node scripts/bootstrap.js <e-posta> <ad> <soyad> [--notices metinler.json]
//
// Parola komut satırında verilmez: ADMIN_PASSWORD ortam değişkeninden okunur; yoksa ve
// terminal etkileşimliyse sorulur. Docker ile kullanım docs/kurulum.md "Üretim kurulumu"nda.
//
// --notices: [{ "type": "KVKK" | "ISG", "version", "title", "body" }] biçiminde, onaylı
// metinleri içeren JSON dosyası. Dosyadaki her yeni sürüm eklenir ve kioskta en son eklenen
// gösterilir; var olan sürüme dokunulmaz. Dosya verilmezse ve hiç metin yoksa
// prisma/baseData.js'teki örnek metinler eklenir; örnek metinler hukuki metin değildir.
require('dotenv').config();
const fs = require('node:fs');
const readline = require('node:readline');
const { ZodError } = require('zod');
const prisma = require('../src/config/prisma');
const { ensureRoles, ensureNotices, createFirstAdmin } = require('../src/services/bootstrapService');
const { NOTICES } = require('../prisma/baseData');

function parseArgs(argv) {
  const args = [];
  let noticesFile = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--notices') {
      noticesFile = argv[i + 1];
      i += 1;
    } else {
      args.push(argv[i]);
    }
  }
  const [email, firstName, lastName] = args;
  return { email, firstName, lastName, noticesFile };
}

// Yazılanı ekrana yansıtmadan parola sorar.
function askPassword(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = true;
    rl._writeToOutput = (text) => {
      if (!rl.stdoutMuted || text.includes(question)) rl.output.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function readPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) {
    throw new Error('Parola yok: ADMIN_PASSWORD ortam değişkenini verin ya da komutu etkileşimli terminalde (-it) çalıştırın.');
  }
  const first = await askPassword('Yönetici parolası (en az 8 karakter): ');
  const second = await askPassword('Parola (tekrar): ');
  if (first !== second) throw new Error('Parolalar aynı değil.');
  return first;
}

async function main() {
  const { email, firstName, lastName, noticesFile } = parseArgs(process.argv.slice(2));

  const roles = await ensureRoles(prisma);
  console.log(`Roller hazır: ${roles.join(', ')}`);

  if (noticesFile) {
    const approved = await ensureNotices(prisma, JSON.parse(fs.readFileSync(noticesFile, 'utf8')), { onlyIfEmpty: false });
    if (approved.created.length) console.log(`Onaylı metin eklendi: ${approved.created.join(', ')}`);
    if (approved.kept.length) console.log(`Bu sürüm zaten var, eklenmedi: ${approved.kept.join(', ')}`);
  }
  // Hâlâ metni olmayan tür kalırsa kiosk çalışmaz (503); örnek metin eklenir ve uyarılır.
  const samples = await ensureNotices(prisma, NOTICES);
  if (samples.created.length) {
    console.log(`UYARI: Örnek metin eklendi (${samples.created.join(', ')}); hukuki metin değildir. Onaylı metinleri --notices dosyasıyla yeni sürüm olarak ekleyin (docs/kurulum.md).`);
  }

  const adminCount = await prisma.userRole.count({ where: { role: { name: 'ADMIN' } } });
  if (adminCount > 0) {
    console.log('Yönetici zaten var; yeni yönetici açılmadı.');
    return;
  }
  if (!email || !firstName || !lastName) {
    console.error('Kullanım: node scripts/bootstrap.js <e-posta> <ad> <soyad> [--notices metinler.json]');
    process.exitCode = 1;
    return;
  }

  const password = await readPassword();
  const result = await createFirstAdmin(prisma, { email, firstName, lastName, password });
  if (result.created) {
    console.log(`İlk yönetici oluşturuldu: ${result.user.email}. Giriş yapıp diğer kullanıcıları Yönetim › Kullanıcılar'dan açın.`);
  } else if (result.reason === 'EMAIL_TAKEN') {
    console.error(`${email} adresiyle bir kullanıcı zaten var; yönetici açılmadı.`);
    process.exitCode = 1;
  } else {
    console.log('Yönetici zaten var; yeni yönetici açılmadı.');
  }
}

main()
  .catch((error) => {
    if (error instanceof ZodError) {
      const fields = error.issues.map((issue) => issue.path.join('.') || 'girdi');
      const hint = fields.includes('password') ? ' Parola en az 8, en çok 128 karakter olmalı.' : '';
      console.error(`Kurulum yapılamadı: geçersiz alan (${fields.join(', ')}).${hint}`);
    } else {
      console.error('Kurulum yapılamadı:', error.message);
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
