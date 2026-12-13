// Kişisel › KVKK taleplerim (issue #146, PRV-04, K24)
// Kendi talepleri (ve resepsiyon/yönetici için açtığı ziyaretçi talepleri), yeni talep,
// onaylanmış erişim talebinde veri dökümünü indirme.
import { useState } from 'react'
import { Download, Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, LoadingState, TruncatedNotice } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import { downloadDataExport, listMyDataRequests } from '../../api/dataRequests'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime } from '../../utils/datetime'
import { saveBlob } from '../../utils/download'
import { REQUEST_STATUS } from '../../utils/requests'
import DataRequestFormModal from './DataRequestFormModal'
import { dataRequestTypeLabel, exportFileName } from './dataRequestLabels'
import '../portal/Portal.css'

export default function MyDataRequestsPage() {
  const toast = useToast()
  const { user } = useAuth()
  const [creating, setCreating] = useState(false)
  const [downloading, setDownloading] = useState(null)
  const requests = useApiResource((signal) => listMyDataRequests({ signal }), 'my-data-requests')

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

  function renderList() {
    if (requests.error) return <ErrorState message={requests.error.message} onRetry={requests.reload} />
    if (!requests.data) return <div className="card__body"><LoadingState rows={3} label="Talepler yükleniyor…" /></div>
    const list = requests.data.data
    if (list.length === 0) {
      return <EmptyState title="Henüz KVKK talebiniz yok" description="Verilerinize erişmek, düzeltmek ya da silinmesini istemek için yeni talep oluşturun." />
    }
    return (
      <ul className="request-list">
        {list.map((request) => {
          const status = REQUEST_STATUS[request.status]
          const isMine = request.subjectType === 'EMPLOYEE' && request.userId === user?.id
          return (
            <li key={request.id}>
              <div>
                <p className="request-list__title">
                  {dataRequestTypeLabel(request.type)} talebi
                  {!isMine && ` · ${request.subjectName ?? 'Ziyaretçi'} adına`}
                </p>
                <p>{request.description}</p>
                {request.decisionNote && <p className="cell-muted">Yönetici notu: {request.decisionNote}</p>}
                <p className="cell-muted">
                  Gönderildi: {formatDateTime(request.createdAt)}
                  {request.status === 'PENDING' && ` · Son karar tarihi: ${formatDateTime(request.dueAt)}`}
                </p>
              </div>
              <div className="request-list__side">
                <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                {isMine && request.type === 'ACCESS' && request.status === 'APPROVED' && (
                  <button
                    type="button"
                    className="btn btn-small btn-secondary btn-with-icon"
                    onClick={() => download(request)}
                    disabled={downloading === request.id}
                  >
                    <Download size={16} aria-hidden="true" /> {downloading === request.id ? 'İndiriliyor…' : 'Verilerimi indir'}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <PageHeader
        title="KVKK taleplerim"
        description="Kişisel verilerinize erişim, düzeltme ya da silme talebi oluşturun."
        actions={
          <button type="button" className="btn btn-primary btn-with-icon" onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden="true" /> Yeni talep
          </button>
        }
      />
      <section className="card" aria-label="KVKK talepleri"><TruncatedNotice body={requests.data} hint="En eski talepler listede yok." />{renderList()}</section>
      {creating && (
        <DataRequestFormModal
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            toast.success('Talebiniz yöneticiye gönderildi.')
            requests.reload()
          }}
        />
      )}
    </>
  )
}
