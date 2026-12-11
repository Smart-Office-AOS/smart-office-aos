// Resepsiyon › Bugünkü ziyaretler üstündeki anlık doluluk kartı (issue #133, RPT-01).
// Tanımlar K18: bugün açılmış ve kapanmamış devam kaydı = içerideki çalışan;
// bugün giriş yapmış ve çıkmamış ziyaret = içerideki ziyaretçi. 30 sn'de bir tazelenir.
import { getOccupancy } from '../../api/reports'
import { useApiResource } from '../../hooks/useApiResource'
import { useAutoRefresh } from '../../hooks/useAutoRefresh'
import { formatTime } from '../../utils/datetime'
import { formatNumber } from './reportFormat'
import './Reports.css'

export const OCCUPANCY_REFRESH_MS = 30000

export default function OccupancyCard() {
  const { data, error, reload } = useApiResource((signal) => getOccupancy({}, { signal }), 'occupancy')
  useAutoRefresh(reload, OCCUPANCY_REFRESH_MS)

  // Kart yardımcı bilgidir: hata ya da ilk yüklemede sayfayı meşgul etmez
  if (!data) {
    return error ? (
      <section className="card occupancy-card" aria-label="Anlık doluluk">
        <span className="occupancy-card__item">Doluluk bilgisi alınamadı.</span>
      </section>
    ) : null
  }

  return (
    <section className="card occupancy-card" aria-label="Anlık doluluk">
      <span className="occupancy-card__item">
        <strong>{formatNumber(data.employeesInside)}</strong> çalışan içeride
      </span>
      <span className="occupancy-card__item">
        <strong>{formatNumber(data.visitorsInside)}</strong> ziyaretçi içeride
      </span>
      <span className="occupancy-card__item">
        <strong>{formatNumber(data.total)}</strong> toplam
      </span>
      <span className="occupancy-card__updated">Son güncelleme {formatTime(data.updatedAt)}</span>
    </section>
  )
}
