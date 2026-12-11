// Rapor ekranlarının ortak etiketleri ve tarih yardımcıları (Hafta 6).
import { formatMinutes, formatDateOnly } from '../../utils/requests'

export const REPORT_SECTIONS = {
  visits: { label: 'Ziyaret', dailyTitle: 'Günlük ziyaret (planlanan gün)' },
  attendance: { label: 'Devam', dailyTitle: 'Günlük gelen çalışan' },
  parcels: { label: 'Kargo', dailyTitle: 'Günlük gelen kargo' },
  reservations: { label: 'Rezervasyon', dailyTitle: 'Günlük rezervasyon' },
}

export const PRESETS = [
  { value: 'today', label: 'Bugün' },
  { value: '7d', label: 'Son 7 gün' },
  { value: '30d', label: 'Son 30 gün' },
  { value: 'month', label: 'Bu ay' },
  { value: 'custom', label: 'Tarih aralığı' },
]

// "2026-12-11" + n gün (takvim günü; saat dilimi etkisi yok)
export function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function presetRange(preset, today) {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case '30d':
      return { from: addDays(today, -29), to: today }
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today }
    default:
      return { from: addDays(today, -6), to: today }
  }
}

const numberFormat = new Intl.NumberFormat('tr-TR')
export const formatNumber = (value) => (value === null || value === undefined ? '—' : numberFormat.format(value))
export const formatPercent = (rate) =>
  rate === null || rate === undefined ? '—' : `%${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(rate * 100)}`

// "2026-12-11" -> "11 Ara"
const shortDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const formatShortDate = (date) => shortDate.format(new Date(`${date}T00:00:00Z`))

// Özetten bölümün sayı kartları
export function sectionTiles(section, data) {
  const kpi = data[section]
  if (!kpi) return []
  switch (section) {
    case 'visits':
      return [
        { label: 'Ziyaret', value: formatNumber(kpi.total), hint: `${formatNumber(kpi.walkIns)} davetsiz` },
        { label: 'Giriş yapan', value: formatNumber(kpi.checkedIn) },
        { label: 'Ortalama ziyaret süresi', value: formatMinutes(kpi.averageDurationMinutes) },
        { label: 'Süresi dolan / iptal', value: `${formatNumber(kpi.byStatus.EXPIRED)} / ${formatNumber(kpi.byStatus.CANCELLED)}` },
      ]
    case 'attendance':
      return [
        { label: 'Çalışan', value: formatNumber(kpi.employees), hint: `${formatNumber(kpi.presentDays)} kişi-gün` },
        { label: 'Toplam çalışma', value: formatMinutes(kpi.totalWorkMinutes) },
        { label: 'Ortalama kayıt süresi', value: formatMinutes(kpi.averageWorkMinutes) },
        { label: 'Geç kalınan gün', value: formatNumber(kpi.lateDays) },
      ]
    case 'parcels':
      return [
        { label: 'Gelen kargo', value: formatNumber(kpi.total) },
        { label: 'Teslim edilen', value: formatNumber(kpi.byStatus.DELIVERED) },
        { label: 'Şu an bekleyen', value: formatNumber(kpi.waitingNow), hint: 'Tarihten bağımsız' },
        { label: 'Ortalama bekleme', value: formatMinutes(kpi.averageWaitMinutes) },
      ]
    case 'reservations':
      return [
        { label: 'Rezervasyon', value: formatNumber(kpi.total), hint: `${formatNumber(kpi.checkedIn)} kullanım onaylı` },
        { label: 'İptal / otomatik iptal', value: `${formatNumber(kpi.byStatus.CANCELLED)} / ${formatNumber(kpi.byStatus.AUTO_CANCELLED)}` },
        {
          label: 'Oda kullanım oranı',
          value: formatPercent(kpi.roomUtilization.rate),
          hint: 'İş günleri 08:00–18:00',
        },
      ]
    default:
      return []
  }
}

export { formatMinutes, formatDateOnly }
