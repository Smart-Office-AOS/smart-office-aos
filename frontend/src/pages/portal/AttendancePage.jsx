// Kişisel › Devamım (issue #105) — docs/ui/ekran-icerik-listesi.md 3.5 (d)
// QR tara (giriş ekranındaki yenilenen kod) + konum, kayıt tablosu (tarih, giriş, çıkış,
// süre), satırdan düzeltme talebi, taleplerin durumu. Konum alınamazsa kayıt yine açılır
// ama resepsiyon incelemesine düşer (ATT-02, ATT-06).
import { useCallback, useState } from 'react'
import { CircleCheck, MapPinOff, QrCode, TriangleAlert } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import QrReader from '../../components/QrReader'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { listMyAttendance, listMyCorrections, requestCorrection, scanAttendance } from '../../api/attendance'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime, formatTime, istanbulInputToIso, toIstanbulInput } from '../../utils/datetime'
import { getLocation } from '../../utils/geolocation'
import { LOCATION_MESSAGES, REQUEST_STATUS, formatDateOnly, formatMinutes } from '../../utils/requests'
import './Portal.css'

function RecordStatus({ record }) {
  if (record.reviewStatus === 'PENDING') return <StatusBadge tone="warning">İnceleme bekliyor</StatusBadge>
  if (record.reviewStatus === 'REJECTED') return <StatusBadge tone="danger">Reddedildi</StatusBadge>
  if (record.pendingCorrection) return <StatusBadge tone="info">Düzeltme bekliyor</StatusBadge>
  if (record.isLate) return <StatusBadge tone="warning">Geç</StatusBadge>
  if (!record.checkOutAt) return <StatusBadge tone="success" dot>İçeride</StatusBadge>
  return <StatusBadge tone="neutral">Tamam</StatusBadge>
}

function ScanResult({ result }) {
  const message = LOCATION_MESSAGES[result.locationStatus]
  return (
    <div className={`scan-result ${result.needsReview ? 'scan-result--warning' : 'scan-result--success'}`} role="status">
      {result.needsReview ? <TriangleAlert size={28} aria-hidden="true" /> : <CircleCheck size={28} aria-hidden="true" />}
      <div>
        <p className="scan-result__title">
          {result.action === 'CHECK_IN' ? 'Giriş kaydedildi' : 'Çıkış kaydedildi'} ·{' '}
          {formatTime(result.action === 'CHECK_IN' ? result.record.checkInAt : result.record.checkOutAt)}
        </p>
        {message && <p className="scan-result__muted">{message}</p>}
      </div>
    </div>
  )
}

function CorrectionModal({ record, onClose, onSaved }) {
  const [checkIn, setCheckIn] = useState(toIstanbulInput(new Date(record.checkInAt)))
  const [checkOut, setCheckOut] = useState(record.checkOutAt ? toIstanbulInput(new Date(record.checkOutAt)) : '')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const next = {}
    const checkInAt = istanbulInputToIso(checkIn)
    const checkOutAt = checkOut ? istanbulInputToIso(checkOut) : null
    if (!checkInAt) next.checkIn = 'Giriş saatini girin.'
    if (checkOut && !checkOutAt) next.checkOut = 'Çıkış saati geçersiz.'
    if (checkInAt && checkOutAt && checkOutAt <= checkInAt) next.checkOut = 'Çıkış girişten sonra olmalı.'
    if (reason.trim().length < 10) next.reason = 'Gerekçe en az 10 karakter olmalı.'
    setErrors(next)
    if (Object.keys(next).length) return

    setBusy(true)
    setFormError('')
    try {
      await requestCorrection(record.id, { checkInAt, checkOutAt, reason: reason.trim() })
      onSaved()
    } catch (error) {
      setFormError(error.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Düzeltme talebi"
      description={`${formatDateOnly(record.workDate)} tarihli kayıt. Talebiniz departman yöneticinize gider.`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="correction-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Gönderiliyor…' : 'Talebi gönder'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="correction-form" className="form-grid" onSubmit={submit} noValidate>
        <FormField id="correction-in" label="Giriş" required error={errors.checkIn}>
          <input id="correction-in" type="datetime-local" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
        </FormField>
        <FormField id="correction-out" label="Çıkış" error={errors.checkOut} hint="Boş bırakılırsa çıkış yapılmamış sayılır.">
          <input id="correction-out" type="datetime-local" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
        </FormField>
        <div className="form-field--full">
          <FormField id="correction-reason" label="Gerekçe" required error={errors.reason}>
            <textarea id="correction-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}

export default function AttendancePage() {
  const toast = useToast()
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [scanError, setScanError] = useState('')
  const [correcting, setCorrecting] = useState(null)

  const records = useApiResource((signal) => listMyAttendance({}, { signal }), 'my-attendance')
  const corrections = useApiResource((signal) => listMyCorrections({ signal }), 'my-corrections')

  const handleRead = useCallback(
    async (qr) => {
      setBusy(true)
      setScanError('')
      setResult(null)
      try {
        const location = await getLocation()
        const body = await scanAttendance({ qr, location })
        setResult(body.data)
        setScanning(false)
        records.reload()
      } catch (error) {
        setScanError(error.message)
      } finally {
        setBusy(false)
      }
    },
    [records],
  )

  const open = records.data?.summary?.openRecord
  const list = records.data?.data ?? []

  function renderRecords() {
    if (records.error) return <ErrorState message={records.error.message} onRetry={records.reload} />
    if (!records.data) return <div className="card__body"><LoadingState rows={4} label="Kayıtlar yükleniyor…" /></div>
    if (list.length === 0) {
      return <EmptyState title="Son 30 günde kayıt yok" description="Ofise girişte ekrandaki QR kodu okutun." />
    }
    return (
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Tarih</th>
              <th scope="col">Giriş</th>
              <th scope="col">Çıkış</th>
              <th scope="col">Süre</th>
              <th scope="col">Durum</th>
              <th scope="col"><span className="visually-hidden">Eylemler</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((record) => (
              <tr key={record.id}>
                <td className="cell-nowrap">{formatDateOnly(record.workDate)}</td>
                <td>{formatTime(record.checkInAt)}</td>
                <td>{record.checkOutAt ? formatTime(record.checkOutAt) : <span className="cell-muted">—</span>}</td>
                <td>{formatMinutes(record.workMinutes)}</td>
                <td><RecordStatus record={record} /></td>
                <td className="cell-actions">
                  <button
                    type="button"
                    className="btn btn-text"
                    onClick={() => setCorrecting(record)}
                    disabled={record.pendingCorrection}
                    title={record.pendingCorrection ? 'Bu kayıt için bekleyen bir talebiniz var.' : undefined}
                  >
                    Düzeltme talebi
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  const correctionList = corrections.data?.data ?? []

  return (
    <>
      <PageHeader
        title="Devamım"
        description={
          open
            ? `İçeridesiniz · giriş ${formatTime(open.checkInAt)}. Çıkarken QR kodu tekrar okutun.`
            : 'Ofise giriş ve çıkışta, girişteki ekranda gösterilen QR kodu okutun.'
        }
        actions={
          !scanning && (
            <button type="button" className="btn btn-primary btn-with-icon" onClick={() => { setScanning(true); setResult(null) }}>
              <QrCode size={18} aria-hidden="true" />
              {open ? 'Çıkış için QR tara' : 'Giriş için QR tara'}
            </button>
          )
        }
      />

      {(scanning || result) && (
        <section className="card card__body attendance-scan" aria-label="QR okutma">
          {result && <ScanResult result={result} />}
          {scanning && (
            <>
              <p className="form-hint attendance-scan__hint">
                <MapPinOff size={16} aria-hidden="true" /> Konum izni istenecek. İzin vermezseniz kaydınız resepsiyon
                incelemesine gönderilir.
              </p>
              <FormAlert message={scanError} />
              <QrReader onRead={handleRead} disabled={busy} label="Devam QR kodu" />
              <div>
                <button type="button" className="btn btn-text" onClick={() => setScanning(false)} disabled={busy}>Vazgeç</button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="card" aria-label="Devam kayıtları">
        <div className="card__header">
          <h2 className="card__title">Son 30 gün</h2>
          {records.data && (
            <p className="cell-muted">
              Toplam {formatMinutes(records.data.summary.totalWorkMinutes)} · {records.data.summary.lateDays} gün geç
            </p>
          )}
        </div>
        {renderRecords()}
      </section>

      {correctionList.length > 0 && (
        <section className="card" aria-label="Düzeltme taleplerim">
          <div className="card__header"><h2 className="card__title">Düzeltme taleplerim</h2></div>
          <TruncatedNotice body={corrections.data} hint="En eski talepler listede yok." />
          <ul className="request-list">
            {correctionList.map((item) => (
              <li key={item.id}>
                <div>
                  <p>
                    {formatDateTime(item.requestedCheckInAt)}
                    {item.requestedCheckOutAt && ` – ${formatTime(item.requestedCheckOutAt)}`}
                  </p>
                  <p className="cell-muted">{item.reason}</p>
                  {item.decisionNote && <p className="cell-muted">Yönetici notu: {item.decisionNote}</p>}
                </div>
                <StatusBadge tone={REQUEST_STATUS[item.status].tone}>{REQUEST_STATUS[item.status].label}</StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {correcting && (
        <CorrectionModal
          record={correcting}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null)
            toast.success('Düzeltme talebiniz yöneticinize gönderildi.')
            records.reload()
            corrections.reload()
          }}
        />
      )}
    </>
  )
}
