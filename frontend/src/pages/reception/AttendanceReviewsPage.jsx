// Resepsiyon › Devam incelemesi (issue #105, ATT-06)
// Konumu alınamayan / ofis dışında görünen / kesinliği düşük devam kayıtları burada
// incelemeye düşer. Resepsiyon kişiyi tanıyorsa onaylar, değilse reddeder; çalışan bildirim alır.
import { useState } from 'react'
import PageHeader from '../../components/PageHeader'
import PersonCell from '../../components/PersonCell'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import { listAttendanceReviews, reviewAttendance } from '../../api/attendance'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime, formatTime } from '../../utils/datetime'
import DecisionModal from '../manager/DecisionModal'
import '../portal/Portal.css'

const METHOD_LABELS = {
  QR_LOCATION: 'QR + konum',
  QR_ONLY: 'Yalnızca QR (konum yok)',
  RECEPTION_REVIEW: 'Resepsiyon incelemesi',
}

export default function AttendanceReviewsPage() {
  const toast = useToast()
  const { user } = useAuth()
  const [deciding, setDeciding] = useState(null)
  const reviews = useApiResource((signal) => listAttendanceReviews({ signal }), 'attendance-reviews')

  async function submit(body) {
    await reviewAttendance(deciding.record.id, body)
    setDeciding(null)
    toast.success(body.decision === 'APPROVED' ? 'Kayıt onaylandı.' : 'Kayıt reddedildi.')
    reviews.reload()
  }

  function renderList() {
    if (reviews.error) return <ErrorState message={reviews.error.message} onRetry={reviews.reload} />
    if (!reviews.data) return <div className="card__body"><LoadingState rows={3} /></div>
    const list = reviews.data.data
    if (list.length === 0) {
      return <EmptyState title="İncelenecek kayıt yok" description="Konumu doğrulanamayan devam kayıtları burada görünür." />
    }
    return (
      <ul className="request-list">
        {list.map((record) => {
          const own = record.user.id === user?.id
          const title = own ? 'Kendi kaydınızı inceleyemezsiniz.' : undefined
          return (
            <li key={record.id}>
              <div>
                <PersonCell
                  user={record.user}
                  suffix={record.user.department ? <span className="cell-muted"> · {record.user.department}</span> : null}
                />
                <p className="request-list__title">
                  Giriş {formatDateTime(record.checkInAt)}
                  {record.checkOutAt && ` · çıkış ${formatTime(record.checkOutAt)}`}
                </p>
                <p className="cell-muted">
                  {METHOD_LABELS[record.checkInMethod] ?? record.checkInMethod}
                  {record.checkInAccuracyM ? ` · konum kesinliği ~${record.checkInAccuracyM} m` : ''}
                </p>
              </div>
              <div className="request-list__side">
                <StatusBadge tone="warning">İnceleme bekliyor</StatusBadge>
                <div className="request-list__actions">
                  <button type="button" className="btn btn-small btn-secondary" disabled={own} title={title} onClick={() => setDeciding({ record, decision: 'REJECTED' })}>
                    Reddet
                  </button>
                  <button type="button" className="btn btn-small btn-primary" disabled={own} title={title} onClick={() => setDeciding({ record, decision: 'APPROVED' })}>
                    Onayla
                  </button>
                </div>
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
        title="Devam incelemesi"
        description="Konumu doğrulanamayan giriş kayıtları. Kişiyi tanıyorsanız onaylayın."
      />
      <section className="card" aria-label="İnceleme bekleyen kayıtlar"><TruncatedNotice body={reviews.data} hint="Önce en eski kayıtlar gösterilir; incelendikçe kalanlar listeye gelir." />{renderList()}</section>
      {deciding && (
        <DecisionModal
          title={deciding.decision === 'APPROVED' ? 'Kaydı onayla' : 'Kaydı reddet'}
          description={`${deciding.record.user.firstName} ${deciding.record.user.lastName} bilgilendirilecek.`}
          decision={deciding.decision}
          onSubmit={submit}
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  )
}
