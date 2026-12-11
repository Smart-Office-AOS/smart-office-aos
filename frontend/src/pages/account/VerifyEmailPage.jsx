// E-posta doğrulama (issue #146, K22). Sayfa açılınca bağlantı bir kez doğrulanır;
// token adres çubuğundan hemen silinir.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { verifyEmail } from '../../api/auth'
import { LoadingState } from '../../components/PageStates'
import AccountCard from './AccountCard'
import { useTokenFromUrl } from './useTokenFromUrl'

export default function VerifyEmailPage() {
  const token = useTokenFromUrl()
  const started = useRef(false)
  const [result, setResult] = useState(
    token ? null : { ok: false, message: 'Bağlantı eksik. E-postadaki bağlantıyı yeniden açın.' },
  )

  useEffect(() => {
    // StrictMode etkiyi iki kez çalıştırır; tek kullanımlık bağlantı yalnızca bir kez gönderilir.
    if (!token || started.current) return
    started.current = true
    verifyEmail(token)
      .then((body) => setResult({ ok: true, message: body?.message ?? 'E-posta adresiniz doğrulandı.' }))
      .catch((error) => setResult({ ok: false, message: error.message }))
  }, [token])

  return (
    <AccountCard title="E-posta doğrulama">
      {!result ? (
        <LoadingState rows={2} label="Bağlantı doğrulanıyor…" />
      ) : (
        <>
          <div className={`login-alert ${result.ok ? 'login-alert--success' : ''}`} role={result.ok ? 'status' : 'alert'}>
            <div className="login-alert__row">
              {result.ok ? <CheckCircle2 size={18} aria-hidden="true" /> : <AlertCircle size={18} aria-hidden="true" />}
              <div>
                <p>{result.message}</p>
                {!result.ok && (
                  <p className="login-hint">Bağlantının süresi dolduysa yöneticinizden yeni doğrulama bağlantısı isteyin.</p>
                )}
              </div>
            </div>
          </div>
          <Link to="/login" className="btn btn-primary btn-link login-submit">Giriş sayfasına git</Link>
        </>
      )}
    </AccountCard>
  )
}
