// Kişisel › Rezervasyon (issue #125, RES-02, RES-04, RES-05) — docs/ui/ekran-icerik-listesi.md 3.5 (f)
// Takvim: gün seçimi, oda/masa sekmesi, kapasite ve ekipman filtresi; her kaynak için gün çizelgesi
// (dolu saatler kapalı) ve "Rezerve et". Çakışmada (409) anlaşılır mesaj ve takvim yenilenir.
// Rezervasyonlarım: yaklaşan / geçmiş, kullanım onayı, .ics indir, iptal.
import { useMemo, useState } from 'react'
import { CalendarPlus, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import {
  cancelReservation,
  checkInReservation,
  createReservation,
  downloadReservationIcs,
  getReservationCalendar,
  listMyReservations,
} from '../../api/reservations'
import { useApiResource } from '../../hooks/useApiResource'
import { formatRange, formatTime, istanbulInputToIso, toIstanbulInput } from '../../utils/datetime'
import { formatDateOnly, istanbulToday } from '../../utils/requests'
import {
  RESERVATION_RULES,
  RESERVATION_STATUS,
  RESOURCE_STATUS,
  canCheckIn,
  resourceTypeLabel,
} from '../../utils/officeLabels'
import './Portal.css'
import './Reservations.css'

// Çizelgede gösterilen gün aralığı (İstanbul saati)
const DAY_START_MIN = 7 * 60
const DAY_END_MIN = 21 * 60
const HOUR_MARKS = [8, 10, 12, 14, 16, 18, 20]

const TYPE_TABS = [
  { value: 'ROOM', label: 'Toplantı odaları' },
  { value: 'DESK', label: 'Masalar' },
]

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

// ISO anı -> seçili günün dakikası (gün dışındaysa 0 ya da 1440'a kırpılır)
function minuteOfDay(iso, date) {
  const local = toIstanbulInput(new Date(iso))
  if (local.slice(0, 10) < date) return 0
  if (local.slice(0, 10) > date) return 24 * 60
  return Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16))
}

const percent = (minute) =>
  ((Math.min(Math.max(minute, DAY_START_MIN), DAY_END_MIN) - DAY_START_MIN) / (DAY_END_MIN - DAY_START_MIN)) * 100

// Sunucuyla aynı 5 dk tolerans: "şimdi" başlayan rezervasyon formda birkaç dakika geriden gelebilir
const isPast = (iso) => new Date(iso).getTime() < Date.now() - 5 * 60000

function slotLabel(slot) {
  return `${formatTime(slot.startAt)}–${formatTime(slot.endAt)}`
}

function DayTimeline({ slots, date }) {
  return (
    <div className="timeline" aria-hidden="true">
      {HOUR_MARKS.map((hour) => (
        <span key={hour} className="timeline__mark" style={{ left: `${percent(hour * 60)}%` }}>
          {String(hour).padStart(2, '0')}
        </span>
      ))}
      {slots.map((slot) => {
        const left = percent(minuteOfDay(slot.startAt, date))
        const right = percent(minuteOfDay(slot.endAt, date))
        if (right <= left) return null
        return (
          <span
            key={slot.id}
            className={`timeline__slot ${slot.isMine ? 'timeline__slot--mine' : ''}`}
            style={{ left: `${left}%`, width: `${right - left}%` }}
          />
        )
      })}
    </div>
  )
}

function ReservationFormModal({ resources, initial, onClose, onSaved, onConflict }) {
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))
  const resource = resources.find((item) => item.id === form.resourceId)
  const sameDaySlots = form.date === initial.date ? resource?.slots ?? [] : []

  async function submit(event) {
    event.preventDefault()
    const next = {}
    const startAt = istanbulInputToIso(`${form.date}T${form.start}`)
    const endAt = istanbulInputToIso(`${form.date}T${form.end}`)
    if (!form.resourceId) next.resourceId = 'Oda ya da masa seçin.'
    if (!startAt) next.start = 'Başlangıç saatini girin.'
    if (!endAt) next.end = 'Bitiş saatini girin.'
    if (startAt && endAt) {
      const minutes = (new Date(endAt) - new Date(startAt)) / 60000
      if (minutes <= 0) next.end = 'Bitiş başlangıçtan sonra olmalı.'
      else if (minutes < RESERVATION_RULES.minMinutes) next.end = `En az ${RESERVATION_RULES.minMinutes} dakika olmalı.`
      else if (minutes > RESERVATION_RULES.maxMinutes) next.end = `En fazla ${RESERVATION_RULES.maxMinutes / 60} saat olabilir.`
      if (isPast(startAt)) next.start = 'Geçmiş bir saat seçilemez.'
    }
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await createReservation({ resourceId: form.resourceId, startAt, endAt, title: form.title.trim() || undefined })
      onSaved(resource)
    } catch (error) {
      setFormError(error.message)
      setBusy(false)
      if (error.code === 'RESERVATION_CONFLICT') onConflict()
    }
  }

  return (
    <Modal
      title="Yeni rezervasyon"
      description={`Başlangıçtan ${RESERVATION_RULES.noShowMinutes} dakika içinde kullanım onayı vermezseniz rezervasyon otomatik iptal edilir.`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="reservation-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Kaydediliyor…' : 'Rezerve et'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="reservation-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <FormField id="reservation-resource" label="Oda / masa" required error={errors.resourceId}>
            <select id="reservation-resource" value={form.resourceId} onChange={set('resourceId')}>
              {resources
                .filter((item) => item.status === 'AVAILABLE')
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.capacity} kişi
                  </option>
                ))}
            </select>
          </FormField>
          {sameDaySlots.length > 0 && (
            <p className="form-hint">Bu gün dolu: {sameDaySlots.map(slotLabel).join(', ')}</p>
          )}
        </div>
        <div className="form-field--full">
          <FormField id="reservation-date" label="Tarih" required>
            <input id="reservation-date" type="date" value={form.date} min={istanbulToday()} onChange={set('date')} />
          </FormField>
        </div>
        <FormField id="reservation-start" label="Başlangıç" required error={errors.start}>
          <input id="reservation-start" type="time" step={900} value={form.start} onChange={set('start')} />
        </FormField>
        <FormField id="reservation-end" label="Bitiş" required error={errors.end}>
          <input id="reservation-end" type="time" step={900} value={form.end} onChange={set('end')} />
        </FormField>
        <div className="form-field--full">
          <FormField id="reservation-title" label="Konu" hint="İsteğe bağlı; yalnızca siz ve yöneticiler görür.">
            <input id="reservation-title" maxLength={150} value={form.title} onChange={set('title')} />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}

// Seçili güne göre makul ilk saat: bugünse bir sonraki çeyrek saat, değilse 09:00
function defaultTimes(date) {
  if (date !== istanbulToday()) return { start: '09:00', end: '10:00' }
  const now = toIstanbulInput(new Date())
  const minutes = Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16))
  const start = Math.min(Math.ceil((minutes + 1) / 15) * 15, 23 * 60)
  const end = Math.min(start + 60, 23 * 60 + 45)
  const toText = (value) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
  return { start: toText(start), end: toText(end) }
}

function CalendarTab({ onReserved }) {
  const [date, setDate] = useState(istanbulToday())
  const [type, setType] = useState('ROOM')
  const [minCapacity, setMinCapacity] = useState('')
  const [equipment, setEquipment] = useState('')
  const [form, setForm] = useState(null)
  const today = istanbulToday()
  const calendar = useApiResource((signal) => getReservationCalendar({ date, type }, { signal }), `${date}:${type}`)

  const resources = useMemo(() => calendar.data?.data?.resources ?? [], [calendar.data])
  const equipmentOptions = useMemo(
    () => [...new Set(resources.flatMap((item) => item.equipment))].sort((a, b) => a.localeCompare(b, 'tr')),
    [resources],
  )
  const visible = resources.filter(
    (item) =>
      (!minCapacity || item.capacity >= Number(minCapacity)) && (!equipment || item.equipment.includes(equipment)),
  )

  function open(resource) {
    setForm({ resourceId: resource.id, date, title: '', ...defaultTimes(date) })
  }

  function renderResources() {
    if (calendar.error) return <ErrorState message={calendar.error.message} onRetry={calendar.reload} />
    if (!calendar.data) return <div className="card__body"><LoadingState rows={3} label="Takvim yükleniyor…" /></div>
    if (resources.length === 0) {
      return <EmptyState title="Tanımlı oda ya da masa yok" description="Yöneticiniz oda ve masaları tanımladığında burada görünür." />
    }
    if (visible.length === 0) {
      return <EmptyState title="Filtreye uyan kayıt yok" description="Kapasite ya da ekipman filtresini değiştirin." />
    }
    return (
      <ul className={`resource-list ${calendar.isLoading ? 'is-refreshing' : ''}`}>
        {visible.map((resource) => {
          const status = RESOURCE_STATUS[resource.status]
          const available = resource.status === 'AVAILABLE'
          return (
            <li key={resource.id} className="resource-list__item">
              <div className="resource-list__head">
                <div>
                  <p className="request-list__title">{resource.name}</p>
                  <p className="cell-muted">
                    {resource.capacity} kişi{resource.location ? ` · ${resource.location}` : ''}
                    {resource.equipment.length > 0 && ` · ${resource.equipment.join(', ')}`}
                  </p>
                </div>
                {available ? (
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    onClick={() => open(resource)}
                    disabled={date < today}
                    aria-label={`${resource.name} rezerve et`}
                  >
                    Rezerve et
                  </button>
                ) : (
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                )}
              </div>
              <DayTimeline slots={resource.slots} date={date} />
              <p className="cell-muted resource-list__slots">
                {resource.slots.length === 0
                  ? 'Bu gün boş.'
                  : `Dolu: ${resource.slots.map((slot) => `${slotLabel(slot)}${slot.isMine ? ' (siz)' : ''}`).join(', ')}`}
              </p>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Kaynak türü">
        {TYPE_TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={type === item.value}
            onClick={() => {
              setType(item.value)
              setEquipment('')
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="toolbar calendar-toolbar">
        <div className="calendar-toolbar__day">
          <button type="button" className="icon-button" aria-label="Önceki gün" onClick={() => setDate(addDays(date, -1))} disabled={date <= today}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <label>
            <span className="visually-hidden">Gün</span>
            <input type="date" value={date} min={today} onChange={(event) => event.target.value && setDate(event.target.value)} />
          </label>
          <button type="button" className="icon-button" aria-label="Sonraki gün" onClick={() => setDate(addDays(date, 1))}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
        <label>
          <span className="visually-hidden">En az kapasite</span>
          <select value={minCapacity} onChange={(event) => setMinCapacity(event.target.value)}>
            <option value="">Her kapasite</option>
            {[2, 4, 6, 8, 12].map((value) => <option key={value} value={value}>En az {value} kişi</option>)}
          </select>
        </label>
        {equipmentOptions.length > 0 && (
          <label>
            <span className="visually-hidden">Ekipman</span>
            <select value={equipment} onChange={(event) => setEquipment(event.target.value)}>
              <option value="">Tüm ekipmanlar</option>
              {equipmentOptions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="calendar-caption cell-muted">{formatDateOnly(date)} · dolu saatler koyu, sizinkiler mavi</p>
      {renderResources()}

      {form && (
        <ReservationFormModal
          resources={resources}
          initial={form}
          onClose={() => setForm(null)}
          onConflict={calendar.reload}
          onSaved={(resource) => {
            setForm(null)
            calendar.reload()
            onReserved(resource)
          }}
        />
      )}
    </>
  )
}

function MyReservationsTab() {
  const toast = useToast()
  const [scope, setScope] = useState('upcoming')
  const [cancelling, setCancelling] = useState(null)
  const list = useApiResource((signal) => listMyReservations(scope, { signal }), `mine:${scope}`)

  async function checkIn(reservation) {
    try {
      await checkInReservation(reservation.id)
      toast.success('Kullanım onayı verildi.')
      list.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  async function download(reservation) {
    try {
      const blob = await downloadReservationIcs(reservation.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `rezervasyon-${reservation.id.slice(0, 8)}.ics`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error.message)
    }
  }

  async function confirmCancel() {
    await cancelReservation(cancelling.id)
    setCancelling(null)
    toast.success('Rezervasyon iptal edildi.')
    list.reload()
  }

  function renderList() {
    if (list.error) return <ErrorState message={list.error.message} onRetry={list.reload} />
    if (!list.data) return <div className="card__body"><LoadingState rows={3} label="Rezervasyonlar yükleniyor…" /></div>
    const items = list.data.data
    if (items.length === 0) {
      return scope === 'upcoming' ? (
        <EmptyState title="Yaklaşan rezervasyonunuz yok" description="Takvim sekmesinden oda ya da masa ayırabilirsiniz." />
      ) : (
        <EmptyState title="Geçmiş rezervasyon yok" />
      )
    }
    return (
      <ul className="request-list">
        {items.map((reservation) => {
          const status = RESERVATION_STATUS[reservation.status]
          const active = reservation.status === 'ACTIVE' && new Date(reservation.endAt) > new Date()
          return (
            <li key={reservation.id}>
              <div>
                <p className="request-list__title">
                  {reservation.resource.name}
                  <span className="cell-muted"> · {resourceTypeLabel(reservation.resource.type)}</span>
                </p>
                <p>{formatRange(reservation.startAt, reservation.endAt)}</p>
                {reservation.title && <p className="cell-muted">{reservation.title}</p>}
                {reservation.checkedInAt && <p className="cell-muted">Kullanım onayı: {formatTime(reservation.checkedInAt)}</p>}
                {reservation.cancelReason && <p className="cell-muted">{reservation.cancelReason}</p>}
                {reservation.cancelledByOther && <p className="cell-muted">Yönetici tarafından iptal edildi.</p>}
              </div>
              <div className="request-list__side">
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                {active && (
                  <div className="request-list__actions">
                    {canCheckIn(reservation) && (
                      <button type="button" className="btn btn-small btn-primary" onClick={() => checkIn(reservation)}>
                        Kullanım onayı
                      </button>
                    )}
                    <button type="button" className="btn btn-text btn-with-icon" onClick={() => download(reservation)}>
                      <Download size={16} aria-hidden="true" /> .ics
                    </button>
                    <button type="button" className="btn btn-text btn-text--danger" onClick={() => setCancelling(reservation)}>
                      İptal et
                    </button>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Rezervasyon dönemi">
        {[
          { value: 'upcoming', label: 'Yaklaşan' },
          { value: 'past', label: 'Geçmiş ve iptal' },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={scope === item.value}
            onClick={() => setScope(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {scope === 'upcoming' && (
        <p className="calendar-caption cell-muted">
          Kullanım onayı başlangıçtan {RESERVATION_RULES.checkInEarlyMinutes} dakika önce açılır; başlangıçtan{' '}
          {RESERVATION_RULES.noShowMinutes} dakika içinde onay verilmezse rezervasyon otomatik iptal edilir.
        </p>
      )}
      <TruncatedNotice body={list.data} />
      {renderList()}
      {cancelling && (
        <ConfirmDialog
          title="Rezervasyon iptal edilsin mi?"
          confirmLabel="Rezervasyonu iptal et"
          onConfirm={confirmCancel}
          onClose={() => setCancelling(null)}
        >
          <p className="confirm-text">
            {cancelling.resource.name}, {formatRange(cancelling.startAt, cancelling.endAt)} rezervasyonu iptal edilecek.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}

export default function ReservationsPage() {
  const toast = useToast()
  const [tab, setTab] = useState('calendar')

  return (
    <>
      <PageHeader
        title="Rezervasyon"
        description="Toplantı odası ya da masa ayırın, rezervasyonlarınızı yönetin."
        actions={
          tab === 'mine' && (
            <button type="button" className="btn btn-primary btn-with-icon" onClick={() => setTab('calendar')}>
              <CalendarPlus size={18} aria-hidden="true" /> Yeni rezervasyon
            </button>
          )
        }
      />
      <div className="segmented-tabs" role="tablist" aria-label="Rezervasyon görünümü">
        {[
          { value: 'calendar', label: 'Takvim' },
          { value: 'mine', label: 'Rezervasyonlarım' },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            className="segmented-tabs__tab"
            aria-selected={tab === item.value}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <section className="card" aria-label={tab === 'calendar' ? 'Rezervasyon takvimi' : 'Rezervasyonlarım'}>
        {tab === 'calendar' ? (
          <CalendarTab onReserved={(resource) => toast.success(`${resource?.name ?? 'Rezervasyon'} için rezervasyonunuz alındı.`)} />
        ) : (
          <MyReservationsTab />
        )}
      </section>
    </>
  )
}
