// Kiosk (issue #104) — giriş tableti. Kullanıcı oturumu yok; cihaz anahtarı (X-Kiosk-Key) ile
// çalışır. Ekranlar: kurulum → karşılama → "Davetim var" (QR sorgu) | "Davetim yok" (kayıt)
// → sonuç. 60 sn dokunulmazsa başa döner ve girilen bilgiler silinir (KSK-06).
import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, QrCode, TriangleAlert, UserPlus } from 'lucide-react'
import QrReader from '../../components/QrReader'
import { getKioskKey, lookupInvitation, pingKiosk, setKioskKey } from '../../api/kiosk'
import { formatTime } from '../../utils/datetime'
import KioskSetup from './KioskSetup'
import WalkInFlow from './WalkInFlow'
import { useIdleReset } from './useIdleReset'
import './Kiosk.css'

function InvitationFlow({ onResult, onCancel, onFatal }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleRead(qr) {
    setBusy(true)
    setError('')
    try {
      const body = await lookupInvitation(qr)
      onResult({ kind: 'invitation', data: body.data })
    } catch (err) {
      if (err.status === 401) return onFatal(err)
      setError(err.message)
      setBusy(false)
    }
    return undefined
  }

  return (
    <div className="kiosk-panel">
      <h1>Davet QR kodunuzu okutun</h1>
      <p className="kiosk-muted">E-postanızdaki QR kodu kameraya gösterin ya da altındaki kodu yazın.</p>
      {error && <p className="kiosk-error" role="alert">{error}</p>}
      <QrReader onRead={handleRead} disabled={busy} label="Davet QR kodu" large />
      <button type="button" className="kiosk-link" onClick={onCancel}>Başa dön</button>
    </div>
  )
}

function Result({ result, onHome }) {
  if (result.kind === 'invitation') {
    const { visitorName, hostName, scheduledStart, scheduledEnd, tooEarly } = result.data
    return (
      <div className="kiosk-panel kiosk-panel--narrow kiosk-result">
        <CircleCheck size={64} aria-hidden="true" className="kiosk-icon kiosk-icon--success" />
        <h1>Hoş geldiniz, {visitorName}</h1>
        <p>
          {hostName} ile {formatTime(scheduledStart)}–{formatTime(scheduledEnd)} arası ziyaretiniz var.
        </p>
        <p className="kiosk-lead">
          {tooEarly ? 'Ziyaret saatinizden önce geldiniz. Lütfen resepsiyona ilerleyin.' : 'Lütfen resepsiyona ilerleyin; girişiniz orada tamamlanacak.'}
        </p>
        <button type="button" className="kiosk-button kiosk-button--primary" onClick={onHome}>Tamam</button>
      </div>
    )
  }
  return (
    <div className="kiosk-panel kiosk-panel--narrow kiosk-result">
      <CircleCheck size={64} aria-hidden="true" className="kiosk-icon kiosk-icon--success" />
      <h1>Kaydınız alındı</h1>
      <p className="kiosk-lead">{result.data.hostName} bilgilendirildi. Lütfen resepsiyona ilerleyin.</p>
      <button type="button" className="kiosk-button kiosk-button--primary" onClick={onHome}>Tamam</button>
    </div>
  )
}

export default function KioskPage() {
  const [device, setDevice] = useState(null)
  const [screen, setScreen] = useState(getKioskKey() ? 'checking' : 'setup')
  const [setupMessage, setSetupMessage] = useState('')
  const [result, setResult] = useState(null)
  // Her başa dönüşte akış bileşenleri sıfırdan kurulur: girilen bilgiler kalmaz.
  const [session, setSession] = useState(0)

  useEffect(() => {
    if (screen !== 'checking') return undefined
    let cancelled = false
    pingKiosk(getKioskKey())
      .then((body) => {
        if (cancelled) return
        setDevice(body.data.device)
        setScreen('welcome')
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) {
          setKioskKey('')
          setSetupMessage('Kayıtlı anahtar artık geçerli değil.')
          setScreen('setup')
        } else {
          setScreen('offline')
        }
      })
    return () => {
      cancelled = true
    }
  }, [screen])

  const goHome = useCallback(() => {
    setResult(null)
    setSession((value) => value + 1)
    setScreen('welcome')
  }, [])

  const onFatal = useCallback(() => {
    setKioskKey('')
    setSetupMessage('Cihaz anahtarı geçersiz ya da cihaz pasife alındı.')
    setScreen('setup')
  }, [])

  const idleActive = ['invitation', 'walk-in', 'result'].includes(screen)
  const remaining = useIdleReset(idleActive, goHome, { timeoutSeconds: screen === 'result' ? 20 : 60 })

  let content
  if (screen === 'setup') {
    content = <KioskSetup message={setupMessage} onReady={(dev) => { setDevice(dev); setScreen('welcome') }} />
  } else if (screen === 'checking') {
    content = <p className="kiosk-muted">Bağlanılıyor…</p>
  } else if (screen === 'offline') {
    content = (
      <div className="kiosk-panel kiosk-panel--narrow kiosk-result">
        <TriangleAlert size={56} aria-hidden="true" className="kiosk-icon kiosk-icon--warning" />
        <h1>Bağlantı kurulamadı</h1>
        <p className="kiosk-lead">Lütfen resepsiyona başvurun.</p>
        <button type="button" className="kiosk-button kiosk-button--primary" onClick={() => setScreen('checking')}>Tekrar dene</button>
      </div>
    )
  } else if (screen === 'invitation') {
    content = <InvitationFlow key={session} onResult={(value) => { setResult(value); setScreen('result') }} onCancel={goHome} onFatal={onFatal} />
  } else if (screen === 'walk-in') {
    content = (
      <WalkInFlow
        key={session}
        onDone={(data) => { setResult({ kind: 'walk-in', data }); setScreen('result') }}
        onCancel={goHome}
        onFatal={onFatal}
      />
    )
  } else if (screen === 'result') {
    content = <Result result={result} onHome={goHome} />
  } else {
    content = (
      <div className="kiosk-welcome">
        <h1>Hoş geldiniz</h1>
        <p className="kiosk-lead">Ziyaretinizi başlatmak için seçim yapın.</p>
        <div className="kiosk-choices">
          <button type="button" className="kiosk-choice" onClick={() => setScreen('invitation')}>
            <QrCode size={56} aria-hidden="true" />
            <strong>Davetim var</strong>
            <span>QR kodumu okutacağım</span>
          </button>
          <button type="button" className="kiosk-choice" onClick={() => setScreen('walk-in')}>
            <UserPlus size={56} aria-hidden="true" />
            <strong>Davetim yok</strong>
            <span>Kayıt oluşturacağım</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <main className="kiosk">
      <header className="kiosk-header">
        <span className="kiosk-brand">Smart Office</span>
        {device && <span className="kiosk-muted">{device.name}</span>}
      </header>
      <div className="kiosk-content">{content}</div>
      {remaining !== null && (
        <div className="kiosk-idle" role="status">
          {remaining} saniye içinde başa dönülecek. Devam etmek için ekrana dokunun.
        </div>
      )}
    </main>
  )
}
