// Tarih-saat yardımcıları. Sunucu UTC (ISO 8601) alır ve döner; ekranda her zaman
// Europe/Istanbul saati gösterilir (tarayıcının saat dilimi ne olursa olsun).
//
// Türkiye 2016'dan beri yaz saati uygulamıyor, sabit UTC+3. Bu yüzden form girişi
// (<input type="datetime-local">) İstanbul saati kabul edilip "+03:00" ile UTC'ye çevrilir.

export const TIME_ZONE = 'Europe/Istanbul'
const ISTANBUL_OFFSET = '+03:00'

const dateTimeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const timeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
})

const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// "2026-12-11T22:30:00.000Z" -> "2026-12-12" (İstanbul günü; dosya adları için)
export function istanbulDateKey(iso) {
  return dayKeyFormat.format(new Date(iso))
}

// "2026-12-08T07:00:00.000Z" -> "08 Ara 2026 10:00"
export function formatDateTime(iso) {
  if (!iso) return ''
  return dateTimeFormat.format(new Date(iso))
}

// "2026-12-08T07:00:00.000Z" -> "10:00"
export function formatTime(iso) {
  if (!iso) return ''
  return timeFormat.format(new Date(iso))
}

// Başlangıç–bitiş aralığı; aynı gündeyse bitişte yalnızca saat yazılır.
// "08 Ara 2026 10:00 – 11:30"
export function formatRange(startIso, endIso) {
  const start = new Date(startIso)
  const end = new Date(endIso)
  const sameDay = dayKeyFormat.format(start) === dayKeyFormat.format(end)
  return `${dateTimeFormat.format(start)} – ${sameDay ? timeFormat.format(end) : dateTimeFormat.format(end)}`
}

// datetime-local değeri ("2026-12-08T10:00", İstanbul saati) -> UTC ISO; geçersizse null.
export function istanbulInputToIso(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || '')) return null
  const date = new Date(`${value}:00${ISTANBUL_OFFSET}`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

// İstanbul'da bugünün 00:00'ı (UTC ISO). Yaklaşan / Geçmiş ayrımı için.
export function startOfTodayIso(now = new Date()) {
  return istanbulInputToIso(`${toIstanbulInput(now).slice(0, 10)}T00:00`)
}

// datetime-local değerine dakika ekler (İstanbul saatinde); geçersizse ''.
export function addMinutesToInput(value, minutes) {
  const iso = istanbulInputToIso(value)
  if (!iso) return ''
  return toIstanbulInput(new Date(new Date(iso).getTime() + minutes * 60 * 1000))
}

// Date -> datetime-local değeri (İstanbul saati), ör. formdaki "en erken" sınırı için.
export function toIstanbulInput(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
