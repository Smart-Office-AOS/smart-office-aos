// Acil durum sürerken ADMIN ve RECEPTION'a her sayfada görünen uyarı şeridi (issue #145).
// Acil durum ekranının kendisinde gösterilmez. Durum 15 saniyede bir sorgulanır.
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Siren } from 'lucide-react'
import { getActiveEmergency } from '../api/emergencies'
import { USE_MOCK } from '../api/config'
import { formatTime } from '../utils/datetime'
import '../pages/emergency/Emergency.css'

const POLL_MS = 15 * 1000

export default function EmergencyBanner({ roles = [] }) {
  const location = useLocation()
  const [event, setEvent] = useState(null)
  const isAdmin = roles.includes('ADMIN')
  const enabled = !USE_MOCK && (isAdmin || roles.includes('RECEPTION'))

  useEffect(() => {
    if (!enabled) return undefined
    let cancelled = false
    const load = () => {
      if (document.visibilityState === 'hidden') return
      getActiveEmergency()
        .then((active) => {
          if (!cancelled) setEvent(active)
        })
        .catch(() => {}) // şerit bilgi amaçlı; hata sayfayı bozmasın
    }
    load()
    const timer = setInterval(load, POLL_MS)
    document.addEventListener('visibilitychange', load)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [enabled])

  const target = isAdmin ? '/admin/emergency' : '/reception/emergency'
  if (!enabled || !event || location.pathname.endsWith('/emergency')) return null

  return (
    <div className="emergency-banner" role="alert">
      <p>
        <Siren size={20} aria-hidden="true" />
        Acil durum sürüyor (başlangıç {formatTime(event.startedAt)}). Doğrulanmayan kişi: {event.counts.UNVERIFIED}
      </p>
      <Link to={target}>Kişi listesini aç</Link>
    </div>
  )
}
