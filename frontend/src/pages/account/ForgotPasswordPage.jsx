// Parolamı unuttum (issue #146, K21). Hesap var olsun olmasın aynı mesaj gösterilir.
import { useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react'
import { requestPasswordReset } from '../../api/auth'
import AccountCard from './AccountCard'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [formError, setFormError] = useState('')
  const [sentMessage, setSentMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const value = email.trim()
    if (!EMAIL_PATTERN.test(value)) {
      setFieldError('Geçerli bir e-posta adresi girin.')
      return
    }
    setFieldError('')
    setFormError('')
    setBusy(true)
    try {
      const body = await requestPasswordReset(value)
      setSentMessage(body?.message ?? 'Bu e-posta adresi kayıtlıysa parola sıfırlama bağlantısı gönderildi.')
    } catch (error) {
      setFormError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountCard
      title="Parolamı unuttum"
      subtitle="E-posta adresinizi yazın; kayıtlıysa parola sıfırlama bağlantısı gönderelim."
    >
      {sentMessage ? (
        <div className="login-alert login-alert--success" role="status">
          <div className="login-alert__row">
            <CheckCircle2 size={18} aria-hidden="true" />
            <div>
              <p>{sentMessage}</p>
              <p className="login-hint">Bağlantı 30 dakika geçerlidir. E-posta gelmediyse gereksiz klasörünü kontrol edin.</p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {formError && (
            <div className="login-alert" role="alert">
              <div className="login-alert__row">
                <AlertCircle size={18} aria-hidden="true" />
                <p>{formError}</p>
              </div>
            </div>
          )}
          <form className="login-form" onSubmit={submit} noValidate>
            <div className="form-field">
              <label htmlFor="forgot-email">
                E-posta <span className="required" aria-hidden="true">*</span>
              </label>
              <div className="input-with-icon">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="username"
                  placeholder="ad.soyad@sirket.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? 'forgot-email-error' : undefined}
                  disabled={busy}
                />
              </div>
              {fieldError && <p id="forgot-email-error" className="field-error">{fieldError}</p>}
            </div>
            <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
              {busy ? 'Gönderiliyor…' : 'Sıfırlama bağlantısı gönder'}
            </button>
          </form>
        </>
      )}
      <Link to="/login" className="login-back">
        <ArrowLeft size={16} aria-hidden="true" /> Girişe dön
      </Link>
    </AccountCard>
  )
}
