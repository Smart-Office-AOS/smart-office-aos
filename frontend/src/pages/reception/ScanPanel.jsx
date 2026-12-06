// QR okutma paneli: Giriş/Çıkış seçici + elle kod girişi + sonuç paneli.
// Hem "QR tarama" sayfasında hem de Bugünkü ziyaretler'deki hızlı Giriş/Çıkış penceresinde kullanılır.
//
// El tipi (USB/Bluetooth) QR okuyucular klavye gibi yazıp Enter'a basar; bu yüzden alan
// her taramadan sonra temizlenip yeniden odaklanır, okuyucuyla arka arkaya okutulabilir.
// Kamerayla okuma bu sürümde yok (kütüphane seçimi ekipte, issue #66).

import { useEffect, useId, useRef, useState } from 'react'
import { CircleCheck, CircleX, ScanLine, TriangleAlert } from 'lucide-react'
import { scanQr } from '../../api/reception'
import { displayName } from '../../utils/person'
import { formatRange } from '../../utils/datetime'
import { REJECTIONS, SCAN_TYPES, outcomeFromError, scanTypeLabel } from './scanOutcomes'

export function ScanTypeSelector({ value, onChange, disabled, name }) {
  return (
    <fieldset className="segmented" disabled={disabled}>
      <legend className="visually-hidden">İşlem türü</legend>
      {SCAN_TYPES.map((type) => (
        <label key={type.value} className="segmented__option">
          <input
            type="radio"
            name={name}
            value={type.value}
            checked={value === type.value}
            onChange={() => onChange(type.value)}
          />
          <span>{type.label}</span>
        </label>
      ))}
    </fieldset>
  )
}

function ResultPanel({ result, scanType, onManual }) {
  if (result.kind === 'success') {
    const { visit } = result
    return (
      <div className="scan-result scan-result--success" role="status">
        <CircleCheck size={28} aria-hidden="true" className="scan-result__icon" />
        <div>
          <p className="scan-result__title">{scanType === 'CHECK_IN' ? 'Giriş kaydedildi' : 'Çıkış kaydedildi'}</p>
          <p className="scan-result__name">
            {visit.visitor?.fullName}
            {visit.visitor?.company && <span className="scan-result__muted"> · {visit.visitor.company}</span>}
          </p>
          <p className="scan-result__muted">
            Ev sahibi: {displayName(visit.host)} · {formatRange(visit.scheduledStart, visit.scheduledEnd)}
          </p>
        </div>
      </div>
    )
  }

  if (result.kind === 'rejected') {
    const info = REJECTIONS[result.code]
    return (
      <div className="scan-result scan-result--danger" role="alert">
        <CircleX size={28} aria-hidden="true" className="scan-result__icon" />
        <div className="scan-result__body">
          <p className="scan-result__title">{info.title}</p>
          <p>{info.description}</p>
          <p><strong>Ne yapmalı?</strong> {info.advice}</p>
          <button type="button" className="btn btn-secondary" onClick={onManual}>
            Manuel işlem
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="scan-result scan-result--warning" role="alert">
      <TriangleAlert size={28} aria-hidden="true" className="scan-result__icon" />
      <div>
        <p className="scan-result__title">Tarama tamamlanamadı</p>
        <p>{result.message}</p>
      </div>
    </div>
  )
}

// initialType: başlangıçtaki işlem türü. onManual(scanType): reddedilen sonuçta Manuel işlem.
// onScanned(visit): başarılı taramadan sonra (ör. listeyi yenilemek için).
export default function ScanPanel({ initialType = 'CHECK_IN', onManual, onScanned, autoFocus = true }) {
  const [scanType, setScanType] = useState(initialType)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // { kind: 'success', visit } | { kind: 'rejected', code } | { kind: 'error', message }
  const [result, setResult] = useState(null)
  const [resultType, setResultType] = useState(initialType)
  const inputRef = useRef(null)
  const inputId = useId()
  const radioName = useId()

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    const qr = code.trim()
    if (!qr) {
      setError('QR kodunu okutun ya da elle yazın.')
      inputRef.current?.focus()
      return
    }
    setError('')
    setBusy(true)
    setResultType(scanType)
    try {
      const body = await scanQr({ qr, scanType })
      setResult({ kind: 'success', visit: body.data.visit })
      onScanned?.(body.data.visit)
    } catch (err) {
      setResult(outcomeFromError(err))
    } finally {
      setBusy(false)
      setCode('')
      // Okuyucuyla bir sonraki tarama için alan yeniden hazır olsun.
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  return (
    <div className="scan-panel">
      <form className="scan-panel__form" onSubmit={handleSubmit} noValidate aria-label="QR okut">
        <ScanTypeSelector value={scanType} onChange={setScanType} disabled={busy} name={radioName} />

        <div className="form-field">
          <label htmlFor={inputId}>QR kodu</label>
          <div className="scan-panel__input">
            <ScanLine size={20} aria-hidden="true" />
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="Okuyucuyla okutun ya da kodu yazın"
              value={code}
              onChange={(event) => {
                setCode(event.target.value)
                if (error) setError('')
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${inputId}-error` : undefined}
              disabled={busy}
            />
          </div>
          {error && <p id={`${inputId}-error`} className="field-error">{error}</p>}
        </div>

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Kontrol ediliyor…' : `${scanTypeLabel(scanType)} kaydet`}
        </button>
      </form>

      {result && <ResultPanel result={result} scanType={resultType} onManual={() => onManual?.(resultType)} />}
    </div>
  )
}
