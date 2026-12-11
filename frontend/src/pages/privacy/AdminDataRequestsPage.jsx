// Yönetim › KVKK talepleri (issue #146, PRV-04, K24)
// Bekleyen talepler son karar tarihine göre; geciken talepler vurgulanır. Onay/ret penceresi,
// erişim onayında veri dökümü indirme.
import { useState } from 'react'
import { AlertTriangle, Download } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import Pagination from '../../components/Pagination'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { decideDataRequest, downloadDataExport, listDataRequests } from '../../api/dataRequests'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime } from '../../utils/datetime'
import { saveBlob } from '../../utils/download'
import { REQUEST_STATUS } from '../../utils/requests'
import { DATA_REQUEST_TYPES, dataRequestTypeLabel, exportFileName } from './dataRequestLabels'
import './Privacy.css'

const STATUS_FILTERS = [
  { value: 'PENDING', label: 'Bekleyenler' },
  { value: 'APPROVED', label: 'Onaylananlar' },
  { value: 'REJECTED', label: 'Reddedilenler' },
  { value: '', label: 'Tümü' },
]

function consequence(request) {
  if (request.type === 'ACCESS') return 'Onaylarsanız kişinin verisi JSON dosyası olarak hazırlanır; kişi de kendi ekranından indirebilir.'
  if (request.type === 'RECTIFICATION') return 'Düzeltmeyi Kullanıcılar ekranından ya da ilgili kayıttan yapın, sonra yaptığınızı not olarak yazıp onaylayın.'
  if (request.subjectType === 'VISITOR') return 'Onaylarsanız ziyaretçinin adı, e-postası ve telefonu anonimleştirilir. Ziyaret kayıtları ve denetim izi kalır. Geri alınamaz.'
  return 'Onaylarsanız çalışanın adı, e-postası ve telefonu anonimleştirilir; oturumları ve bildirimleri silinir. Hesap önce pasife alınmış olmalı. Geri alınamaz.'
}

function DecisionModal({ request, onClose, onDecided }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(null) // 'APPROVED' | 'REJECTED'

  async function decide(decision) {
    const needsNote = decision === 'REJECTED' || request.type === 'RECTIFICATION'
    if (needsNote && !note.trim()) {
      setError(decision === 'REJECTED' ? 'Ret için gerekçe yazın.' : 'Yaptığınız düzeltmeyi not olarak yazın.')
      return
    }
    setError('')
    setFormError('')
    setBusy(decision)
    try {
      const result = await decideDataRequest(request.id, { decision, note: note.trim() || undefined })
      onDecided(result, decision)
    } catch (err) {
      setFormError(err.message)
      setBusy(null)
    }
  }

  return (
    <Modal
      title={`${dataRequestTypeLabel(request.type)} talebi`}
      description={`${request.subjectName ?? '—'} · ${request.subjectType === 'VISITOR' ? 'Ziyaretçi' : 'Çalışan'} · Açan: ${request.createdBy ?? '—'}`}
      onClose={onClose}
      busy={Boolean(busy)}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={Boolean(busy)}>Vazgeç</button>
          <button type="button" className="btn btn-danger" onClick={() => decide('REJECTED')} disabled={Boolean(busy)}>
            {busy === 'REJECTED' ? 'Kaydediliyor…' : 'Reddet'}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => decide('APPROVED')} disabled={Boolean(busy)}>
            {busy === 'APPROVED' ? 'Kaydediliyor…' : 'Onayla'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <p className="privacy-description">{request.description}</p>
      <p className={`privacy-consequence ${request.type === 'ERASURE' ? 'privacy-consequence--danger' : ''}`}>
        {request.type === 'ERASURE' && <AlertTriangle size={16} aria-hidden="true" />} {consequence(request)}
      </p>
      <FormField
        id="data-request-note"
        label="Not"
        error={error}
        hint={request.type === 'RECTIFICATION' ? 'Onaylarken ve reddederken zorunlu. Talep sahibi bu notu görür.' : 'Reddederken zorunlu. Talep sahibi bu notu görür.'}
      >
        <textarea id="data-request-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
    </Modal>
  )
}

export default function AdminDataRequestsPage() {
  const toast = useToast()
  const [status, setStatus] = useState('PENDING')
  const [type, setType] = useState('')
  const [page, setPage] = useState(1)
  const [deciding, setDeciding] = useState(null)
  const [downloading, setDownloading] = useState(null)

  const query = { status: status || undefined, type: type || undefined, page, limit: 20 }
  const requests = useApiResource((signal) => listDataRequests(query, { signal }), JSON.stringify(query))

  async function download(request) {
    setDownloading(request.id)
    try {
      saveBlob(await downloadDataExport(request.id), exportFileName(request))
    } catch (error) {
      toast.error(error.message)
    } finally {
      setDownloading(null)
    }
  }

  function decided(result, decision) {
    setDeciding(null)
    requests.reload()
    if (decision === 'REJECTED') toast.success('Talep reddedildi; talep sahibine bildirildi.')
    else if (result.export) {
      saveBlob(new Blob([JSON.stringify(result.export, null, 2)], { type: 'application/json' }), exportFileName(result))
      toast.success('Talep onaylandı; veri dökümü indirildi.')
    } else toast.success('Talep onaylandı; talep sahibine bildirildi.')
  }

  function renderList() {
    if (requests.error) return <ErrorState message={requests.error.message} onRetry={requests.reload} />
    if (!requests.data) return <div className="card__body"><LoadingState rows={4} label="Talepler yükleniyor…" /></div>
    const list = requests.data.data
    if (list.length === 0) {
      return status === 'PENDING' && !type
        ? <EmptyState title="Bekleyen KVKK talebi yok" description="Yeni talepler geldiğinde bildirim alırsınız." />
        : <EmptyState title="Eşleşen talep yok" description="Durum ya da tür filtresini değiştirin." />
    }
    return (
      <>
        <div className="table-wrap">
          <table className={`data-table ${requests.isLoading ? 'is-refreshing' : ''}`} aria-busy={requests.isLoading}>
            <thead>
              <tr>
                <th scope="col">Kişi</th>
                <th scope="col">Tür</th>
                <th scope="col">Açıklama</th>
                <th scope="col">Son tarih</th>
                <th scope="col">Durum</th>
                <th scope="col"><span className="visually-hidden">Eylemler</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map((request) => {
                const info = REQUEST_STATUS[request.status]
                return (
                  <tr key={request.id}>
                    <td>
                      {request.subjectName ?? '—'}
                      <div className="cell-muted">
                        {request.subjectType === 'VISITOR' ? `Ziyaretçi${request.subjectCompany ? ` · ${request.subjectCompany}` : ''}` : 'Çalışan'}
                      </div>
                    </td>
                    <td>{dataRequestTypeLabel(request.type)}</td>
                    <td className="privacy-cell-text">
                      {request.description}
                      {request.decisionNote && <div className="cell-muted">Not: {request.decisionNote}</div>}
                    </td>
                    <td className="cell-nowrap">
                      {formatDateTime(request.dueAt)}
                      {request.overdue && <div><StatusBadge tone="danger">Gecikti</StatusBadge></div>}
                    </td>
                    <td>
                      <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
                      {request.decidedBy && <div className="cell-muted">{request.decidedBy}</div>}
                    </td>
                    <td className="cell-actions">
                      {request.status === 'PENDING' && (
                        <button type="button" className="btn btn-small btn-primary" onClick={() => setDeciding(request)}>
                          Karar ver
                        </button>
                      )}
                      {request.status === 'APPROVED' && request.type === 'ACCESS' && (
                        <button
                          type="button"
                          className="btn btn-small btn-secondary btn-with-icon"
                          onClick={() => download(request)}
                          disabled={downloading === request.id}
                        >
                          <Download size={16} aria-hidden="true" /> Döküm
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination pagination={requests.data.pagination} onPageChange={setPage} />
      </>
    )
  }

  const overdue = requests.data?.overdue ?? 0

  return (
    <>
      <PageHeader title="KVKK talepleri" description="Erişim, düzeltme ve silme taleplerine talepten itibaren 30 gün içinde karar verin." />
      {overdue > 0 && (
        <div className="privacy-overdue" role="alert">
          <AlertTriangle size={18} aria-hidden="true" /> Son karar tarihi geçmiş {overdue} talep var.
        </div>
      )}
      <section className="card" aria-label="KVKK talepleri">
        <div className="toolbar">
          <label>
            <span className="visually-hidden">Durum</span>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
              {STATUS_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Tür</span>
            <select value={type} onChange={(e) => { setType(e.target.value); setPage(1) }}>
              <option value="">Tüm türler</option>
              {DATA_REQUEST_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
        {renderList()}
      </section>
      {deciding && <DecisionModal request={deciding} onClose={() => setDeciding(null)} onDecided={decided} />}
    </>
  )
}
