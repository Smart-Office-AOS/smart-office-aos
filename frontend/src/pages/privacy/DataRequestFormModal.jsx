// Yeni KVKK talebi formu. Çalışan kendisi için; resepsiyon/yönetici ziyaretçi adına (visitor verilir).
import { useState } from 'react'
import Modal from '../../components/Modal'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import { createDataRequest } from '../../api/dataRequests'
import { DATA_REQUEST_TYPES } from './dataRequestLabels'

export default function DataRequestFormModal({ visitor = null, onClose, onSaved }) {
  const [type, setType] = useState('ACCESS')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const hint = DATA_REQUEST_TYPES.find((item) => item.value === type)?.hint

  async function submit(event) {
    event.preventDefault()
    if (description.trim().length < 10) {
      setError('Talebinizi en az 10 karakterle açıklayın.')
      return
    }
    setError('')
    setBusy(true)
    setFormError('')
    try {
      const created = await createDataRequest({
        type,
        description: description.trim(),
        ...(visitor ? { subjectType: 'VISITOR', visitorId: visitor.id } : {}),
      })
      onSaved(created)
    } catch (err) {
      setFormError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={visitor ? 'Ziyaretçi adına KVKK talebi' : 'Yeni KVKK talebi'}
      description={
        visitor
          ? `${visitor.fullName}${visitor.company ? ` · ${visitor.company}` : ''}. Talep yöneticiye gider; 30 gün içinde karar verilir.`
          : 'Talebiniz yöneticiye gider; 30 gün içinde karar verilir.'
      }
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="data-request-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Gönderiliyor…' : 'Talebi gönder'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="data-request-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <FormField id="data-request-type" label="Talep türü" required hint={hint}>
            <select id="data-request-type" value={type} onChange={(e) => setType(e.target.value)}>
              {DATA_REQUEST_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </FormField>
        </div>
        <div className="form-field--full">
          <FormField id="data-request-description" label="Açıklama" required error={error} hint="10–1000 karakter. Düzeltmede doğru bilgiyi yazın.">
            <textarea
              id="data-request-description"
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}
