// Yeni parola belirleme (issue #146, K21). Bağlantıdaki token adres çubuğundan hemen silinir.
import { useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowLeft, CheckCircle2, Lock } from 'lucide-react'
import { resetPassword } from '../../api/auth'
import AccountCard from './AccountCard'
import { useTokenFromUrl } from './useTokenFromUrl'

const MIN_LENGTH = 8
const MAX_LENGTH = 128

export default function ResetPasswordPage() {
  const token = useTokenFromUrl()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(token ? '' : 'Bağlantı eksik. E-postadaki bağlantıyı yeniden açın ya da yeni bağlantı isteyin.')
  const [invalidLink, setInvalidLink] = useState(!token)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const next = {}
    if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) next.password = `Parola ${MIN_LENGTH}–${MAX_LENGTH} karakter olmalı.`
    if (confirm !== password) next.confirm = 'Parolalar eşleşmiyor.'
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await resetPassword(token, password)
      setDone(true)
    } catch (error) {
      setFormError(error.message)
      if (error.code === 'TOKEN_INVALID') setInvalidLink(true)
    } finally {
      setBusy(false)
      setPassword('')
      setConfirm('')
    }
  }

  if (done) {
    return (
      <AccountCard title="Parolanız değiştirildi">
        <div className="login-alert login-alert--success" role="status">
          <div className="login-alert__row">
            <CheckCircle2 size={18} aria-hidden="true" />
            <p>Yeni parolanızla giriş yapabilirsiniz. Güvenliğiniz için diğer cihazlardaki oturumlarınız kapatıldı; bu cihazlarda açık kalan sayfalar en geç 15 dakika içinde çıkış yapar.</p>
          </div>
        </div>
        <Link to="/login" className="btn btn-primary btn-link login-submit">Giriş yap</Link>
      </AccountCard>
    )
  }

  return (
    <AccountCard title="Yeni parola belirleyin" subtitle="En az 8 karakter. Başka sitelerde kullandığınız bir parolayı seçmeyin.">
      {formError && (
        <div className="login-alert" role="alert">
          <div className="login-alert__row">
            <AlertCircle size={18} aria-hidden="true" />
            <p>{formError}</p>
          </div>
        </div>
      )}
      {invalidLink ? (
        <Link to="/forgot-password" className="btn btn-primary btn-link login-submit">Yeni bağlantı iste</Link>
      ) : (
        <form className="login-form" onSubmit={submit} noValidate>
          <div className="form-field">
            <label htmlFor="reset-password">
              Yeni parola <span className="required" aria-hidden="true">*</span>
            </label>
            <div className="input-with-icon">
              <Lock size={18} aria-hidden="true" />
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_LENGTH}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'reset-password-error' : undefined}
                disabled={busy}
              />
            </div>
            {errors.password && <p id="reset-password-error" className="field-error">{errors.password}</p>}
          </div>
          <div className="form-field">
            <label htmlFor="reset-confirm">
              Yeni parola (tekrar) <span className="required" aria-hidden="true">*</span>
            </label>
            <div className="input-with-icon">
              <Lock size={18} aria-hidden="true" />
              <input
                id="reset-confirm"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_LENGTH}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-invalid={Boolean(errors.confirm)}
                aria-describedby={errors.confirm ? 'reset-confirm-error' : undefined}
                disabled={busy}
              />
            </div>
            {errors.confirm && <p id="reset-confirm-error" className="field-error">{errors.confirm}</p>}
          </div>
          <button type="submit" className="btn btn-primary login-submit" disabled={busy}>
            {busy ? 'Kaydediliyor…' : 'Parolayı değiştir'}
          </button>
        </form>
      )}
      <Link to="/login" className="login-back">
        <ArrowLeft size={16} aria-hidden="true" /> Girişe dön
      </Link>
    </AccountCard>
  )
}
