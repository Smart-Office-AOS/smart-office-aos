// İzin / düzeltme talepleri ve devam kayıtları için ortak etiketler.
export const REQUEST_STATUS = {
  PENDING: { label: 'Bekliyor', tone: 'warning' },
  APPROVED: { label: 'Onaylandı', tone: 'success' },
  REJECTED: { label: 'Reddedildi', tone: 'danger' },
  CANCELLED: { label: 'İptal edildi', tone: 'neutral' },
}

export const LEAVE_TYPES = [
  { value: 'ANNUAL', label: 'Yıllık izin' },
  { value: 'SICK', label: 'Hastalık izni' },
  { value: 'EXCUSE', label: 'Mazeret izni' },
  { value: 'UNPAID', label: 'Ücretsiz izin' },
  { value: 'OTHER', label: 'Diğer' },
]

export const leaveTypeLabel = (type) => LEAVE_TYPES.find((item) => item.value === type)?.label ?? type

// "2026-12-14" -> "14 Ara 2026"
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
export function formatDateOnly(value) {
  if (!value) return ''
  return dateFormat.format(new Date(`${value}T00:00:00Z`))
}

// 485 -> "8 sa 5 dk"
export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} dk`
  return rest === 0 ? `${hours} sa` : `${hours} sa ${rest} dk`
}

// Konum sonucu -> çalışana gösterilecek açıklama
export const LOCATION_MESSAGES = {
  OK: null,
  MISSING: 'Konumunuz alınamadı. Kaydınız resepsiyon incelemesine gönderildi; gerekirse resepsiyona başvurun.',
  INACCURATE: 'Konumunuz yeterince kesin değil. Kaydınız resepsiyon incelemesine gönderildi.',
  OUTSIDE: 'Konumunuz ofis çevresinde görünmüyor. Kaydınız resepsiyon incelemesine gönderildi.',
  UNCONFIGURED: 'Ofis konumu tanımlı değil. Kaydınız resepsiyon incelemesine gönderildi.',
}

// İstanbul'a göre bugünün tarihi: "2026-12-08"
export function istanbulToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now)
}
