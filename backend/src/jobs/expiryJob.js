const prisma = require('../config/prisma');

const MINUTE_MS = 60 * 1000;

// K2: giriş QR'ı planlanan bitişten 30 dakika sonrasına kadar geçerlidir. Bu süre de
// geçtiği halde giriş yapılmamış (PLANNED) ziyaret artık gerçekleşemez ve kapanır.
const CHECK_IN_GRACE_MS = 30 * MINUTE_MS;
const DEFAULT_INTERVAL_MS = 5 * MINUTE_MS;

const OPEN_INVITATION_STATUSES = ['PENDING', 'SENT'];

// Süresi geçen ziyaretleri, davetleri ve QR'ları kapatır.
// Idempotent: her güncelleme yalnızca hâlâ açık durumdaki kayıtları seçer, iki kez
// çalışması (ya da iki sunucunun aynı anda çalıştırması) ek değişiklik yapmaz.
// Giriş yapılmış (CHECKED_IN) ziyarete dokunulmaz; durum makinesi buna izin vermez.
async function expireStale({ now = new Date() } = {}) {
  const visitCutoff = new Date(now.getTime() - CHECK_IN_GRACE_MS);

  return prisma.$transaction(async (tx) => {
    const visits = await tx.visit.updateMany({
      where: { status: 'PLANNED', scheduledEnd: { lt: visitCutoff } },
      data: { status: 'EXPIRED' },
    });

    // Süresi dolmuş ziyaretin açık daveti de kapanır (önceki çalışmalarda kaçanlar dahil).
    const invitations = await tx.invitation.updateMany({
      where: { status: { in: OPEN_INVITATION_STATUSES }, visit: { status: 'EXPIRED' } },
      data: { status: 'EXPIRED' },
    });

    // Geçerlilik süresi biten ya da ziyareti süresi dolmuş olan aktif QR'lar kapanır.
    const qrTokens = await tx.qrToken.updateMany({
      where: {
        status: 'ACTIVE',
        OR: [{ validUntil: { lt: now } }, { visit: { status: 'EXPIRED' } }],
      },
      data: { status: 'EXPIRED' },
    });

    return { visits: visits.count, invitations: invitations.count, qrTokens: qrTokens.count };
  });
}

// Zamanlanmış çalıştırma. Yalnızca sunucu başlangıcında (index.js) kurulur; testlerde
// app.js yüklendiğinde otomatik başlamaz. Bir çalışma sürerken sıradaki atlanır.
function startExpiryJob({
  intervalMs = DEFAULT_INTERVAL_MS,
  logger = console,
  run = expireStale,
} = {}) {
  let running = false;

  async function tick() {
    if (running) return;
    running = true;

    try {
      const result = await run();
      const total = result.visits + result.invitations + result.qrTokens;

      // Kişisel veri yok, yalnızca sayılar. Değişiklik yoksa her 5 dakikada log kirliliği olmasın.
      if (total > 0) {
        logger.info(
          `Süre dolumu: ${result.visits} ziyaret, ${result.invitations} davet, ${result.qrTokens} QR kapatıldı.`
        );
      }
    } catch (error) {
      logger.error(`Süre dolumu görevi başarısız: ${error.code || error.name || 'UNKNOWN'}`);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(tick, intervalMs);
  // Sunucu kapanırken açık zamanlayıcı süreci ayakta tutmasın.
  timer.unref?.();

  const firstRun = tick();

  return {
    firstRun,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  CHECK_IN_GRACE_MS,
  DEFAULT_INTERVAL_MS,
  expireStale,
  startExpiryJob,
};
