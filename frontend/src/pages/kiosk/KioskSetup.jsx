// Kiosk kurulumu: cihaz anahtarı bir kez girilir, /kiosk/ping ile doğrulanır ve bu
// tarayıcıda saklanır. Anahtar backend'de `npm run kiosk:create` ile üretilir.
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { pingKiosk, setKioskKey } from '../../api/kiosk'

export default function KioskSetup({ message, onReady }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState(message ?? '')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!key.trim()) return
    setBusy(true)
    setError('')
    try {
      const body = await pingKiosk(key.trim())
      setKioskKey(key.trim())
      onReady(body.data.device)
    } catch (err) {
      setError(err.status === 401 ? 'Anahtar geçersiz ya da cihaz pasif.' : err.message)
      setBusy(false)
    }
  }

  return (
    <div className="kiosk-panel kiosk-panel--narrow">
      <KeyRound size={40} aria-hidden="true" className="kiosk-icon" />
      <h1>Kiosk kurulumu</h1>
      <p className="kiosk-muted">Bu ekran yalnızca yetkili personel içindir. Yöneticinizden aldığınız cihaz anahtarını girin.</p>
      <form className="kiosk-form" onSubmit={submit}>
        <label htmlFor="kiosk-key">Cihaz anahtarı</label>
        <input id="kiosk-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
        {error && <p className="kiosk-error" role="alert">{error}</p>}
        <button type="submit" className="kiosk-button kiosk-button--primary" disabled={busy || !key.trim()}>
          {busy ? 'Doğrulanıyor…' : 'Kaydet'}
        </button>
      </form>
    </div>
  )
}
