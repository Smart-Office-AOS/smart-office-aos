// İstanbul saat dilimi yardımcıları. Türkiye 2016'dan beri yaz saati uygulamıyor: sabit UTC+3.
const OFFSET_MS = 3 * 60 * 60 * 1000;

// Anın İstanbul takvim günü, "YYYY-MM-DD"
function istanbulDateString(date) {
  return new Date(new Date(date).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

// @db.Date alanına yazılacak değer (gece yarısı UTC olarak saklanır)
function istanbulDate(date) {
  return new Date(`${istanbulDateString(date)}T00:00:00.000Z`);
}

// Anın İstanbul saatindeki dakikası (0-1439)
function istanbulMinuteOfDay(date) {
  const shifted = new Date(new Date(date).getTime() + OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

// "YYYY-MM-DD" -> o günün İstanbul 00:00'ı (UTC Date)
function istanbulDayStart(dateString) {
  return new Date(new Date(`${dateString}T00:00:00.000Z`).getTime() - OFFSET_MS);
}

module.exports = { istanbulDateString, istanbulDate, istanbulMinuteOfDay, istanbulDayStart };
