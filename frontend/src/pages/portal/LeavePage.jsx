// Kişisel › İzin taleplerim (issue #105) — docs/ui/ekran-icerik-listesi.md 3.5 (f)
// Yeni talep formu (tür, başlangıç, bitiş, açıklama) ve geçmiş talepler: durum rozeti,
// yönetici notu, bekleyen talebi iptal. Talep departman yöneticisine bildirim olarak gider.
import { useState } from 'react'
import { Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import ConfirmDialog from '../../components/ConfirmDialog'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { cancelLeaveRequest, createLeaveRequest, listMyLeaveRequests } from '../../api/leave'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime } from '../../utils/datetime'
import { LEAVE_TYPES, REQUEST_STATUS, formatDateOnly, istanbulToday, leaveTypeLabel } from '../../utils/requests'
import './Portal.css'

function LeaveFormModal({ onClose, onSaved }) {
  const today = istanbulToday()
  const [form, setForm] = useState({ type: 'ANNUAL', startDate: today, endDate: today, description: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    const next = {}
    if (!form.startDate) next.startDate = 'Başlangıç tarihini seçin.'
    if (!form.endDate) next.endDate = 'Bitiş tarihini seçin.'
    if (form.startDate && form.endDate && form.endDate < form.startDate) next.endDate = 'Bitiş başlangıçtan önce olamaz.'
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await createLeaveRequest({ ...form, description: form.description.trim() || undefined })
      onSaved()
    } catch (error) {
      setFormError(error.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Yeni izin talebi"
      description="Talebiniz departman yöneticinize onaya gider."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="leave-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Gönderiliyor…' : 'Talebi gönder'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="leave-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <FormField id="leave-type" label="İzin türü" required>
            <select id="leave-type" value={form.type} onChange={set('type')}>
              {LEAVE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </FormField>
        </div>
        <FormField id="leave-start" label="Başlangıç" required error={errors.startDate}>
          <input id="leave-start" type="date" value={form.startDate} onChange={set('startDate')} />
        </FormField>
        <FormField id="leave-end" label="Bitiş" required error={errors.endDate}>
          <input id="leave-end" type="date" value={form.endDate} min={form.startDate} onChange={set('endDate')} />
        </FormField>
        <div className="form-field--full">
          <FormField id="leave-description" label="Açıklama" hint="İsteğe bağlı, en fazla 500 karakter.">
            <textarea id="leave-description" rows={3} maxLength={500} value={form.description} onChange={set('description')} />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}

export default function LeavePage() {
  const toast = useToast()
  const [creating, setCreating] = useState(false)
  const [cancelling, setCancelling] = useState(null)
  const leaves = useApiResource((signal) => listMyLeaveRequests({ signal }), 'my-leaves')

  // Hata olursa ConfirmDialog pencerede gösterir.
  async function confirmCancel() {
    await cancelLeaveRequest(cancelling.id)
    setCancelling(null)
    toast.success('İzin talebi iptal edildi.')
    leaves.reload()
  }

  function renderList() {
    if (leaves.error) return <ErrorState message={leaves.error.message} onRetry={leaves.reload} />
    if (!leaves.data) return <div className="card__body"><LoadingState rows={3} label="Talepler yükleniyor…" /></div>
    const list = leaves.data.data
    if (list.length === 0) {
      return <EmptyState title="Henüz izin talebiniz yok" description="Yeni talep oluşturmak için sağ üstteki düğmeyi kullanın." />
    }
    return (
      <ul className="request-list">
        {list.map((leave) => {
          const status = REQUEST_STATUS[leave.status]
          return (
            <li key={leave.id}>
              <div>
                <p className="request-list__title">
                  {leaveTypeLabel(leave.type)} · {leave.days} gün
                </p>
                <p>
                  {formatDateOnly(leave.startDate)}
                  {leave.endDate !== leave.startDate && ` – ${formatDateOnly(leave.endDate)}`}
                </p>
                {leave.description && <p className="cell-muted">{leave.description}</p>}
                {leave.decisionNote && <p className="cell-muted">Yönetici notu: {leave.decisionNote}</p>}
                <p className="cell-muted">Gönderildi: {formatDateTime(leave.createdAt)}</p>
              </div>
              <div className="request-list__side">
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                {leave.status === 'PENDING' && (
                  <button type="button" className="btn btn-text btn-text--danger" onClick={() => setCancelling(leave)}>
                    İptal et
                  </button>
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
      <PageHeader
        title="İzin taleplerim"
        description="İzin talebi oluşturun ve onay durumunu takip edin."
        actions={
          <button type="button" className="btn btn-primary btn-with-icon" onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden="true" /> Yeni talep
          </button>
        }
      />
      <section className="card" aria-label="İzin talepleri"><TruncatedNotice body={leaves.data} hint="En eski talepler listede yok." />{renderList()}</section>

      {creating && (
        <LeaveFormModal
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            toast.success('İzin talebiniz yöneticinize gönderildi.')
            leaves.reload()
          }}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          title="Talep iptal edilsin mi?"
          confirmLabel="Talebi iptal et"
          tone="danger"
          onConfirm={confirmCancel}
          onClose={() => setCancelling(null)}
        >
          <p className="confirm-text">
            {leaveTypeLabel(cancelling.type)} ({formatDateOnly(cancelling.startDate)}) talebi iptal edilecek.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}
