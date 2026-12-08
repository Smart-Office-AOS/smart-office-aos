// Admin › Audit log (issue #84) — docs/ui/ekran-icerik-listesi.md 3.2 (e)
// Tablo (zaman, kullanıcı, eylem, kaynak, IP) + kullanıcı / eylem / tarih aralığı filtreleri
// + sayfalama. Satırdaki "Ayrıntı" düğmesi gerekçe ve ek bilgileri pencerede gösterir.
// API: GET /api/audit-logs (yalnızca ADMIN).

import { useState } from 'react'
import PageHeader from '../../components/PageHeader'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import PersonCell from '../../components/PersonCell'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../../components/PageStates'
import { listAuditLogs } from '../../api/auditLogs'
import { listAllUsers } from '../../api/users'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime, istanbulInputToIso } from '../../utils/datetime'
import { displayName } from '../../utils/person'
import {
  AUDIT_ACTION_LABELS,
  METADATA_LABELS,
  actionLabel,
  entityTypeLabel,
  formatMetadataValue,
  summarize,
} from '../../utils/auditActions'

const ACTION_OPTIONS = Object.entries(AUDIT_ACTION_LABELS)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'tr'))

function ActorCell({ actor }) {
  if (!actor) return <span className="cell-muted">Sistem</span>
  return <PersonCell user={actor} />
}

function AuditDetailModal({ entry, onClose }) {
  // Bilinen alanlar METADATA_LABELS sırasıyla (gerekçe önce, önceki durum yeniden önce), bilinmeyenler sonda.
  const order = Object.keys(METADATA_LABELS)
  const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length)
  const metadata = Object.entries(entry.metadata ?? {}).sort(([a], [b]) => rank(a) - rank(b))
  return (
    <Modal
      title={actionLabel(entry.action)}
      description={formatDateTime(entry.createdAt)}
      onClose={onClose}
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Kapat</button>}
    >
      <dl className="detail-list">
        <div className="detail-list__row">
          <dt>Kullanıcı</dt>
          <dd>{entry.actor ? `${displayName(entry.actor)} (${entry.actor.email})` : 'Sistem'}</dd>
        </div>
        <div className="detail-list__row">
          <dt>Kaynak</dt>
          <dd>
            {entityTypeLabel(entry.entityType)}
            {entry.entityId && <span className="cell-muted detail-list__id">{entry.entityId}</span>}
          </dd>
        </div>
        <div className="detail-list__row">
          <dt>IP adresi</dt>
          <dd>{entry.ipAddress ?? '—'}</dd>
        </div>
        {metadata.map(([key, value]) => (
          <div key={key} className="detail-list__row">
            <dt>{METADATA_LABELS[key] ?? key}</dt>
            <dd>{formatMetadataValue(key, value)}</dd>
          </div>
        ))}
      </dl>
      {metadata.length === 0 && <p className="cell-muted">Bu kayıt için ek bilgi yok.</p>}
    </Modal>
  )
}

export default function AuditLogPage() {
  const [actorId, setActorId] = useState('')
  const [action, setAction] = useState('')
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [selected, setSelected] = useState(null)

  const from = istanbulInputToIso(fromInput)
  const to = istanbulInputToIso(toInput)
  const rangeError = from && to && from > to ? 'Başlangıç, bitişten sonra olamaz.' : null

  const query = {
    page,
    limit,
    actorId: actorId || undefined,
    action: action || undefined,
    from: from || undefined,
    to: to || undefined,
  }
  // Geçersiz aralıkta istek atılmaz; tablo son geçerli sonucu göstermeye devam eder.
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => (rangeError ? Promise.resolve(null) : listAuditLogs(query, { signal })),
    rangeError ? 'invalid-range' : JSON.stringify(query),
  )
  const users = useApiResource((signal) => listAllUsers({}, { signal }), 'audit-actors')

  const hasFilters = Boolean(actorId || action || fromInput || toInput)
  const entries = data?.data ?? []

  function updateFilter(setter) {
    return (event) => {
      setter(event.target.value)
      setPage(1)
    }
  }

  function clearFilters() {
    setActorId('')
    setAction('')
    setFromInput('')
    setToInput('')
    setPage(1)
  }

  function renderContent() {
    if (rangeError) {
      return <EmptyState title="Tarih aralığı geçersiz" description={rangeError} />
    }
    if (error?.status === 403) return <ForbiddenState />
    if (error) return <ErrorState message={error.message} onRetry={reload} />
    if (!data) return <div className="card__body"><LoadingState rows={6} label="Kayıtlar yükleniyor…" /></div>

    if (entries.length === 0) {
      if (page > 1) {
        return (
          <EmptyState
            title="Bu sayfada kayıt kalmadı"
            action={<button type="button" className="btn btn-secondary" onClick={() => setPage(1)}>İlk sayfaya dön</button>}
          />
        )
      }
      return hasFilters ? (
        <EmptyState
          title="Eşleşen kayıt bulunamadı"
          description="Filtreleri değiştirip tekrar deneyin."
          action={<button type="button" className="btn btn-secondary" onClick={clearFilters}>Filtreleri temizle</button>}
        />
      ) : (
        <EmptyState title="Henüz kayıt yok" description="Kritik işlemler yapıldıkça burada listelenecek." />
      )
    }

    return (
      <>
        <div className="table-wrap">
          <table className={`data-table ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading}>
            <thead>
              <tr>
                <th scope="col">Zaman</th>
                <th scope="col">Kullanıcı</th>
                <th scope="col">Eylem</th>
                <th scope="col">Kaynak</th>
                <th scope="col">IP</th>
                <th scope="col"><span className="visually-hidden">Ayrıntı</span></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const summary = summarize(entry)
                return (
                  <tr key={entry.id}>
                    <td className="cell-secondary cell-nowrap">{formatDateTime(entry.createdAt)}</td>
                    <td><ActorCell actor={entry.actor} /></td>
                    <td>
                      {actionLabel(entry.action)}
                      {summary && <div className="cell-muted">{summary}</div>}
                    </td>
                    <td>{entityTypeLabel(entry.entityType)}</td>
                    <td className="cell-secondary">{entry.ipAddress ?? <span className="cell-muted">—</span>}</td>
                    <td className="cell-actions">
                      <button type="button" className="btn btn-text" onClick={() => setSelected(entry)}>
                        Ayrıntı
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          pagination={data.pagination}
          onPageChange={setPage}
          onLimitChange={(value) => {
            setLimit(value)
            setPage(1)
          }}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Sistemde yapılan kritik işlemlerin kaydı: kim, ne zaman, hangi işlemi yaptı."
      />

      <section className="card" aria-label="Audit log kayıtları">
        <div className="toolbar" role="search">
          <label>
            <span className="visually-hidden">Kullanıcı</span>
            <select value={actorId} onChange={updateFilter(setActorId)}>
              <option value="">Tüm kullanıcılar</option>
              {(users.data ?? []).map((user) => (
                <option key={user.id} value={user.id}>{displayName(user)}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Eylem türü</span>
            <select value={action} onChange={updateFilter(setAction)}>
              <option value="">Tüm eylemler</option>
              {ACTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="toolbar__date">
            <span>Başlangıç</span>
            <input type="datetime-local" value={fromInput} onChange={updateFilter(setFromInput)} aria-invalid={Boolean(rangeError)} />
          </label>
          <label className="toolbar__date">
            <span>Bitiş</span>
            <input type="datetime-local" value={toInput} onChange={updateFilter(setToInput)} aria-invalid={Boolean(rangeError)} />
          </label>
          {hasFilters && (
            <button type="button" className="btn btn-text" onClick={clearFilters}>Filtreleri temizle</button>
          )}
        </div>

        {renderContent()}
      </section>

      {selected && <AuditDetailModal entry={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
