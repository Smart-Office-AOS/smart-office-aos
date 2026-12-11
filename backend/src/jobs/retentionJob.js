// Saklama ve anonimleştirme görevi (Hafta 7, K23). Günde bir kez çalışır; ilk çalışma
// sunucu açılınca yapılır. DISABLE_JOBS=true iken kurulmaz (src/index.js).
const retentionService = require('../services/retentionService');

const DAY_MS = 24 * 60 * 60 * 1000;

function startRetentionJob({ intervalMs = DAY_MS, logger = console, run = retentionService.applyRetention } = {}) {
  let running = false;

  async function tick() {
    if (running) return;
    running = true;

    try {
      const result = await run();

      // Kişisel veri yok, yalnızca sayılar.
      if (result.changed) {
        logger.info(
          `Saklama: ${result.visitors} ziyaretçi anonimleşti; silinen: ${result.loginAttempts} giriş denemesi, ` +
            `${result.notifications} bildirim, ${result.sessions} oturum, ${result.accountTokens} hesap bağlantısı.`
        );
      }
    } catch (error) {
      logger.error(`Saklama görevi başarısız: ${error.code || error.name || 'UNKNOWN'}`);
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

module.exports = { startRetentionJob };
