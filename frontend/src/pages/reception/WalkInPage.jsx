// Resepsiyon › Davetsiz kayıt (issue #66) — docs/ui/ekran-icerik-listesi.md 3.3 (d)
// Ad soyad, şirket, telefon, e-posta, ev sahibi (aramalı seçim), amaç; "Doğrudan giriş yap".
// Ziyaretçi zaten resepsiyonda olduğu için "Doğrudan giriş yap" varsayılan olarak işaretli;
// işaretsizse kayıt "Planlandı" olarak açılır ve giriş daha sonra (manuel işlemle) yapılır.
// Planlanan davetsiz kayıtta başlangıç = bitiş = kayıt anı olduğundan süre dolumu görevi
// onu 30 dakika sonra "Süresi doldu" yapar; form bunu açıkça söyler (#88).

import { useState } from 'react'
import { Link } from 'react-router'
import PageHeader from '../../components/PageHeader'
import FormAlert from '../../components/FormAlert'
import { useToast } from '../../components/ToastContext'
import { createWalkIn } from '../../api/reception'
import HostPicker from './HostPicker'
import './Reception.css'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const EMPTY = {
  visitorName: '',
  visitorCompany: '',
  visitorPhone: '',
  visitorEmail: '',
  purpose: '',
  host: null,
  immediateCheckIn: true,
}

function validate(values) {
  const errors = {}
  if (!values.visitorName.trim()) errors.visitorName = 'Ad soyad zorunludur.'
  else if (values.visitorName.trim().length > 100) errors.visitorName = 'Ad soyad en fazla 100 karakter olabilir.'
  const email = values.visitorEmail.trim()
  if (email && !EMAIL_PATTERN.test(email)) errors.visitorEmail = 'Geçerli bir e-posta adresi girin.'
  if (values.visitorPhone.trim().length > 30) errors.visitorPhone = 'Telefon en fazla 30 karakter olabilir.'
  if (values.visitorCompany.trim().length > 150) errors.visitorCompany = 'Şirket en fazla 150 karakter olabilir.'
  if (!values.host) errors.host = 'Ev sahibi çalışanı seçin.'
  if (!values.purpose.trim()) errors.purpose = 'Ziyaret amacı zorunludur.'
  else if (values.purpose.trim().length > 500) errors.purpose = 'Ziyaret amacı en fazla 500 karakter olabilir.'
  return errors
}

function Field({ id, label, required, error, children }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label} {required && <span className="required" aria-hidden="true">*</span>}
      </label>
      {children}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  )
}

export default function WalkInPage() {
  const toast = useToast()
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  // HostPicker'ı formla birlikte sıfırlamak için
  const [formKey, setFormKey] = useState(0)

  function setField(name, value) {
    setValues((previous) => ({ ...previous, [name]: value }))
    if (errors[name]) setErrors((previous) => ({ ...previous, [name]: undefined }))
  }

  function inputProps(name) {
    return {
      id: `walkin-${name}`,
      name,
      value: values[name],
      onChange: (event) => setField(name, event.target.value),
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? `walkin-${name}-error` : undefined,
      disabled: busy,
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setFormError('')
    const nextErrors = validate(values)
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) return

    // Backend boş isteğe bağlı alanlarda null kabul etmez; boşsa hiç gönderilmez.
    const optional = (text) => text.trim() || undefined
    setBusy(true)
    try {
      const body = await createWalkIn({
        visitorName: values.visitorName.trim(),
        visitorCompany: optional(values.visitorCompany),
        visitorPhone: optional(values.visitorPhone),
        visitorEmail: optional(values.visitorEmail),
        hostId: values.host.id,
        purpose: values.purpose.trim(),
        immediateCheckIn: values.immediateCheckIn,
      })
      const visit = body.data.visit
      toast.success(
        visit.status === 'CHECKED_IN'
          ? `${visit.visitor.fullName} kaydedildi ve girişi yapıldı.`
          : `${visit.visitor.fullName} kaydedildi. 30 dakika içinde giriş yapılmazsa kaydın süresi dolar.`,
      )
      setValues(EMPTY)
      setErrors({})
      setFormKey((key) => key + 1)
    } catch (error) {
      setFormError(error.message || 'Kayıt oluşturulamadı. Lütfen tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Davetsiz kayıt"
        description="Daveti olmadan gelen ziyaretçiyi kaydedin. Kimlik kontrolünü unutmayın."
        actions={<Link className="btn btn-secondary btn-link" to="/reception">Bugünkü ziyaretler</Link>}
      />

      <section className="card card__body walkin-card">
        <FormAlert message={formError} />
        <form key={formKey} className="form-grid" onSubmit={handleSubmit} noValidate aria-label="Davetsiz ziyaretçi kaydı">
          <Field id="walkin-visitorName" label="Ad soyad" required error={errors.visitorName}>
            <input type="text" autoComplete="off" maxLength={100} {...inputProps('visitorName')} />
          </Field>
          <Field id="walkin-visitorCompany" label="Şirket" error={errors.visitorCompany}>
            <input type="text" autoComplete="off" maxLength={150} {...inputProps('visitorCompany')} />
          </Field>
          <Field id="walkin-visitorPhone" label="Telefon" error={errors.visitorPhone}>
            <input type="tel" autoComplete="off" maxLength={30} placeholder="0555 000 0000" {...inputProps('visitorPhone')} />
          </Field>
          <Field id="walkin-visitorEmail" label="E-posta" error={errors.visitorEmail}>
            <input type="email" autoComplete="off" maxLength={255} placeholder="İsteğe bağlı" {...inputProps('visitorEmail')} />
          </Field>
          <div className="form-field--full">
            <HostPicker value={values.host} onChange={(host) => setField('host', host)} error={errors.host} disabled={busy} />
          </div>
          <div className="form-field--full">
            <Field id="walkin-purpose" label="Ziyaret amacı" required error={errors.purpose}>
              <textarea rows={2} maxLength={500} {...inputProps('purpose')} />
            </Field>
          </div>
          <div className="form-field--full">
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={values.immediateCheckIn}
                onChange={(event) => setField('immediateCheckIn', event.target.checked)}
                disabled={busy}
              />
              <span>Doğrudan giriş yap</span>
            </label>
            {!values.immediateCheckIn && (
              <p className="form-hint walkin-expiry-hint" role="note">
                Kayıt "Planlandı" olarak açılır. 30 dakika içinde manuel giriş yapılmazsa süresi dolar
                ve ziyaretçinin yeniden kaydedilmesi gerekir.
              </p>
            )}
          </div>
          <div className="form-field--full form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Kaydediliyor…' : values.immediateCheckIn ? 'Kaydet ve giriş yap' : 'Kaydet'}
            </button>
          </div>
        </form>
      </section>
    </>
  )
}
