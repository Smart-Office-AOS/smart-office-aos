// Acil durum ekranının metinleri ve durum etiketleri (issue #145).

export const EVACUATION_STATUS = {
  UNVERIFIED: { label: 'Henüz doğrulanmadı', short: 'Doğrulanmadı', tone: 'warning' },
  CHECKED: { label: 'Kontrol edildi', short: 'Kontrol edildi', tone: 'info' },
  EVACUATED: { label: 'Tahliye edildi', short: 'Tahliye edildi', tone: 'success' },
}
export const STATUS_ORDER = ['UNVERIFIED', 'CHECKED', 'EVACUATED']

export const DISCLAIMER =
  'Bu modül fiziksel alarm, sensör ya da turnikeye bağlı değildir. Liste, olay başladığı andaki giriş ' +
  'kayıtlarına dayanır ve binada bulunan herkesi göstermeyebilir. Gerçek bir acil durumda yetkililerin ' +
  'talimatlarına uyun.'
