// Resepsiyon › Bugünkü ziyaretler (issue #66) — docs/ui/ekran-icerik-listesi.md 3.3 (a)
// Tablo (ziyaretçi, şirket, ev sahibi, saat, durum), sekmeler (Tümü / Bekleyenler / İçeridekiler /
// Ayrılanlar), arama, hızlı Giriş/Çıkış. Hızlı eylem QR okutma penceresini açar; QR reddedilirse
// aynı ziyaret için Manuel işleme geçilir. "Bugün" İstanbul gününe göredir (backend hesaplar).

import { useState } from 'react'
import { LogIn, LogOut, Search } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import { VisitStatusBadge } from '../../components/StatusBadge'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { listTodayVisits } from '../../api/reception'
import { useApiResource } from '../../hooks/useApiResource'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { formatTime } from '../../utils/datetime'
import { displayName } from '../../utils/person'
import ScanPanel from './ScanPanel'
import ManualActionModal from './ManualActionModal'
import { scanTypeLabel } from './scanOutcomes'
import OccupancyCard from '../reports/OccupancyCard'
import './Reception.css'

const TABS = [
  { id: 'all', label: 'Tümü', status: undefined },
  { id: 'waiting', label: 'Bekleyenler', status: 'PLANNED' },
  { id: 'inside', label: 'İçeridekiler', status: 'CHECKED_IN' },
  { id: 'left', label: 'Ayrılanlar', status: 'CHECKED_OUT' },
]

const EMPTY_TEXT = {
  all: 'Bugün için planlanmış ziyaret yok.',
  waiting: 'Gelmesi beklenen ziyaretçi yok.',
  inside: 'Şu anda içeride ziyaretçi yok.',
  left: 'Bugün henüz ayrılan ziyaretçi yok.',
}

export default function TodayVisitsPage() {
  const toast = useToast()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  // Açık pencere: { type: 'scan', visit, action } | { type: 'manual', visit, action }
  const [dialog, setDialog] = useState(null)

  const debouncedSearch = useDebouncedValue(search.trim())
  const query = { search: debouncedSearch || undefined, status: TABS.find((item) => item.id === tab).status }
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => listTodayVisits(query, { signal }),
    JSON.stringify(query),
  )
  const visits = data?.data?.visits ?? []

  function closeDialog() {
    setDialog(null)
  }

  function renderContent() {
    if (error?.status === 403) return <ForbiddenState />
    if (error) return <ErrorState message={error.message} onRetry={reload} />
    if (!data) return <div className="card__body"><LoadingState rows={6} label="Bugünkü ziyaretler yükleniyor…" /></div>

    if (visits.length === 0) {
      return debouncedSearch ? (
        <EmptyState
          title="Eşleşen ziyaret bulunamadı"
          description="Ziyaretçi, şirket ya da ev sahibi adıyla arayabilirsiniz."
          action={<button type="button" className="btn btn-secondary" onClick={() => setSearch('')}>Aramayı temizle</button>}
        />
      ) : (
        <EmptyState title="Ziyaret yok" description={EMPTY_TEXT[tab]} />
      )
    }

    return (
      <div className="table-wrap">
        <table className={`data-table data-table--stack ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading}>
          <thead>
            <tr>
              <th scope="col">Ziyaretçi</th>
              <th scope="col">Şirket</th>
              <th scope="col">Ev sahibi</th>
              <th scope="col">Saat</th>
              <th scope="col">Durum</th>
              <th scope="col"><span className="visually-hidden">Eylemler</span></th>
            </tr>
          </thead>
          <tbody>
            {visits.map((visit) => (
              <tr key={visit.id}>
                <td>
                  <span className="cell-strong">{visit.visitor.fullName}</span>
                  {visit.source === 'WALK_IN' && <span className="cell-muted"> · davetsiz</span>}
                </td>
                <td data-label="Şirket">{visit.visitor.company ?? <span className="cell-muted">—</span>}</td>
                <td data-label="Ev sahibi">{displayName(visit.host)}</td>
                <td data-label="Saat" className="cell-nowrap">
                  {/* Davetsiz kayıtta başlangıç = bitiş = kayıt anı */}
                  {visit.scheduledEnd && visit.scheduledEnd !== visit.scheduledStart
                    ? `${formatTime(visit.scheduledStart)} – ${formatTime(visit.scheduledEnd)}`
                    : formatTime(visit.scheduledStart)}
                </td>
                <td data-label="Durum"><VisitStatusBadge status={visit.status} /></td>
                <td className="cell-actions">
                  {visit.status === 'PLANNED' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-small btn-with-icon"
                      aria-label={`${visit.visitor.fullName} için giriş`}
                      onClick={() => openAction(visit, 'CHECK_IN')}
                    >
                      <LogIn size={16} aria-hidden="true" />
                      Giriş
                    </button>
                  )}
                  {visit.status === 'CHECKED_IN' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small btn-with-icon"
                      aria-label={`${visit.visitor.fullName} için çıkış`}
                      onClick={() => openAction(visit, 'CHECK_OUT')}
                    >
                      <LogOut size={16} aria-hidden="true" />
                      Çıkış
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  // Davetsiz kayıtların QR kodu yoktur: giriş/çıkış doğrudan manuel işlem penceresinde yapılır.
  // Davetlide önce QR okutma penceresi açılır; okunamazsa oradan manuel işleme geçilir.
  function openAction(visit, action) {
    setDialog({ type: visit.source === 'WALK_IN' ? 'manual' : 'scan', visit, action })
  }

  return (
    <>
      <PageHeader title="Bugünkü ziyaretler" description="Bugün gelmesi beklenen, içeride olan ve ayrılan ziyaretçiler." />
      <OccupancyCard />

      <section className="card" aria-label="Bugünkü ziyaretler">
        <div className="tabs" role="tablist" aria-label="Ziyaret durumu">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="toolbar" role="search">
          <label className="toolbar__search">
            <span className="visually-hidden">Ziyaret ara</span>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Ziyaretçi, şirket veya ev sahibi ara"
              maxLength={100}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>

        {renderContent()}
      </section>

      {dialog?.type === 'scan' && (
        <Modal
          title={`${scanTypeLabel(dialog.action)}: ${dialog.visit.visitor.fullName}`}
          description="Ziyaretçinin QR kodunu okutun."
          onClose={closeDialog}
        >
          <ScanPanel
            initialType={dialog.action}
            onScanned={() => reload()}
            onManual={(action) => setDialog({ type: 'manual', visit: dialog.visit, action })}
          />
        </Modal>
      )}

      {dialog?.type === 'manual' && (
        <ManualActionModal
          visit={dialog.visit}
          initialAction={dialog.action}
          onClose={closeDialog}
          onDone={(visit, action) => {
            closeDialog()
            toast.success(`${visit.visitor.fullName}: ${scanTypeLabel(action).toLocaleLowerCase('tr-TR')} manuel olarak kaydedildi.`)
            reload()
          }}
        />
      )}
    </>
  )
}
