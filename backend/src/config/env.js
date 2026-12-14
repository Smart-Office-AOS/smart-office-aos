// Ortam değişkeninden pozitif sayı okur. Boş, sayı olmayan ya da sıfır ve altı değer verilirse
// varsayılan kullanılır; yazım hatası bir sınırı NaN yapıp kuralı sessizce kapatmasın.
function numberFromEnv(name, fallback) {
  const raw = process.env[name];
  const value = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(value) && value > 0 ? value : fallback;
}

module.exports = { numberFromEnv };
