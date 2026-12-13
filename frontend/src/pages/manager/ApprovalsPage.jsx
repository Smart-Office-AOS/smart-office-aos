// Departmanım › Onay bekleyenler (issue #105) — docs/ui/ekran-icerik-listesi.md 3.4 (b)
// Sekmeler: İzin / Devam düzeltmesi. Yönetici kendi departmanındaki çalışanların taleplerini,
// admin tüm talepleri görür. Kendi talebi ya da başka bir yöneticinin talebi (admin onayı
// gerekir) listede görünür ama düğmeler kapalıdır (backend canDecide).
import { useState } from 'react'
import PageHeader from '../../components/PageHeader'
import PersonCell from '../../components/PersonCell'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import { decideLeaveRequest, listLeaveRequests } from '../../api/leave'
import { decideCorrection, listCorrections } from '../../api/attendance'
import { announceNotificationsChanged } from '../../hooks/useUnreadNotifications'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime, formatTime } from '../../utils/datetime'
import { REQUEST_STATUS, formatDateOnly, leaveTypeLabel } from '../../utils/requests'
import DecisionModal from './DecisionModal'
import '../portal/Portal.css'

const NOT_ALLOWED = 'Kendi talebinizi ya da bir yöneticinin talebini onaylayamazsınız (admin onayı gerekir).'

function DecisionButtons({ item, onDecide }) {
  const title = item.canDecide ? undefined : NOT_ALLOWED
  return (
    <div className="request-list__actions">
      <button type="button" className="btn btn-small btn-secondary" disabled={!item.canDecide} title={title} onClick={() => onDecide(item, 'REJECTED')}>
        Reddet
      </button>
      <button type="button" className="btn btn-small btn-primary" disabled={!item.canDecide} title={title} onClick={() => onDecide(item, 'APPROVED')}>
        Onayla
      </button>
    </div>
  )
}

function RequestList({ resource, emptyTitle, renderItem }) {
  if (resource.error) return <ErrorState message={resource.error.message} onRetry={resource.reload} />
  if (!resource.data) return <div className="card__body"><LoadingState rows={3} /></div>
  const list = resource.data.data
  if (list.length === 0) return <EmptyState title={emptyTitle} description="Yeni talepler geldiğinde bildirim alırsınız." />
  return <ul className="request-list">{list.map(renderItem)}</ul>
}

// "14:40 – 18:05" ya da çıkış yoksa "14:40 giriş, çıkış yok"
function timeRange(start, end) {
  return end ? `${formatTime(start)} – ${formatTime(end)}` : `${formatTime(start)} giriş, çıkış yok`
}

function Person({ user }) {
  return (
    <PersonCell
      user={user}
      suffix={user.department ? <span className="cell-muted"> · {user.department}</span> : null}
    />
  )
}

export default function ApprovalsPage() {
  const toast = useToast()
  const { roles = [] } = useAuth()
  const [tab, setTab] = useState('leave')
  const [status, setStatus] = useState('PENDING')
  const [deciding, setDeciding] = useState(null)

  const leaves = useApiResource((signal) => listLeaveRequests({ status: status || undefined }, { signal }), `leaves-${status}`)
  const corrections = useApiResource((signal) => listCorrections({ status: status || undefined }, { signal }), `corrections-${status}`)
  const pendingCount = (resource) => (status === 'PENDING' && resource.data ? resource.data.data.length : null)

  function openDecision(kind) {
    return (item, decision) => setDeciding({ kind, item, decision })
  }

  async function submitDecision(body) {
    const { kind, item } = deciding
    if (kind === 'leave') await decideLeaveRequest(item.id, body)
    else await decideCorrection(item.id, body)
    setDeciding(null)
    toast.success(body.decision === 'APPROVED' ? 'Talep onaylandı.' : 'Talep reddedildi.')
    announceNotificationsChanged()
    if (kind === 'leave') leaves.reload()
    else corrections.reload()
  }

  const renderLeave = (leave) => (
    <li key={leave.id}>
      <div>
        <Person user={leave.user} />
        <p className="request-list__title">{leaveTypeLabel(leave.type)} · {leave.days} gün</p>
        <p>
          {formatDateOnly(leave.startDate)}
          {leave.endDate !== leave.startDate && ` – ${formatDateOnly(leave.endDate)}`}
        </p>
        {leave.description && <p className="cell-muted">{leave.description}</p>}
        {leave.decisionNote && <p className="cell-muted">Not: {leave.decisionNote}</p>}
      </div>
      <div className="request-list__side">
        <StatusBadge tone={REQUEST_STATUS[leave.status].tone}>{REQUEST_STATUS[leave.status].label}</StatusBadge>
        {leave.status === 'PENDING' && <DecisionButtons item={leave} onDecide={openDecision('leave')} />}
      </div>
    </li>
  )

  const renderCorrection = (item) => (
    <li key={item.id}>
      <div>
        <Person user={item.requester} />
        <p className="request-list__title">Devam düzeltmesi · {formatDateTime(item.previousCheckInAt)}</p>
        <p>
          Kayıtlı: {timeRange(item.previousCheckInAt, item.previousCheckOutAt)} → İstenen:{' '}
          <strong>{timeRange(item.requestedCheckInAt, item.requestedCheckOutAt)}</strong>
        </p>
        <p className="cell-muted">{item.reason}</p>
        {item.decisionNote && <p className="cell-muted">Not: {item.decisionNote}</p>}
        <p className="cell-muted">Gönderildi: {formatDateTime(item.createdAt)}</p>
      </div>
      <div className="request-list__side">
        <StatusBadge tone={REQUEST_STATUS[item.status].tone}>{REQUEST_STATUS[item.status].label}</StatusBadge>
        {item.status === 'PENDING' && <DecisionButtons item={item} onDecide={openDecision('correction')} />}
      </div>
    </li>
  )

  const tabs = [
    { id: 'leave', label: 'İzin', count: pendingCount(leaves) },
    { id: 'correction', label: 'Devam düzeltmesi', count: pendingCount(corrections) },
  ]

  return (
    <>
      <PageHeader
        title="Onay bekleyenler"
        description={
          roles.includes('ADMIN')
            ? 'Tüm departmanların izin ve devam düzeltme talepleri. Yöneticilerin taleplerini yalnızca siz onaylayabilirsiniz.'
            : 'Departmanınızdaki izin ve devam düzeltme talepleri.'
        }
      />
      <div className="tabs" role="tablist" aria-label="Talep türü">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.count ? <span className="tabs__count">{item.count}</span> : null}
          </button>
        ))}
      </div>
      <section className="card" role="tabpanel" aria-label={tab === 'leave' ? 'İzin talepleri' : 'Düzeltme talepleri'}>
        <div className="toolbar">
          <select aria-label="Durum" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="PENDING">Bekleyenler</option>
            <option value="APPROVED">Onaylananlar</option>
            <option value="REJECTED">Reddedilenler</option>
            <option value="">Tümü</option>
          </select>
        </div>
        <TruncatedNotice body={(tab === 'leave' ? leaves : corrections).data} hint="Durum filtresini daraltın." />
        {tab === 'leave' ? (
          <RequestList resource={leaves} emptyTitle="Bekleyen izin talebi yok" renderItem={renderLeave} />
        ) : (
          <RequestList resource={corrections} emptyTitle="Bekleyen düzeltme talebi yok" renderItem={renderCorrection} />
        )}
      </section>

      {deciding && (
        <DecisionModal
          title={deciding.decision === 'APPROVED' ? 'Talebi onayla' : 'Talebi reddet'}
          description={`${deciding.kind === 'leave' ? deciding.item.user.firstName : deciding.item.requester.firstName} bilgilendirilecek.`}
          decision={deciding.decision}
          onSubmit={submitDecision}
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  )
}
