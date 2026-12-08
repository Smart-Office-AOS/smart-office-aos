// Onay / ret penceresi: izin, düzeltme ve devam incelemesi için ortak.
import { useState } from 'react'
import Modal from '../../components/Modal'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'

export default function DecisionModal({ title, description, decision, onSubmit, onClose }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const approve = decision === 'APPROVED'

  async function submit(event) {
    event.preventDefault()
    if (!approve && note.trim().length < 3) {
      setError('Reddederken kısa bir not yazın.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit({ decision, note: note.trim() || undefined })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={title}
      description={description}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="decision-form" className={`btn ${approve ? 'btn-primary' : 'btn-danger'}`} disabled={busy}>
            {busy ? 'Kaydediliyor…' : approve ? 'Onayla' : 'Reddet'}
          </button>
        </>
      }
    >
      <FormAlert message={error} />
      <form id="decision-form" onSubmit={submit} noValidate>
        <FormField id="decision-note" label={approve ? 'Not (isteğe bağlı)' : 'Ret gerekçesi'} required={!approve}>
          <textarea id="decision-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </form>
    </Modal>
  )
}
