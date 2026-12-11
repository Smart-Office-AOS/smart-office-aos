// Kullanılmayan rezervasyonların otomatik iptali (Hafta 5, RES-04, K14)
// Başlangıçtan RESERVATION_NO_SHOW_MINUTES dakika sonra kullanım onayı (checkedInAt) yoksa
// rezervasyon AUTO_CANCELLED olur, oda/masa başkalarına açılır ve sahibine bildirim gider.
//
// Idempotent: her kayıt "hâlâ ACTIVE ve onaysız" koşuluyla tek tek güncellenir; iş iki kez
// (ya da iki sunucuda aynı anda) çalışsa da bir rezervasyon yalnızca bir kez iptal edilir,
// bildirim ve audit de bir kez yazılır. Bu arada kullanıcı onay verirse iptal edilmez.
const prisma = require('../config/prisma');
const auditService = require('../services/auditService');
const notificationService = require('../services/notificationService');
const { RESERVATION_NO_SHOW_MINUTES } = require('../config/reservations');

const MINUTE_MS = 60 * 1000;
const DEFAULT_INTERVAL_MS = 5 * MINUTE_MS;
const BATCH_SIZE = 200;

const timeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

async function cancelNoShows({ now = new Date(), graceMinutes = RESERVATION_NO_SHOW_MINUTES, notify = true } = {}) {
  const cutoff = new Date(now.getTime() - graceMinutes * MINUTE_MS);
  const candidates = await prisma.reservation.findMany({
    where: { status: 'ACTIVE', checkedInAt: null, startAt: { lte: cutoff } },
    select: { id: true },
    orderBy: { startAt: 'asc' },
    take: BATCH_SIZE,
  });

  const cancelled = [];
  for (const { id } of candidates) {
    const reservation = await prisma.$transaction(async (tx) => {
      const claimed = await tx.reservation.updateMany({
        where: { id, status: 'ACTIVE', checkedInAt: null },
        data: {
          status: 'AUTO_CANCELLED',
          cancelledAt: now,
          cancelReason: `Başlangıçtan ${graceMinutes} dakika sonra kullanım onayı verilmedi.`,
        },
      });
      if (claimed.count !== 1) return null;

      const row = await tx.reservation.findUnique({
        where: { id },
        include: { resource: { select: { name: true } } },
      });
      await auditService.record(tx, {
        actorId: null,
        action: auditService.AUDIT_ACTIONS.RESERVATION_AUTO_CANCELLED,
        entityType: auditService.ENTITY_TYPES.RESERVATION,
        entityId: id,
        metadata: { resourceId: row.resourceId, userId: row.userId, startAt: row.startAt, graceMinutes },
      });
      return row;
    });
    if (reservation) cancelled.push(reservation);
  }

  if (notify) {
    for (const reservation of cancelled) {
      await notificationService.notify(reservation.userId, {
        type: notificationService.NOTIFICATION_TYPES.RESERVATION_CANCELLED,
        title: 'Rezervasyonunuz otomatik iptal edildi',
        body: `${reservation.resource.name}, ${timeFormat.format(reservation.startAt)}: başlangıçtan ${graceMinutes} dakika içinde kullanım onayı verilmedi.`,
        link: '/portal/reservations',
      });
    }
  }

  return { cancelled: cancelled.length };
}

// Zamanlanmış çalıştırma; yalnızca sunucu başlangıcında (index.js). Bir çalışma sürerken sıradaki atlanır.
function startReservationNoShowJob({ intervalMs = DEFAULT_INTERVAL_MS, logger = console, run = cancelNoShows } = {}) {
  let running = false;

  async function tick() {
    if (running) return;
    running = true;
    try {
      const result = await run();
      if (result.cancelled > 0) logger.info(`Otomatik iptal: ${result.cancelled} kullanılmayan rezervasyon.`);
    } catch (error) {
      logger.error(`Otomatik rezervasyon iptali başarısız: ${error.code || error.name || 'UNKNOWN'}`);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  const firstRun = tick();

  return {
    firstRun,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = { DEFAULT_INTERVAL_MS, cancelNoShows, startReservationNoShowJob };
