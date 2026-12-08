import { useEffect, useState } from 'react'
import { getUnreadCount } from '../api/notifications'
import { USE_MOCK } from '../api/config'

// Okunmamış bildirim sayısı (üst çubuktaki rozet). Anlık iletim henüz yok (K11):
// periyodik sorgulanır, sekme görünür olunca ve bildirim sayfası değişiklik yapınca yenilenir.
const POLL_MS = 60 * 1000
export const NOTIFICATIONS_CHANGED = 'aos:notifications-changed'

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED))
}

export function useUnreadNotifications(enabled = true) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!enabled || USE_MOCK) return undefined
    let cancelled = false
    const load = () => {
      getUnreadCount()
        .then((body) => {
          if (!cancelled) setCount(body?.data?.count ?? 0)
        })
        .catch(() => {}) // rozet yalnızca bilgi amaçlı; hata ekranı bozmasın
    }
    load()
    const timer = setInterval(load, POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(NOTIFICATIONS_CHANGED, load)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(NOTIFICATIONS_CHANGED, load)
    }
  }, [enabled])

  return count
}
