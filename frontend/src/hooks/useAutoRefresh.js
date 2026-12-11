import { useEffect, useRef } from 'react'

// Ekranı belirli aralıkla tazeler (Hafta 6, genel bakış ve doluluk kartı).
// Sekme gizliyken istek atılmaz; sekmeye dönülünce hemen tazelenir.
export function useAutoRefresh(refresh, intervalMs) {
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'hidden') refreshRef.current()
    }
    const timer = setInterval(tick, intervalMs)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshRef.current()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
}
