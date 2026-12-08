import { useEffect, useState } from 'react'

// Kiosk boşta kalırsa başa döner (KSK-06): son dokunuştan `timeoutSeconds` sonra onReset.
// Son `warnSeconds` saniyede geri sayım döner (ekranda gösterilir); aksi halde null.
export function useIdleReset(active, onReset, { timeoutSeconds = 60, warnSeconds = 15 } = {}) {
  const [remaining, setRemaining] = useState(null)

  useEffect(() => {
    if (!active) return undefined
    let last = Date.now()
    const touch = () => {
      last = Date.now()
      setRemaining(null)
    }
    const events = ['pointerdown', 'keydown', 'input']
    events.forEach((name) => window.addEventListener(name, touch))
    const timer = setInterval(() => {
      const left = timeoutSeconds - Math.floor((Date.now() - last) / 1000)
      if (left <= 0) {
        setRemaining(null)
        onReset()
      } else {
        setRemaining(left <= warnSeconds ? left : null)
      }
    }, 1000)
    return () => {
      clearInterval(timer)
      events.forEach((name) => window.removeEventListener(name, touch))
      setRemaining(null)
    }
  }, [active, onReset, timeoutSeconds, warnSeconds])

  return remaining
}
