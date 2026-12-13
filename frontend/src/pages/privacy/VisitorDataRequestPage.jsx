// Resepsiyon › KVKK talebi (issue #146, PRV-04, K24): ziyaretçi adına talep açma.
// Ziyaretçi ad, e-posta ya da şirketle aranır (anonimleşmiş kayıtlar gelmez, e-posta maskeli).
import { useState } from 'react'
import { Search } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { listMyDataRequests, searchVisitorsForRequest } from '../../api/dataRequests'
import { useApiResource } from '../../hooks/useApiResource'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { formatDateTime } from '../../utils/datetime'
import { REQUEST_STATUS } from '../../utils/requests'
import DataRequestFormModal from './DataRequestFormModal'
import { dataRequestTypeLabel } from './dataRequestLabels'
import '../portal/Portal.css'
import './Privacy.css'

export default function VisitorDataRequestPage() {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const term = useDebouncedValue(search.trim())
  const [selected, setSelected] = useState(null)
  const visitors = useApiResource(
    (signal) => (term.length >= 2 ? searchVisitorsForRequest(term, { signal }) : Promise.resolve(null)),
    term,
  )
  const created = useApiResource((signal) => listMyDataRequests({ signal }), 'my-visitor-requests')
  const visitorRequests = (created.data?.data ?? []).filter((request) => request.subjectType === 'VISITOR')

  function renderResults() {
    if (term.length < 2) return <p className="privacy-search-hint">Aramak için en az 2 karakter yazın.</p>
    if (visitors.error) return <ErrorState message={visitors.error.message} onRetry={visitors.reload} />
    if (!visitors.data) return <div className="card__body"><LoadingState rows={2} label="Aranıyor…" /></div>
    if (visitors.data.length === 0) return <EmptyState title="Ziyaretçi bulunamadı" description="Adı, e-postayı ya da şirketi farklı yazmayı deneyin." />
    return (
      <ul className="request-list">
        {visitors.data.map((visitor) => (
          <li key={visitor.id}>
            <div>
              <p className="request-list__title">{visitor.fullName}</p>
              <p className="cell-muted">
                {[visitor.company, visitor.email, visitor.lastVisitAt && `Son ziyaret: ${formatDateTime(visitor.lastVisitAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="request-list__side">
              <button type="button" className="btn btn-small btn-primary" onClick={() => setSelected(visitor)}>
                Talep aç
              </button>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      <PageHeader
        title="Ziyaretçi KVKK talebi"
        description="Ziyaretçinin erişim, düzeltme ya da silme talebini onun adına kaydedin. Kimliğini doğruladıktan sonra talep açın."
      />
      <section className="card" aria-label="Ziyaretçi ara">
        <div className="toolbar" role="search">
          <label className="toolbar__search">
            <span className="visually-hidden">Ziyaretçi ara</span>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Ad, e-posta ya da şirket"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {renderResults()}
      </section>

      <section className="card" aria-labelledby="visitor-requests-title">
        <div className="card__header">
          <h2 id="visitor-requests-title" className="card__title">Açtığım ziyaretçi talepleri</h2>
        </div>
        <TruncatedNotice body={created.data} hint="En eski talepler listede yok." />
        {created.error ? (
          <ErrorState message={created.error.message} onRetry={created.reload} />
        ) : !created.data ? (
          <div className="card__body"><LoadingState rows={2} /></div>
        ) : visitorRequests.length === 0 ? (
          <EmptyState title="Henüz talep açmadınız" />
        ) : (
          <ul className="request-list">
            {visitorRequests.map((request) => {
              const info = REQUEST_STATUS[request.status]
              return (
                <li key={request.id}>
                  <div>
                    <p className="request-list__title">{request.subjectName} · {dataRequestTypeLabel(request.type)}</p>
                    <p className="cell-muted">Gönderildi: {formatDateTime(request.createdAt)}</p>
                    {request.decisionNote && <p className="cell-muted">Yönetici notu: {request.decisionNote}</p>}
                  </div>
                  <div className="request-list__side">
                    <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {selected && (
        <DataRequestFormModal
          visitor={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null)
            toast.success('Talep yöneticiye gönderildi.')
            created.reload()
          }}
        />
      )}
    </>
  )
}
