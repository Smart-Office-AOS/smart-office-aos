import { useCallback, useSyncExternalStore } from 'react'

// Ekran genişliği sorgusu: const isPhone = useMediaQuery('(max-width: 899px)')
// Pencere boyutu değişince bileşen yeniden çizilir.
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

// Kabuğun (AppShell.css) telefon/tablet kırılımıyla aynı.
export const COMPACT_QUERY = '(max-width: 899px)'
