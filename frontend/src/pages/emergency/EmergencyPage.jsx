// Yönetim › Acil durum ve Resepsiyon › Acil durum (issue #145, EMG-01…06, K20)
// docs/ui/ekran-icerik-listesi.md 3.2 (f). Sorumluluk reddi bandı her zaman görünür.
// ADMIN olayı başlatır ve sonlandırır; ADMIN ve RECEPTION kişileri işaretler.
// Liste 10 saniyede bir tazelenir; telefonda büyük dokunma alanlarıyla kullanılır.
import { useMemo, useState } from 'react'
import { AlertTriangle, Download, Search, Siren } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import Pagination from '../../components/Pagination'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import {
  downloadEmergencyReport,
  endEmergency,
  getActiveEmergency,
  listEmergencies,
  markEmergencyPerson,
  startEmergency,
} from '../../api/emergencies'
import { useApiResource } from '../../hooks/useApiResource'
import { useAutoRefresh } from '../../hooks/useAutoRefresh'
import { formatDateTime, formatTime, istanbulDateKey } from '../../utils/datetime'
import { saveBlob } from '../../utils/download'
import { DISCLAIMER, EVACUATION_STATUS, STATUS_ORDER } from './emergencyLabels'
import './Emergency.css'

const REFRESH_MS = 10 * 1000

function DisclaimerBand() {
  return (
    <div className="emergency-disclaimer" role="note">
      <AlertTriangle size={20} aria-hidden="true" />
      <p>{DISCLAIMER}</p>
    </div>
  )
}

function personDetail(person) {
  if (person.personType === 'EMPLOYEE') return person.department ?? 'Departman yok'
  return [person.company, person.hostName && `Ev sahibi: ${person.hostName}`].filter(Boolean).join(' · ') || 'Ziyaretçi'
}

function PersonRow({ person, busy, onMark }) {
  const info = EVACUATION_STATUS[person.status]
  return (
    <li className={`emergency-person emergency-person--${person.status.toLowerCase()}`}>
      <div className="emergency-person__info">
        <p className="emergency-person__name">
          {person.name}
          <span className="emergency-person__type">{person.personType === 'EMPLOYEE' ? 'Çalışan' : 'Ziyaretçi'}</span>
        </p>
        <p className="emergency-person__detail">{personDetail(person)}</p>
        <p className="emergency-person__status">
          <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
          {person.markedBy && (
            <span className="cell-muted">
              {person.markedBy} · {formatTime(person.markedAt)}
            </span>
          )}
        </p>
      </div>
      <div className="emergency-person__actions" role="group" aria-label={`${person.name} için durum`}>
        {STATUS_ORDER.map((status) => (
          <button
            key={status}
            type="button"
            className={`emergency-mark emergency-mark--${status.toLowerCase()}`}
            aria-pressed={person.status === status}
            disabled={busy}
            onClick={() => person.status !== status && onMark(person, status)}
          >
            {EVACUATION_STATUS[status].short}
          </button>
        ))}
      </div>
    </li>
  )
}

function ActiveEvent({ event, isAdmin, onChanged, onEnd }) {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [busyId, setBusyId] = useState(null)

  const people = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('tr')
    return event.people.filter((person) => {
      if (statusFilter && person.status !== statusFilter) return false
      if (!term) return true
      return [person.name, person.department, person.company, person.hostName]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase('tr').includes(term))
    })
  }, [event.people, search, statusFilter])

  async function mark(person, status) {
    setBusyId(person.id)
    try {
      const updated = await markEmergencyPerson(event.id, person.id, status)
      onChanged(updated)
    } catch (error) {
      toast.error(error.message)
      if (error.code === 'EMERGENCY_NOT_ACTIVE') onChanged(null)
    } finally {
      setBusyId(null)
    }
  }

  const counts = event.counts
  const cards = [
    { value: '', label: 'Toplam', count: counts.total },
    ...STATUS_ORDER.map((status) => ({ value: status, label: EVACUATION_STATUS[status].label, count: counts[status], tone: EVACUATION_STATUS[status].tone })),
  ]

  return (
    <>
      <section className="emergency-active" aria-labelledby="emergency-active-title">
        <div className="emergency-active__head">
          <Siren size={28} aria-hidden="true" />
          <div>
            <h2 id="emergency-active-title" className="emergency-active__title">Acil durum sürüyor</h2>
            <p className="emergency-active__meta">
              Başlangıç {formatDateTime(event.startedAt)} · Başlatan {event.startedBy ?? '—'}
            </p>
            {event.note && <p className="emergency-active__note">Not: {event.note}</p>}
          </div>
          {isAdmin && (
            <button type="button" className="btn btn-danger emergency-active__end" onClick={onEnd}>
              Olayı sonlandır
            </button>
          )}
        </div>

        <div className="emergency-counts" role="group" aria-label="Duruma göre filtrele">
          {cards.map((card) => (
            <button
              key={card.value || 'all'}
              type="button"
              className={`emergency-count ${card.tone ? `emergency-count--${card.tone}` : ''}`}
              aria-pressed={statusFilter === card.value}
              onClick={() => setStatusFilter(card.value)}
            >
              <span className="emergency-count__value">{card.count}</span>
              <span className="emergency-count__label">{card.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card" aria-label="İçerideki kişiler">
        <div className="toolbar" role="search">
          <label className="toolbar__search">
            <span className="visually-hidden">Kişi ara</span>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Ad, departman, şirket ya da ev sahibi"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            <span className="visually-hidden">Durum</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Tüm durumlar</option>
              {STATUS_ORDER.map((status) => (
                <option key={status} value={status}>{EVACUATION_STATUS[status].label}</option>
              ))}
            </select>
          </label>
        </div>
        {event.people.length === 0 ? (
          <EmptyState title="Listede kimse yok" description="Olay başladığında içeride görünen çalışan ya da ziyaretçi yoktu." />
        ) : people.length === 0 ? (
          <EmptyState title="Eşleşen kişi yok" description="Arama ya da durum filtresini değiştirin." />
        ) : (
          <ul className="emergency-people" aria-live="polite">
            {people.map((person) => (
              <PersonRow key={person.id} person={person} busy={busyId === person.id} onMark={mark} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function History({ refreshKey }) {
  const toast = useToast()
  const [page, setPage] = useState(1)
  const history = useApiResource((signal) => listEmergencies({ page, limit: 10 }, { signal }), `${page}|${refreshKey}`)
  const [downloading, setDownloading] = useState(null)

  async function download(item) {
    setDownloading(item.id)
    try {
      const blob = await downloadEmergencyReport(item.id)
      saveBlob(blob, `acil-durum-${istanbulDateKey(item.startedAt)}.pdf`)
    } catch (error) {
      toast.error(error.message)
    } finally {
      setDownloading(null)
    }
  }

  let content
  if (history.error) content = <ErrorState message={history.error.message} onRetry={history.reload} />
  else if (!history.data) content = <div className="card__body"><LoadingState rows={3} label="Geçmiş yükleniyor…" /></div>
  else if (history.data.data.length === 0) content = <EmptyState title="Henüz olay yok" description="Başlatılan acil durumlar burada listelenir." />
  else {
    content = (
      <>
        <div className="table-wrap">
          {/* Telefonda kart görünümü (#176): altı sütun yatay kaydırma gerektiriyordu. */}
          <table className="data-table data-table--stack">
            <thead>
              <tr>
                <th scope="col">Başlangıç</th>
                <th scope="col">Bitiş</th>
                <th scope="col">Başlatan</th>
                <th scope="col">Kişi</th>
                <th scope="col">Doğrulanmayan</th>
                <th scope="col"><span className="visually-hidden">Rapor</span></th>
              </tr>
            </thead>
            <tbody>
              {history.data.data.map((item) => (
                <tr key={item.id}>
                  <td className="cell-nowrap">{formatDateTime(item.startedAt)}</td>
                  <td data-label="Bitiş" className="cell-nowrap">
                    {item.endedAt ? formatDateTime(item.endedAt) : <StatusBadge tone="danger">Sürüyor</StatusBadge>}
                  </td>
                  <td data-label="Başlatan">{item.startedBy ?? '—'}</td>
                  <td data-label="Kişi">{item.counts.total}</td>
                  <td data-label="Doğrulanmayan">
                    {item.counts.UNVERIFIED > 0 ? <StatusBadge tone="warning">{item.counts.UNVERIFIED}</StatusBadge> : 0}
                  </td>
                  <td className="cell-actions">
                    <button
                      type="button"
                      className="btn btn-small btn-secondary btn-with-icon"
                      onClick={() => download(item)}
                      disabled={downloading === item.id}
                    >
                      <Download size={16} aria-hidden="true" /> {downloading === item.id ? 'İndiriliyor…' : 'PDF'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination pagination={history.data.pagination} onPageChange={setPage} />
      </>
    )
  }

  return (
    <section className="card" aria-labelledby="emergency-history-title">
      <div className="card__header">
        <h2 id="emergency-history-title" className="card__title">Geçmiş olaylar</h2>
      </div>
      {content}
    </section>
  )
}

export default function EmergencyPage() {
  const toast = useToast()
  const { roles } = useAuth()
  const isAdmin = roles.includes('ADMIN')
  // { event } biçiminde: ilk yüklemeden sonra data hiç null olmaz (aktif olay yoksa event null).
  const active = useApiResource(async (signal) => ({ event: await getActiveEmergency({ signal }) }), 'active')
  // İşaretleme yanıtı listeyi hemen günceller; sunucudan yeni yanıt gelince o geçerli olur.
  const [local, setLocal] = useState(null) // { event, base }
  const [dialog, setDialog] = useState(null) // 'start' | 'end'
  const [note, setNote] = useState('')
  const [historyKey, setHistoryKey] = useState(0)

  useAutoRefresh(active.reload, REFRESH_MS)

  const event = local && local.base === active.data ? local.event : active.data?.event ?? null
  const setOverride = (value) => setLocal(value ? { event: value, base: active.data } : null)

  function closeDialog() {
    setDialog(null)
    setNote('')
  }

  async function confirmStart() {
    const started = await startEmergency({ note: note.trim() || undefined })
    closeDialog()
    setOverride(started)
    active.reload()
    toast.success(`Acil durum başlatıldı; listede ${started.counts.total} kişi var.`)
  }

  async function confirmEnd() {
    await endEmergency(event.id, { note: note.trim() || undefined })
    closeDialog()
    setOverride(null)
    active.reload()
    setHistoryKey((key) => key + 1)
    toast.success('Acil durum sonlandırıldı. Olay raporu geçmiş listesinden indirilebilir.')
  }

  function changed(updated) {
    if (updated === null) {
      setOverride(null)
      active.reload()
      return
    }
    setOverride(updated)
  }

  let body
  if (active.error && !active.data) body = <ErrorState message={active.error.message} onRetry={active.reload} />
  else if (!active.data) body = <LoadingState rows={4} label="Acil durum bilgisi yükleniyor…" />
  else if (event && event.status === 'ACTIVE') {
    body = <ActiveEvent event={event} isAdmin={isAdmin} onChanged={changed} onEnd={() => setDialog('end')} />
  } else if (isAdmin) {
    body = (
      <section className="emergency-idle card">
        <div className="card__body">
          <p className="emergency-idle__text">
            Şu an aktif acil durum yok. Başlattığınızda o anda içeride görünen çalışan ve ziyaretçilerin listesi
            oluşturulur; yöneticiler, resepsiyon ve departman yöneticileri bildirim alır.
          </p>
          <button type="button" className="btn btn-danger emergency-start btn-with-icon" onClick={() => setDialog('start')}>
            <Siren size={22} aria-hidden="true" /> Acil durum başlat
          </button>
        </div>
      </section>
    )
  } else {
    body = (
      <section className="card">
        <EmptyState title="Aktif acil durum yok" description="Yönetici bir acil durum başlattığında kişi listesi burada görünür." />
      </section>
    )
  }

  const unverified = event?.counts?.UNVERIFIED ?? 0

  return (
    <div className="emergency-page">
      <PageHeader
        title="Acil durum"
        description={isAdmin ? 'Tahliyeyi başlatın, içerideki kişileri işaretleyin, olayı kapatın.' : 'Aktif olaydaki kişileri işaretleyin.'}
      />
      <DisclaimerBand />
      {body}
      {isAdmin && <History refreshKey={historyKey} />}

      {dialog === 'start' && (
        <ConfirmDialog title="Acil durum başlatılsın mı?" confirmLabel="Acil durumu başlat" onConfirm={confirmStart} onClose={closeDialog}>
          <p>
            İçeride görünen herkes listelenir ve ilgili kişilere bildirim gider. Aynı anda yalnızca bir olay açık olabilir.
          </p>
          <FormField id="emergency-note" label="Not" hint="İsteğe bağlı, ör. olayın türü ya da toplanma alanı. En fazla 500 karakter.">
            <textarea id="emergency-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </ConfirmDialog>
      )}
      {dialog === 'end' && event && (
        <ConfirmDialog title="Olay sonlandırılsın mı?" confirmLabel="Olayı sonlandır" onConfirm={confirmEnd} onClose={closeDialog}>
          {unverified > 0 ? (
            <p className="emergency-warning">
              Henüz doğrulanmamış {unverified} kişi var. Sonlandırdıktan sonra işaretleme yapılamaz.
            </p>
          ) : (
            <p>Tüm kişiler işaretlendi. Sonlandırdıktan sonra işaretleme yapılamaz.</p>
          )}
          <FormField id="emergency-end-note" label="Kapanış notu" hint="İsteğe bağlı, en fazla 500 karakter.">
            <textarea id="emergency-end-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </ConfirmDialog>
      )}
    </div>
  )
}
