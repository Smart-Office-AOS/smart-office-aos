// Raporlama ayarları (Hafta 6, RPT-01…07, K16–K18). Ekip onayı bekleyen öneri değerlerdir.

// Tek raporda seçilebilecek en uzun aralık (gün)
const REPORT_MAX_DAYS = 92;
// Varsayılan aralık: bugün dahil son 7 gün
const REPORT_DEFAULT_DAYS = 7;
// Liste ve dışa aktarmada en fazla satır (K17)
const REPORT_MAX_ROWS = 5000;
// Oda kullanım oranı için mesai penceresi (İstanbul saati, K18)
const WORKDAY_START_HOUR = 8;
const WORKDAY_END_HOUR = 18;

module.exports = {
  REPORT_MAX_DAYS,
  REPORT_DEFAULT_DAYS,
  REPORT_MAX_ROWS,
  WORKDAY_START_HOUR,
  WORKDAY_END_HOUR,
};
