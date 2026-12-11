// Admin › Audit log (issue #84) — docs/ui/ekran-icerik-listesi.md 3.2 (e)
// Tablo (zaman, kullanıcı, eylem, kaynak, IP) + kullanıcı / eylem / kaynak / tarih aralığı filtreleri
// + sayfalama. Filtreler ve sayfa adres satırında tutulur (issue #135): bağlantı paylaşılabilir,
// geri tuşu önceki filtreye döner. Satırdaki "Ayrıntı" düğmesi gerekçe ve ek bilgileri pencerede gösterir.
// API: GET /api/audit-logs (yalnızca ADMIN).

import { useState } from 'react'
import { useSearchParams } from 'react-router'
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
  ENTITY_TYPE_LABELS,
  METADATA_LABELS,
  actionLabel,
  entityTypeLabel,
  formatMetadataValue,
  metadataLabel,
  summarize,
} from '../../utils/auditActions'

const ACTION_OPTIONS = Object.entries(AUDIT_ACTION_LABELS)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'tr'))
const ENTITY_OPTIONS = Object.entries(ENTITY_TYPE_LABELS)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'tr'))

const FILTER_KEYS = ['actorId', 'action', 'entityType', 'from', 'to']
const LIMITS = [10, 20, 50]

// Adres satırındaki sayı; geçersizse varsayılan
function positiveInt(value, fallback) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : fallback
}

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
            <dt>{metadataLabel(entry.action, key)}</dt>
            <dd>{formatMetadataValue(key, value, entry.action)}</dd>
          </div>
        ))}
      </dl>
      {metadata.length === 0 && <p className="cell-muted">Bu kayıt için ek bilgi yok.</p>}
    </Modal>
  )
}

export default function AuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [selected, setSelected] = useState(null)
  const actorId = searchParams.get('actorId') ?? ''
  const action = AUDIT_ACTION_LABELS[searchParams.get('action')] ? searchParams.get('action') : ''
  const entityType = ENTITY_TYPE_LABELS[searchParams.get('entityType')] ? searchParams.get('entityType') : ''
  const fromInput = searchParams.get('from') ?? ''
  const toInput = searchParams.get('to') ?? ''
  const page = positiveInt(searchParams.get('page'), 1)
  const limit = LIMITS.includes(Number(searchParams.get('limit'))) ? Number(searchParams.get('limit')) : 20

  // Boş değerler adresten silinir; filtre değişince sayfa 1'e döner (page silinir).
  function updateParams(changes) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      for (const [key, value] of Object.entries(changes)) {
        if (value === '' || value === null || value === undefined) next.delete(key)
        else next.set(key, String(value))
      }
      return next
    })
  }
  const setPage = (value) => updateParams({ page: value === 1 ? null : value })

  const from = istanbulInputToIso(fromInput)
  const to = istanbulInputToIso(toInput)
  const rangeError = from && to && from > to ? 'Başlangıç, bitişten sonra olamaz.' : null

  const query = {
    page,
    limit,
    actorId: actorId || undefined,
    action: action || undefined,
    entityType: entityType || undefined,
    from: from || undefined,
    to: to || undefined,
  }
  // Geçersiz aralıkta istek atılmaz; tablo son geçerli sonucu göstermeye devam eder.
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => (rangeError ? Promise.resolve(null) : listAuditLogs(query, { signal })),
    rangeError ? 'invalid-range' : JSON.stringify(query),
  )
  const users = useApiResource((signal) => listAllUsers({}, { signal }), 'audit-actors')

  const hasFilters = Boolean(actorId || action || entityType || fromInput || toInput)
  const entries = data?.data ?? []

  function updateFilter(key) {
    return (event) => updateParams({ [key]: event.target.value, page: null })
  }

  function clearFilters() {
    updateParams(Object.fromEntries([...FILTER_KEYS, 'page'].map((key) => [key, null])))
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
          onLimitChange={(value) => updateParams({ limit: value === 20 ? null : value, page: null })}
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
            <select value={actorId} onChange={updateFilter('actorId')}>
              <option value="">Tüm kullanıcılar</option>
              {(users.data ?? []).map((user) => (
                <option key={user.id} value={user.id}>{displayName(user)}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Eylem türü</span>
            <select value={action} onChange={updateFilter('action')}>
              <option value="">Tüm eylemler</option>
              {ACTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Kaynak türü</span>
            <select value={entityType} onChange={updateFilter('entityType')}>
              <option value="">Tüm kaynaklar</option>
              {ENTITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="toolbar__date">
            <span>Başlangıç</span>
            <input type="datetime-local" value={fromInput} onChange={updateFilter('from')} aria-invalid={Boolean(rangeError)} />
          </label>
          <label className="toolbar__date">
            <span>Bitiş</span>
            <input type="datetime-local" value={toInput} onChange={updateFilter('to')} aria-invalid={Boolean(rangeError)} />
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
