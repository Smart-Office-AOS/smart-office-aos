// Kişisel › Bildirimler (issue #106) — docs/ui/ekran-icerik-listesi.md 3.5 (h)
// Liste (okundu / okunmadı), tıklayınca ilgili sayfaya gider ve okundu işaretlenir,
// "Tümünü okundu işaretle". Tercihler (NTF-05, P2) sonraki haftalarda.
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CheckCheck } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../../api/notifications'
import { useApiResource } from '../../hooks/useApiResource'
import { announceNotificationsChanged } from '../../hooks/useUnreadNotifications'
import { formatDateTime } from '../../utils/datetime'
import './Portal.css'

export default function NotificationsPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const query = { page, limit, unread: unreadOnly ? 'true' : undefined }
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => listNotifications(query, { signal }),
    JSON.stringify(query),
  )
  const items = data?.data ?? []
  const unreadCount = data?.unreadCount ?? 0

  async function open(item) {
    try {
      if (!item.readAt) {
        await markNotificationRead(item.id)
        announceNotificationsChanged()
      }
    } catch {
      // okundu bilgisi yazılamasa da sayfaya gidilir
    }
    if (item.link) navigate(item.link)
    else reload()
  }

  async function readAll() {
    try {
      const body = await markAllNotificationsRead()
      announceNotificationsChanged()
      toast.success(`${body.data.updated} bildirim okundu olarak işaretlendi.`)
      reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  function renderContent() {
    if (error) return <ErrorState message={error.message} onRetry={reload} />
    if (!data) return <div className="card__body"><LoadingState rows={4} label="Bildirimler yükleniyor…" /></div>
    if (items.length === 0) {
      return unreadOnly
        ? <EmptyState title="Okunmamış bildirim yok" description="Hepsini okumuşsunuz." />
        : <EmptyState title="Henüz bildirim yok" description="Ziyaretçi gelişleri ve talep kararları burada görünür." />
    }
    return (
      <>
        <ul className={`notification-list ${isLoading ? 'is-refreshing' : ''}`}>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`notification ${item.readAt ? '' : 'notification--unread'}`}
                onClick={() => open(item)}
              >
                {!item.readAt && <span className="notification__dot" aria-label="Okunmadı" />}
                <span className="notification__body">
                  <span className="notification__title">{item.title}</span>
                  <span className="notification__text">{item.body}</span>
                </span>
                <time className="notification__time" dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
              </button>
            </li>
          ))}
        </ul>
        <Pagination
          pagination={data.pagination}
          onPageChange={setPage}
          onLimitChange={(value) => {
            setLimit(value)
            setPage(1)
          }}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Bildirimler"
        description={unreadCount > 0 ? `${unreadCount} okunmamış bildiriminiz var.` : 'Tüm bildirimleriniz okundu.'}
        actions={
          <button type="button" className="btn btn-secondary btn-with-icon" onClick={readAll} disabled={unreadCount === 0}>
            <CheckCheck size={18} aria-hidden="true" />
            Tümünü okundu işaretle
          </button>
        }
      />
      <section className="card" aria-label="Bildirim listesi">
        <div className="toolbar">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(event) => {
                setUnreadOnly(event.target.checked)
                setPage(1)
              }}
            />
            <span>Yalnızca okunmamışlar</span>
          </label>
        </div>
        {renderContent()}
      </section>
    </>
  )
}
