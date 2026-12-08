// QR okuma: tarayıcı destekliyorsa kamerayla (BarcodeDetector, Android Chrome / Edge),
// desteklemiyorsa ya da kamera izni verilmezse kodu elle yapıştırma / el tipi okuyucu alanı.
// Kamera kütüphanesi seçimi ekipte (issue #66); bu bileşen ek bağımlılık getirmez.
import { useEffect, useId, useRef, useState } from 'react'
import { Camera, ScanLine } from 'lucide-react'

const hasCameraSupport = () =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia)

export default function QrReader({ onRead, disabled = false, label = 'QR kodu', placeholder = 'Kodu okutun ya da yapıştırın', large = false }) {
  const inputId = useId()
  const videoRef = useRef(null)
  const [manual, setManual] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const canUseCamera = hasCameraSupport()

  useEffect(() => {
    if (!cameraOn) return undefined
    let stream
    let stopped = false
    let timer

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stopped) return
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        const tick = async () => {
          if (stopped) return
          try {
            const [code] = await detector.detect(videoRef.current)
            if (code?.rawValue) {
              setCameraOn(false)
              onRead(code.rawValue)
              return
            }
          } catch {
            // kare okunamadı, devam
          }
          timer = setTimeout(tick, 250)
        }
        tick()
      } catch {
        setCameraError('Kamera açılamadı. Kodu aşağıya yapıştırabilirsiniz.')
        setCameraOn(false)
      }
    }
    start()

    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [cameraOn, onRead])

  function submit(event) {
    event.preventDefault()
    const value = manual.trim()
    if (!value) return
    setManual('')
    onRead(value)
  }

  return (
    <div className={`qr-reader ${large ? 'qr-reader--large' : ''}`}>
      {canUseCamera && (
        cameraOn ? (
          <div className="qr-reader__camera">
            <video ref={videoRef} muted playsInline aria-label="Kamera görüntüsü" />
            <button type="button" className="btn btn-secondary" onClick={() => setCameraOn(false)}>Kamerayı kapat</button>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-with-icon qr-reader__camera-button" onClick={() => { setCameraError(''); setCameraOn(true) }} disabled={disabled}>
            <Camera size={20} aria-hidden="true" />
            Kamerayla okut
          </button>
        )
      )}
      {cameraError && <p className="field-error" role="alert">{cameraError}</p>}

      <form className="qr-reader__manual" onSubmit={submit}>
        <label htmlFor={inputId} className={canUseCamera ? 'qr-reader__label' : ''}>
          {canUseCamera ? 'ya da kodu yapıştırın' : label}
        </label>
        <div className="qr-reader__row">
          <input
            id={inputId}
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
          />
          <button type="submit" className="btn btn-secondary btn-with-icon" disabled={disabled || !manual.trim()}>
            <ScanLine size={18} aria-hidden="true" />
            Gönder
          </button>
        </div>
      </form>
    </div>
  )
}
