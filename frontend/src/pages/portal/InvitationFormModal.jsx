// Portal › Davet oluştur (issue #65) — docs/ui/ekran-icerik-listesi.md 3.5 (b)
// Ziyaretçi adı, e-posta, telefon, şirket, amaç, başlangıç ve bitiş.
// Tarihler İstanbul saatiyle girilir, UTC olarak gönderilir (utils/datetime.js).
// Ev sahibi giriş yapan kullanıcıdır; backend istemciden gelen hostId'yi yok sayar.

import { useState } from 'react'
import Modal from '../../components/Modal'
import FormAlert from '../../components/FormAlert'
import { createVisit } from '../../api/visits'
import { addMinutesToInput, istanbulInputToIso, toIstanbulInput } from '../../utils/datetime'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DEFAULT_DURATION_MINUTES = 60
// Backend'deki varsayılan sınırlar (VISIT_MAX_DAYS_AHEAD, VISIT_MAX_DURATION_HOURS). Sunucuda
// farklı ayarlanırsa son karar backend'indir; hata iletisi formun üstünde görünür.
const MAX_DAYS_AHEAD = 30
const MAX_DURATION_HOURS = 24
const HOUR_MS = 60 * 60 * 1000

const EMPTY = {
  visitorName: '',
  visitorEmail: '',
  visitorPhone: '',
  visitorCompany: '',
  purpose: '',
  start: '',
  end: '',
}

// Kurallar backend ile aynı: visitRoutes.js (zod) ve visitService.createVisit (tarih kontrolü).
function validateInvitation(values, now = new Date()) {
  const errors = {}
  const name = values.visitorName.trim()
  const email = values.visitorEmail.trim()

  if (!name) errors.visitorName = 'Ziyaretçi adı zorunludur.'
  else if (name.length > 100) errors.visitorName = 'Ziyaretçi adı en fazla 100 karakter olabilir.'

  if (!email) errors.visitorEmail = 'E-posta zorunludur.'
  else if (!EMAIL_PATTERN.test(email) || email.length > 255) errors.visitorEmail = 'Geçerli bir e-posta adresi girin.'

  if (values.visitorPhone.trim().length > 30) errors.visitorPhone = 'Telefon en fazla 30 karakter olabilir.'
  if (values.visitorCompany.trim().length > 150) errors.visitorCompany = 'Şirket en fazla 150 karakter olabilir.'

  if (!values.purpose.trim()) errors.purpose = 'Ziyaret amacı zorunludur.'
  else if (values.purpose.trim().length > 500) errors.purpose = 'Ziyaret amacı en fazla 500 karakter olabilir.'

  const start = istanbulInputToIso(values.start)
  const end = istanbulInputToIso(values.end)

  if (!values.start) errors.start = 'Başlangıç zamanı zorunludur.'
  else if (!start) errors.start = 'Geçerli bir tarih ve saat girin.'
  else if (new Date(start) <= now) errors.start = 'Başlangıç zamanı geçmişte olamaz.'
  else if (new Date(start) - now > MAX_DAYS_AHEAD * 24 * HOUR_MS) {
    errors.start = `Ziyaret en fazla ${MAX_DAYS_AHEAD} gün sonrası için planlanabilir.`
  }

  if (!values.end) errors.end = 'Bitiş zamanı zorunludur.'
  else if (!end) errors.end = 'Geçerli bir tarih ve saat girin.'
  else if (start && new Date(end) <= new Date(start)) errors.end = 'Bitiş zamanı başlangıçtan sonra olmalıdır.'
  else if (start && new Date(end) - new Date(start) > MAX_DURATION_HOURS * HOUR_MS) {
    errors.end = `Bir ziyaret en fazla ${MAX_DURATION_HOURS} saat sürebilir.`
  }

  return errors
}

function Field({ id, label, required, error, hint, children }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label} {required && <span className="required" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="form-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  )
}

export default function InvitationFormModal({ hostId, onClose, onSaved }) {
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  // Tarih seçicide geçmiş günler kapalı görünsün (doğrulama yine validateInvitation'da).
  const [minStart] = useState(() => toIstanbulInput(new Date()))

  // Bitiş elle değiştirilmediyse başlangıçtan 1 saat sonrasına kendiliğinden ayarlanır.
  const [endTouched, setEndTouched] = useState(false)

  function setField(name, value) {
    setValues((previous) => {
      const next = { ...previous, [name]: value }
      if (name === 'start' && !endTouched) next.end = addMinutesToInput(value, DEFAULT_DURATION_MINUTES)
      return next
    })
    if (name === 'end') setEndTouched(true)
    const cleared = name === 'start' && !endTouched ? ['start', 'end'] : [name]
    if (cleared.some((key) => errors[key])) {
      setErrors((previous) => ({ ...previous, ...Object.fromEntries(cleared.map((key) => [key, undefined])) }))
    }
  }

  function inputProps(name) {
    return {
      id: `invite-${name}`,
      name,
      value: values[name],
      onChange: (event) => setField(name, event.target.value),
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? `invite-${name}-error` : undefined,
      disabled: busy,
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setFormError('')
    const nextErrors = validateInvitation(values)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    setBusy(true)
    try {
      const body = await createVisit({
        visitorName: values.visitorName.trim(),
        visitorEmail: values.visitorEmail.trim(),
        visitorPhone: values.visitorPhone.trim() || null,
        visitorCompany: values.visitorCompany.trim() || null,
        hostId,
        purpose: values.purpose.trim(),
        scheduledStart: istanbulInputToIso(values.start),
        scheduledEnd: istanbulInputToIso(values.end),
      })
      onSaved(body.data)
    } catch (error) {
      setFormError(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Yeni davet"
      description="Ziyaretçinize QR kodlu davet e-postası gönderilir."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Vazgeç
          </button>
          <button type="submit" form="invite-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Gönderiliyor…' : 'Davet gönder'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="invite-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        <Field id="invite-visitorName" label="Ziyaretçi adı" required error={errors.visitorName}>
          <input type="text" autoComplete="off" maxLength={100} {...inputProps('visitorName')} />
        </Field>
        <Field id="invite-visitorEmail" label="E-posta" required error={errors.visitorEmail}>
          <input type="email" autoComplete="off" placeholder="ornek@sirket.com" maxLength={255} {...inputProps('visitorEmail')} />
        </Field>
        <Field id="invite-visitorPhone" label="Telefon" error={errors.visitorPhone}>
          <input type="tel" autoComplete="off" maxLength={30} placeholder="0555 000 0000" {...inputProps('visitorPhone')} />
        </Field>
        <Field id="invite-visitorCompany" label="Şirket" error={errors.visitorCompany}>
          <input type="text" autoComplete="off" maxLength={150} {...inputProps('visitorCompany')} />
        </Field>
        <div className="form-field--full">
          <Field id="invite-purpose" label="Ziyaret amacı" required error={errors.purpose}>
            <textarea rows={3} maxLength={500} {...inputProps('purpose')} />
          </Field>
        </div>
        <Field id="invite-start" label="Başlangıç" required error={errors.start} hint="İstanbul saati">
          <input type="datetime-local" min={minStart} {...inputProps('start')} />
        </Field>
        <Field id="invite-end" label="Bitiş" required error={errors.end} hint={endTouched ? undefined : 'Varsayılan: 1 saat'}>
          <input type="datetime-local" min={values.start || minStart} {...inputProps('end')} />
        </Field>
      </form>
    </Modal>
  )
}

// 400/422: doğrulama (sunucunun mesajı), 403: yetki, diğerleri: istemcinin genel mesajı.
function errorMessage(error) {
  if (error.status === 400 || error.status === 422) {
    return error.message || 'Girilen bilgiler geçersiz. Lütfen alanları kontrol edin.'
  }
  if (error.status === 403) return 'Davet oluşturma yetkiniz bulunmuyor.'
  return error.message || 'Davet gönderilemedi. Lütfen tekrar deneyin.'
}
