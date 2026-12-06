// Ziyaret durumları: metin ve rozet rengi (docs/ui/ekran-icerik-listesi.md "Durum rozetleri").
// Sıra, Davetlerim durum süzgecinde de kullanılır.
export const VISIT_STATUS = {
  PLANNED: { label: 'Planlandı', tone: 'info' },
  CHECKED_IN: { label: 'İçeride', tone: 'success' },
  CHECKED_OUT: { label: 'Ayrıldı', tone: 'neutral' },
  CANCELLED: { label: 'İptal', tone: 'danger' },
  EXPIRED: { label: 'Süresi doldu', tone: 'warning' },
}
