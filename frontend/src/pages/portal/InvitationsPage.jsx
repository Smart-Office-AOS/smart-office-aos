// Portal › Davetlerim (issue #65) — docs/ui/ekran-icerik-listesi.md 3.5 (b, c)
// Yaklaşan / Geçmiş sekmeleri, liste (ziyaretçi, zaman, durum rozeti) + arama + durum süzgeci
// + sayfalama, "Yeni davet" formu. Telefonda (≤899px) tablo yerine kart listesi gösterilir.
// Sekmeler İstanbul'da bugünün 00:00'ına göre ayrılır; bugünkü ziyaretler "Yaklaşan"da kalır.
// Satır eylemleri yalnızca PLANNED durumda: "Yeniden gönder" ve "İptal et" (onaylı).
// Giriş/Çıkış butonu bilerek yok: bunları yalnızca resepsiyon yapar (SRS VIS-04).
//
// Not: GET /visits kapsamı backend'de rol bazlıdır. EMPLOYEE yalnızca kendi davetlerini görür;
// ADMIN/RECEPTION/DEPT_MANAGER daha geniş listeyi görür, bu yüzden "Ev sahibi" sütunu da var.

import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Pagination from '../../components/Pagination'
import ConfirmDialog from '../../components/ConfirmDialog'
import { VisitStatusBadge } from '../../components/StatusBadge'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import { cancelVisit, listVisits, resendInvitation } from '../../api/visits'
import { useApiResource } from '../../hooks/useApiResource'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { COMPACT_QUERY, useMediaQuery } from '../../hooks/useMediaQuery'
import { formatRange, startOfTodayIso } from '../../utils/datetime'
import { displayName } from '../../utils/person'
import { VISIT_STATUS } from '../../utils/visitStatus'
import InvitationFormModal from './InvitationFormModal'

const TABS = [
  { id: 'upcoming', label: 'Yaklaşan' },
  { id: 'past', label: 'Geçmiş' },
]

// Sekmeye göre tarih aralığı (backend scheduledStart üzerinden süzer; from/to dahil).
function rangeFor(tab, todayIso) {
  if (tab === 'upcoming') return { from: todayIso }
  return { to: new Date(new Date(todayIso).getTime() - 1).toISOString() }
}

// Satır/kart eylemleri: yalnızca PLANNED durumda.
function VisitActions({ visit, onResend, onCancel }) {
  if (visit.status !== 'PLANNED') return null
  return (
    <>
      <button
        type="button"
        className="btn btn-text"
        onClick={onResend}
        disabled={visit.invitation?.status === 'CANCELLED'}
      >
        Yeniden gönder
      </button>
      <button type="button" className="btn btn-text btn-text--danger" onClick={onCancel}>
        İptal et
      </button>
    </>
  )
}

const STATUS_FILTERS = [
  { value: '', label: 'Tüm durumlar' },
  ...Object.entries(VISIT_STATUS).map(([value, { label }]) => ({ value, label })),
]

export default function InvitationsPage() {
  const { user: currentUser } = useAuth()
  const toast = useToast()

  const isCompact = useMediaQuery(COMPACT_QUERY)

  const [tab, setTab] = useState('upcoming')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  // Açık pencere: { type: 'create' | 'cancel' | 'resend', visit }
  const [dialog, setDialog] = useState(null)

  const debouncedSearch = useDebouncedValue(search.trim())
  const query = {
    page,
    limit,
    search: debouncedSearch || undefined,
    status: status || undefined,
    ...rangeFor(tab, startOfTodayIso()),
  }
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => listVisits(query, { signal }),
    JSON.stringify(query),
  )

  const hasFilters = Boolean(debouncedSearch || status)
  const visits = data?.data ?? []
  const closeDialog = () => setDialog(null)

  function clearFilters() {
    setSearch('')
    setStatus('')
    setPage(1)
  }

  function handleDone(message) {
    toast.success(message)
    closeDialog()
    reload()
  }

  async function confirmCancel() {
    await cancelVisit(dialog.visit.id)
    handleDone(`${dialog.visit.visitor.fullName} ziyareti iptal edildi.`)
  }

  async function confirmResend() {
    await resendInvitation(dialog.visit.id)
    handleDone(`Davet ${dialog.visit.visitor.email} adresine yeniden gönderiliyor.`)
  }

  function changeTab(next) {
    setTab(next)
    setPage(1)
  }

  function hostLabel(visit) {
    return visit.host?.id === currentUser?.id ? 'Siz' : displayName(visit.host)
  }

  function actionsFor(visit) {
    return (
      <VisitActions
        visit={visit}
        onResend={() => setDialog({ type: 'resend', visit })}
        onCancel={() => setDialog({ type: 'cancel', visit })}
      />
    )
  }

  function openCreate() {
    setDialog({ type: 'create' })
  }

  function renderContent() {
    if (error?.status === 403) return <ForbiddenState />
    if (error) return <ErrorState message={error.message} onRetry={reload} />
    if (!data) return <div className="card__body"><LoadingState rows={6} label="Davetler yükleniyor…" /></div>

    if (visits.length === 0) {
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
          title="Eşleşen davet bulunamadı"
          description="Arama ya da durum süzgecini değiştirip tekrar deneyin."
          action={<button type="button" className="btn btn-secondary" onClick={clearFilters}>Filtreleri temizle</button>}
        />
      ) : tab === 'upcoming' ? (
        <EmptyState
          title="Yaklaşan davetiniz yok"
          description="Bir ziyaretçi davet ettiğinizde burada görünür."
          action={<button type="button" className="btn btn-primary" onClick={openCreate}>Yeni davet</button>}
        />
      ) : (
        <EmptyState title="Geçmiş ziyaret yok" description="Tarihi geçen davetleriniz burada listelenir." />
      )
    }

    return (
      <>
        {isCompact ? (
          <ul className={`visit-cards ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading} aria-label="Davetler">
            {visits.map((visit) => (
              <li key={visit.id} className="visit-card">
                <div className="visit-card__top">
                  <div className="visit-card__who">
                    <p className="visit-card__name">{visit.visitor.fullName}</p>
                    {visit.visitor.company && <p className="visit-card__meta">{visit.visitor.company}</p>}
                  </div>
                  <VisitStatusBadge status={visit.status} />
                </div>
                <p className="visit-card__time">{formatRange(visit.scheduledStart, visit.scheduledEnd)}</p>
                <p className="visit-card__meta">
                  {visit.purpose}
                  {visit.host?.id !== currentUser?.id && ` · Ev sahibi: ${hostLabel(visit)}`}
                </p>
                {visit.status === 'PLANNED' && <div className="visit-card__actions">{actionsFor(visit)}</div>}
              </li>
            ))}
          </ul>
        ) : (
          <div className="table-wrap">
            <table className={`data-table ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading}>
              <thead>
                <tr>
                  <th scope="col">Ziyaretçi</th>
                  <th scope="col">Zaman</th>
                  <th scope="col">Amaç</th>
                  <th scope="col">Ev sahibi</th>
                  <th scope="col">Durum</th>
                  <th scope="col"><span className="visually-hidden">Eylemler</span></th>
                </tr>
              </thead>
              <tbody>
                {visits.map((visit) => (
                  <tr key={visit.id}>
                    <td>
                      <span className="cell-strong">{visit.visitor.fullName}</span>
                      <br />
                      <span className="cell-secondary">
                        {/* Davetsiz ziyaretçinin e-postası olmayabilir; boş ayraç kalmasın. */}
                        {[visit.visitor.company, visit.visitor.email].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td>{formatRange(visit.scheduledStart, visit.scheduledEnd)}</td>
                    <td className="cell-secondary">{visit.purpose}</td>
                    <td className={visit.host?.id === currentUser?.id ? 'cell-muted' : undefined}>{hostLabel(visit)}</td>
                    <td><VisitStatusBadge status={visit.status} /></td>
                    <td className="cell-actions">{actionsFor(visit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
        title="Davetlerim"
        description="Ziyaretçilerinizi davet edin, davetlerinizin durumunu takip edin."
        actions={
          <button type="button" className="btn btn-primary btn-with-icon" onClick={openCreate}>
            <Plus size={18} aria-hidden="true" />
            Yeni davet
          </button>
        }
      />

      <section className="card" aria-label="Davet listesi">
        <div className="tabs" role="tablist" aria-label="Davet dönemi">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={tab === item.id}
              onClick={() => changeTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="toolbar" role="search">
          <label className="toolbar__search">
            <span className="visually-hidden">Davet ara</span>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Ziyaretçi adı, e-posta veya amaç ara"
              maxLength={100}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </label>
          <label>
            <span className="visually-hidden">Durum</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
            >
              {STATUS_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>

        {renderContent()}
      </section>

      {dialog?.type === 'create' && (
        <InvitationFormModal
          hostId={currentUser?.id}
          onClose={closeDialog}
          onSaved={(visit) => handleDone(`${visit.visitor.fullName} için davet oluşturuldu.`)}
        />
      )}

      {dialog?.type === 'cancel' && (
        <ConfirmDialog
          title="Ziyareti iptal et"
          confirmLabel="İptal et"
          cancelLabel="Vazgeç"
          onConfirm={confirmCancel}
          onClose={closeDialog}
        >
          <p>
            <strong>{dialog.visit.visitor.fullName}</strong> ziyareti
            ({formatRange(dialog.visit.scheduledStart, dialog.visit.scheduledEnd)}) iptal edilecek.
          </p>
          <p>Ziyaretçinin QR kodları geçersiz olur. Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}

      {dialog?.type === 'resend' && (
        <ConfirmDialog
          title="Daveti yeniden gönder"
          confirmLabel="Yeniden gönder"
          tone="primary"
          onConfirm={confirmResend}
          onClose={closeDialog}
        >
          <p>
            Davet <strong>{dialog.visit.visitor.email}</strong> adresine yeniden gönderilecek.
          </p>
          <p>Önceki e-postadaki QR kodları geçersiz olur; ziyaretçi yeni e-postadaki kodu kullanmalıdır.</p>
        </ConfirmDialog>
      )}
    </>
  )
}
