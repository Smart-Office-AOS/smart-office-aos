// Manuel işlem penceresi (issue #66, docs/ui/ekran-icerik-listesi.md 3.3 c):
// QR olmadan giriş/çıkış. Ziyaret seçimi, işlem, zorunlu gerekçe (en az 10 karakter),
// "Kimlik kontrolü yapıldı" onayı. İşlem denetim kaydına (audit log) gerekçesiyle yazılır.
//
// Not: Kimlik kontrolü onayı backend'e gönderilmez (API'de alanı yok); bu pencerede
// işaretlenmeden kayıt yapılamaz.

import { useId, useState } from 'react'
import { Info } from 'lucide-react'
import Modal from '../../components/Modal'
import FormAlert from '../../components/FormAlert'
import { listTodayVisits, manualAction } from '../../api/reception'
import { useApiResource } from '../../hooks/useApiResource'
import { formatRange } from '../../utils/datetime'
import { displayName } from '../../utils/person'
import { ScanTypeSelector } from './ScanPanel'
import { REJECTIONS, scanTypeLabel } from './scanOutcomes'

const MIN_REASON = 10

// İşleme uygun durum: Giriş -> Planlandı, Çıkış -> İçeride
const ELIGIBLE_STATUS = { CHECK_IN: 'PLANNED', CHECK_OUT: 'CHECKED_IN' }

function visitLabel(visit) {
  const company = visit.visitor.company ? ` (${visit.visitor.company})` : ''
  return `${visit.visitor.fullName}${company} · ${formatRange(visit.scheduledStart, visit.scheduledEnd)} · ${displayName(visit.host)}`
}

// visit: önceden seçili ziyaret (listeden açıldıysa); yoksa bugünkü ziyaretlerden seçilir.
export default function ManualActionModal({ visit: presetVisit = null, initialAction = 'CHECK_IN', onClose, onDone }) {
  const [action, setAction] = useState(initialAction)
  const [visitId, setVisitId] = useState(presetVisit?.id ?? '')
  const [reason, setReason] = useState('')
  const [idChecked, setIdChecked] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const radioName = useId()

  const today = useApiResource(
    (signal) => (presetVisit ? Promise.resolve(null) : listTodayVisits({}, { signal })),
    presetVisit ? 'preset' : 'today',
  )
  const options = (today.data?.data?.visits ?? []).filter((item) => item.status === ELIGIBLE_STATUS[action])

  function changeAction(next) {
    setAction(next)
    // Seçili ziyaret yeni işleme uygun değilse seçimi kaldır.
    if (!presetVisit) {
      const selected = today.data?.data?.visits?.find((item) => item.id === visitId)
      if (selected && selected.status !== ELIGIBLE_STATUS[next]) setVisitId('')
    }
    setErrors((previous) => ({ ...previous, visitId: undefined }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setFormError('')
    const nextErrors = {}
    if (!visitId) nextErrors.visitId = 'Ziyaret seçin.'
    if (reason.trim().length < MIN_REASON) nextErrors.reason = `Gerekçe en az ${MIN_REASON} karakter olmalıdır.`
    if (!idChecked) nextErrors.idChecked = 'Kimlik kontrolünü yaptığınızı onaylayın.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setBusy(true)
    try {
      const body = await manualAction({ visitId, action, reason: reason.trim() })
      onDone(body.data.visit, action)
    } catch (error) {
      setFormError(
        error.code && REJECTIONS[error.code]
          ? `${REJECTIONS[error.code].title}. ${REJECTIONS[error.code].description}`
          : error.message || 'Manuel işlem kaydedilemedi.',
      )
      setBusy(false)
    }
  }

  const reasonLength = reason.trim().length

  return (
    <Modal
      title="Manuel işlem"
      description="QR kodu olmadan giriş veya çıkış kaydı."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Vazgeç
          </button>
          <button type="submit" form="manual-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Kaydediliyor…' : `${scanTypeLabel(action)} kaydet`}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="manual-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <span className="form-label">İşlem</span>
          <ScanTypeSelector value={action} onChange={changeAction} disabled={busy} name={radioName} />
        </div>

        <div className="form-field">
          <label htmlFor="manual-visit">
            Ziyaret <span className="required" aria-hidden="true">*</span>
          </label>
          {presetVisit ? (
            <p id="manual-visit" className="form-static">{visitLabel(presetVisit)}</p>
          ) : (
            <select
              id="manual-visit"
              value={visitId}
              onChange={(event) => {
                setVisitId(event.target.value)
                setErrors((previous) => ({ ...previous, visitId: undefined }))
              }}
              aria-invalid={Boolean(errors.visitId)}
              aria-describedby={errors.visitId ? 'manual-visit-error' : undefined}
              disabled={busy || today.isLoading}
            >
              <option value="">
                {today.isLoading
                  ? 'Yükleniyor…'
                  : options.length === 0
                    ? `${scanTypeLabel(action)} için uygun ziyaret yok`
                    : 'Ziyaret seçin'}
              </option>
              {options.map((item) => (
                <option key={item.id} value={item.id}>{visitLabel(item)}</option>
              ))}
            </select>
          )}
          {today.error && <p className="field-error">Bugünkü ziyaretler yüklenemedi: {today.error.message}</p>}
          {errors.visitId && <p id="manual-visit-error" className="field-error">{errors.visitId}</p>}
        </div>

        <div className="form-field">
          <label htmlFor="manual-reason">
            Gerekçe <span className="required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="manual-reason"
            rows={3}
            maxLength={500}
            placeholder="Ör. Ziyaretçinin telefonu kapalı, kimliği kontrol edildi."
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              if (errors.reason) setErrors((previous) => ({ ...previous, reason: undefined }))
            }}
            aria-invalid={Boolean(errors.reason)}
            aria-describedby="manual-reason-hint"
            disabled={busy}
          />
          {errors.reason ? (
            <p id="manual-reason-hint" className="field-error">{errors.reason}</p>
          ) : (
            <p id="manual-reason-hint" className="form-hint">
              En az {MIN_REASON} karakter{reasonLength > 0 && reasonLength < MIN_REASON ? ` (${reasonLength}/${MIN_REASON})` : ''}
            </p>
          )}
        </div>

        <div className="form-field">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={idChecked}
              onChange={(event) => {
                setIdChecked(event.target.checked)
                if (errors.idChecked) setErrors((previous) => ({ ...previous, idChecked: undefined }))
              }}
              aria-invalid={Boolean(errors.idChecked)}
              disabled={busy}
            />
            <span>Kimlik kontrolü yapıldı</span>
          </label>
          {errors.idChecked && <p className="field-error">{errors.idChecked}</p>}
        </div>

        <p className="form-note">
          <Info size={16} aria-hidden="true" />
          Bu işlem denetim kaydına yazılır.
        </p>
      </form>
    </Modal>
  )
}
