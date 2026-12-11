// Kargo ve rezervasyon etiketleri (Hafta 5). Renkler docs/ui/ekran-icerik-listesi.md "Durum rozetleri".

export const PARCEL_STATUS = {
  WAITING: { label: 'Bekliyor', tone: 'warning' },
  DELIVERED: { label: 'Teslim edildi', tone: 'success' },
  RETURNED: { label: 'İade', tone: 'neutral' },
  CANCELLED: { label: 'İptal', tone: 'neutral' },
}

export const RESOURCE_TYPES = [
  { value: 'ROOM', label: 'Toplantı odası' },
  { value: 'DESK', label: 'Masa' },
]
export const resourceTypeLabel = (type) => RESOURCE_TYPES.find((item) => item.value === type)?.label ?? type

export const RESOURCE_STATUS = {
  AVAILABLE: { label: 'Kullanılabilir', tone: 'success' },
  MAINTENANCE: { label: 'Bakımda', tone: 'warning' },
  OUT_OF_SERVICE: { label: 'Kullanım dışı', tone: 'neutral' },
}

export const RESERVATION_STATUS = {
  ACTIVE: { label: 'Etkin', tone: 'info' },
  CANCELLED: { label: 'İptal edildi', tone: 'neutral' },
  AUTO_CANCELLED: { label: 'Otomatik iptal', tone: 'warning' },
}

// Sunucudaki kurallarla aynı (backend/src/config/reservations.js)
export const RESERVATION_RULES = {
  minMinutes: 15,
  maxMinutes: 8 * 60,
  maxAdvanceDays: 30,
  checkInEarlyMinutes: 15,
  noShowMinutes: 15,
}

// Kullanım onayı düğmesi şu an açık mı? (başlangıçtan 15 dk önce … bitiş)
export function canCheckIn(reservation, now = new Date()) {
  if (reservation.status !== 'ACTIVE' || reservation.checkedInAt) return false
  const opens = new Date(reservation.startAt).getTime() - RESERVATION_RULES.checkInEarlyMinutes * 60000
  return now.getTime() >= opens && now < new Date(reservation.endAt)
}
