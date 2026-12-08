// Kiosk › Devam QR ekranı (issue #100/#104). Girişteki ikinci ekranda çalışır: kısa ömürlü,
// imzalı QR'ı gösterir ve süresi dolmadan yeniler (K9). Çalışan bunu Devamım'dan okutur.
import { useEffect, useState } from 'react'
import { getAttendanceDisplayQr, getKioskKey } from '../../api/kiosk'
import KioskSetup from './KioskSetup'
import './Kiosk.css'

export default function AttendanceDisplayPage() {
  const [hasKey, setHasKey] = useState(Boolean(getKioskKey()))
  const [qr, setQr] = useState(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!hasKey) return undefined
    let timer
    let cancelled = false
    async function load() {
      try {
        const body = await getAttendanceDisplayQr()
        if (cancelled) return
        setQr({ ...body.data, refreshAt: Date.now() + body.data.refreshInSeconds * 1000 })
        setError('')
        timer = setTimeout(load, body.data.refreshInSeconds * 1000)
      } catch (err) {
        if (cancelled) return
        if (err.status === 401) {
          setHasKey(false)
          return
        }
        setError(err.message)
        timer = setTimeout(load, 5000)
      }
    }
    load()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [hasKey])

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])

  if (!hasKey) {
    return (
      <main className="kiosk">
        <div className="kiosk-content"><KioskSetup onReady={() => setHasKey(true)} /></div>
      </main>
    )
  }

  const left = qr ? Math.max(0, Math.ceil((qr.refreshAt - now) / 1000)) : null

  return (
    <main className="kiosk kiosk--display">
      <h1>Personel giriş / çıkış</h1>
      <p className="kiosk-lead">Uygulamada Devamım › QR tara ile bu kodu okutun.</p>
      {qr ? (
        <figure className="kiosk-qr">
          <img className="kiosk-qr__image" alt="Devam QR kodu" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`} />
          <figcaption>
            <code className="kiosk-qr__code">{qr.qr}</code>
            <span className="kiosk-muted">Kod {left} sn sonra yenilenir</span>
          </figcaption>
        </figure>
      ) : (
        <p className="kiosk-muted">{error || 'Kod hazırlanıyor…'}</p>
      )}
      {qr && error && <p className="kiosk-error" role="alert">{error}</p>}
    </main>
  )
}
