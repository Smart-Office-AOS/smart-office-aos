// Kişisel › Kargolarım (issue #123, PRC-05) — docs/ui/ekran-icerik-listesi.md 3.5 (g)
// Adıma gelen kargolar: bekleyenler üstte; firma/açıklama, geliş zamanı, durum ve teslim bilgisi.
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { listMyParcels } from '../../api/parcels'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime } from '../../utils/datetime'
import { PARCEL_STATUS } from '../../utils/officeLabels'
import './Portal.css'

export default function MyParcelsPage() {
  const parcels = useApiResource((signal) => listMyParcels({ signal }), 'my-parcels')
  const list = parcels.data?.data ?? []
  const waiting = list.filter((parcel) => parcel.status === 'WAITING').length

  function renderList() {
    if (parcels.error) return <ErrorState message={parcels.error.message} onRetry={parcels.reload} />
    if (!parcels.data) return <div className="card__body"><LoadingState rows={3} label="Kargolar yükleniyor…" /></div>
    if (list.length === 0) {
      return <EmptyState title="Kargonuz yok" description="Adınıza kargo geldiğinde burada ve bildirimlerde görünür." />
    }
    return (
      <ul className="request-list">
        {list.map((parcel) => {
          const info = PARCEL_STATUS[parcel.status]
          return (
            <li key={parcel.id}>
              <div>
                <p className="request-list__title">
                  {[parcel.carrier, parcel.description].filter(Boolean).join(' · ') || 'Kargo'}
                </p>
                {parcel.trackingNumber && <p className="cell-muted">Takip no: {parcel.trackingNumber}</p>}
                <p className="cell-muted">Geliş: {formatDateTime(parcel.arrivedAt)}</p>
                {parcel.status === 'DELIVERED' && (
                  <p className="cell-muted">
                    Teslim: {formatDateTime(parcel.deliveredAt)} · {parcel.deliveredToName}
                  </p>
                )}
              </div>
              <div className="request-list__side">
                <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <PageHeader
        title="Kargolarım"
        description={
          waiting > 0
            ? `Resepsiyonda sizi bekleyen ${waiting} kargo var.`
            : 'Adınıza gelen kargoları takip edin.'
        }
      />
      <section className="card" aria-label="Kargolarım"><TruncatedNotice body={parcels.data} hint="En eski kargolar listede yok." />{renderList()}</section>
    </>
  )
}
