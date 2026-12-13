// Resepsiyon › Kargo (issue #123, PRC-01, PRC-03, PRC-04) — docs/ui/ekran-icerik-listesi.md 3.3 (e)
// Bekleyen kargolar listesi + arama, yeni kargo formu (alıcı seçimi, firma, takip no, açıklama,
// geliş zamanı), teslim modalı (teslim alan kişi, zaman) ve iade / iptal.
import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import PersonCell from '../../components/PersonCell'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { cancelParcel, deliverParcel, listParcels, registerParcel, returnParcel } from '../../api/parcels'
import { useApiResource } from '../../hooks/useApiResource'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { formatDateTime, istanbulInputToIso, toIstanbulInput } from '../../utils/datetime'
import { displayName } from '../../utils/person'
import { PARCEL_STATUS } from '../../utils/officeLabels'
import HostPicker from './HostPicker'
import './Reception.css'

const STATUS_FILTERS = [
  { value: 'WAITING', label: 'Bekleyenler' },
  { value: 'DELIVERED', label: 'Teslim edilenler' },
  { value: 'RETURNED', label: 'İade edilenler' },
  { value: 'CANCELLED', label: 'İptal edilenler' },
  { value: '', label: 'Tümü' },
]

function ParcelFormModal({ onClose, onSaved }) {
  const [recipient, setRecipient] = useState(null)
  const [form, setForm] = useState({ carrier: '', trackingNumber: '', description: '', arrivedAt: toIstanbulInput(new Date()) })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    const next = {}
    if (!recipient) next.recipient = 'Alıcıyı seçin.'
    const arrivedAt = istanbulInputToIso(form.arrivedAt)
    if (!arrivedAt) next.arrivedAt = 'Geliş zamanını girin.'
    else if (new Date(arrivedAt) > new Date(Date.now() + 5 * 60000)) next.arrivedAt = 'Geliş zamanı ileri bir tarih olamaz.'
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await registerParcel({
        recipientId: recipient.id,
        arrivedAt,
        carrier: form.carrier.trim() || undefined,
        trackingNumber: form.trackingNumber.trim() || undefined,
        description: form.description.trim() || undefined,
      })
      onSaved(recipient)
    } catch (error) {
      setFormError(error.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Yeni kargo"
      description="Kaydettiğinizde alıcıya bildirim ve e-posta gider."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="parcel-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Kaydediliyor…' : 'Kargoyu kaydet'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="parcel-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <HostPicker label="Alıcı" value={recipient} onChange={setRecipient} error={errors.recipient} disabled={busy} />
        </div>
        <FormField id="parcel-carrier" label="Kargo firması">
          <input id="parcel-carrier" maxLength={100} value={form.carrier} onChange={set('carrier')} />
        </FormField>
        <FormField id="parcel-tracking" label="Takip no">
          <input id="parcel-tracking" maxLength={100} value={form.trackingNumber} onChange={set('trackingNumber')} />
        </FormField>
        <div className="form-field--full">
          <FormField id="parcel-description" label="Açıklama" hint="Örn. küçük paket, zarf, koli.">
            <input id="parcel-description" maxLength={500} value={form.description} onChange={set('description')} />
          </FormField>
        </div>
        <FormField id="parcel-arrived" label="Geliş zamanı" required error={errors.arrivedAt}>
          <input id="parcel-arrived" type="datetime-local" value={form.arrivedAt} onChange={set('arrivedAt')} />
        </FormField>
      </form>
    </Modal>
  )
}

function DeliverModal({ parcel, onClose, onSaved }) {
  const [name, setName] = useState(displayName(parcel.recipient))
  const [at, setAt] = useState(toIstanbulInput(new Date()))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const next = {}
    if (name.trim().length < 2) next.name = 'Teslim alan kişinin adını yazın.'
    const deliveredAt = istanbulInputToIso(at)
    if (!deliveredAt) next.at = 'Teslim zamanını girin.'
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await deliverParcel(parcel.id, { deliveredToName: name.trim(), deliveredAt })
      onSaved()
    } catch (error) {
      setFormError(error.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Kargoyu teslim et"
      description={`Alıcı: ${displayName(parcel.recipient)}${parcel.carrier ? ` · ${parcel.carrier}` : ''}`}
      size="small"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="deliver-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Kaydediliyor…' : 'Teslim et'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="deliver-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <FormField id="deliver-name" label="Teslim alan kişi" required error={errors.name} hint="Alıcı yerine başkası alıyorsa onun adını yazın.">
            <input id="deliver-name" maxLength={150} value={name} onChange={(event) => setName(event.target.value)} />
          </FormField>
        </div>
        <div className="form-field--full">
          <FormField id="deliver-at" label="Teslim zamanı" required error={errors.at}>
            <input id="deliver-at" type="datetime-local" value={at} onChange={(event) => setAt(event.target.value)} />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}

export default function ParcelsPage() {
  const toast = useToast()
  const [status, setStatus] = useState('WAITING')
  const [search, setSearch] = useState('')
  const debounced = useDebouncedValue(search.trim())
  // { type: 'create' | 'deliver' | 'return' | 'cancel', parcel }
  const [dialog, setDialog] = useState(null)
  const [note, setNote] = useState('')

  const query = { status: status || undefined, search: debounced || undefined }
  const parcels = useApiResource((signal) => listParcels(query, { signal }), JSON.stringify(query))

  function done(message) {
    setDialog(null)
    setNote('')
    toast.success(message)
    parcels.reload()
  }

  async function confirmStatusChange() {
    const body = { note: note.trim() || undefined }
    if (dialog.type === 'return') {
      await returnParcel(dialog.parcel.id, body)
      done('Kargo iade edildi olarak işaretlendi.')
    } else {
      await cancelParcel(dialog.parcel.id, body)
      done('Kargo kaydı iptal edildi.')
    }
  }

  function renderList() {
    if (parcels.error) return <ErrorState message={parcels.error.message} onRetry={parcels.reload} />
    if (!parcels.data) return <div className="card__body"><LoadingState rows={4} label="Kargolar yükleniyor…" /></div>
    const list = parcels.data.data
    if (list.length === 0) {
      return debounced || status !== 'WAITING' ? (
        <EmptyState title="Eşleşen kargo yok" description="Arama ya da durum filtresini değiştirin." />
      ) : (
        <EmptyState title="Bekleyen kargo yok" description="Gelen kargoyu kaydetmek için sağ üstteki düğmeyi kullanın." />
      )
    }

    return (
      <div className="table-wrap">
        <table className={`data-table ${parcels.isLoading ? 'is-refreshing' : ''}`} aria-busy={parcels.isLoading}>
          <thead>
            <tr>
              <th scope="col">Alıcı</th>
              <th scope="col">Kargo</th>
              <th scope="col">Geliş</th>
              <th scope="col">Durum</th>
              <th scope="col"><span className="visually-hidden">Eylemler</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((parcel) => {
              const info = PARCEL_STATUS[parcel.status]
              return (
                <tr key={parcel.id}>
                  <td>
                    <PersonCell
                      user={parcel.recipient}
                      suffix={parcel.recipient.departmentName ? <span className="cell-muted"> · {parcel.recipient.departmentName}</span> : null}
                    />
                  </td>
                  <td>
                    {[parcel.carrier, parcel.trackingNumber].filter(Boolean).join(' · ') || <span className="cell-muted">—</span>}
                    {parcel.description && <div className="cell-muted">{parcel.description}</div>}
                  </td>
                  <td className="cell-nowrap">{formatDateTime(parcel.arrivedAt)}</td>
                  <td>
                    <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
                    {parcel.status === 'DELIVERED' && (
                      <div className="cell-muted">
                        {parcel.deliveredToName} · {formatDateTime(parcel.deliveredAt)}
                      </div>
                    )}
                    {parcel.note && <div className="cell-muted">Not: {parcel.note}</div>}
                  </td>
                  <td className="cell-actions">
                    {parcel.status === 'WAITING' && (
                      <>
                        <button type="button" className="btn btn-small btn-primary" onClick={() => setDialog({ type: 'deliver', parcel })}>
                          Teslim et
                        </button>
                        <button type="button" className="btn btn-text" onClick={() => setDialog({ type: 'return', parcel })}>
                          İade
                        </button>
                        <button type="button" className="btn btn-text btn-text--danger" onClick={() => setDialog({ type: 'cancel', parcel })}>
                          İptal
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="Kargo"
        description="Gelen kargoları kaydedin, alıcıya teslim edin."
        actions={
          <button type="button" className="btn btn-primary btn-with-icon" onClick={() => setDialog({ type: 'create' })}>
            <Plus size={18} aria-hidden="true" /> Yeni kargo
          </button>
        }
      />

      <section className="card" aria-label="Kargolar">
        <div className="toolbar" role="search">
          <label className="toolbar__search">
            <span className="visually-hidden">Kargo ara</span>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              placeholder="Alıcı, firma ya da takip no"
              maxLength={100}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label>
            <span className="visually-hidden">Durum</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUS_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
        <TruncatedNotice body={parcels.data} hint="Aramayı ya da durum filtresini daraltın." />
        {renderList()}
      </section>

      {dialog?.type === 'create' && (
        <ParcelFormModal
          onClose={() => setDialog(null)}
          onSaved={(recipient) => done(`Kargo kaydedildi; ${displayName(recipient)} bilgilendirildi.`)}
        />
      )}
      {dialog?.type === 'deliver' && (
        <DeliverModal parcel={dialog.parcel} onClose={() => setDialog(null)} onSaved={() => done('Kargo teslim edildi.')} />
      )}
      {(dialog?.type === 'return' || dialog?.type === 'cancel') && (
        <ConfirmDialog
          title={dialog.type === 'return' ? 'Kargo iade edilsin mi?' : 'Kargo kaydı iptal edilsin mi?'}
          confirmLabel={dialog.type === 'return' ? 'İade et' : 'Kaydı iptal et'}
          tone={dialog.type === 'cancel' ? 'danger' : 'primary'}
          onConfirm={confirmStatusChange}
          onClose={() => {
            setDialog(null)
            setNote('')
          }}
        >
          <p className="confirm-text">
            {displayName(dialog.parcel.recipient)} adına gelen kargo
            {dialog.type === 'return' ? ' göndericiye iade edildi olarak işaretlenecek.' : ' hatalı kayıt olarak kapatılacak.'}
          </p>
          <FormField id="parcel-note" label="Not" hint="İsteğe bağlı, en fazla 500 karakter.">
            <textarea id="parcel-note" rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
          </FormField>
        </ConfirmDialog>
      )}
    </>
  )
}
