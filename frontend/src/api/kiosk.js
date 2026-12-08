// Kiosk API'si (Hafta 4). Kullanıcı oturumu yoktur: her istek cihaz anahtarını
// X-Kiosk-Key başlığıyla gönderir. Anahtar kurulum ekranında bir kez girilir ve bu
// tarayıcıda saklanır; geliştirmede VITE_KIOSK_KEY kullanılabilir.
import { ApiError } from './client'
import { API_BASE } from './config'

const STORAGE_KEY = 'aos.kioskKey'

export function getKioskKey() {
  try {
    return localStorage.getItem(STORAGE_KEY) || import.meta.env.VITE_KIOSK_KEY || ''
  } catch {
    return import.meta.env.VITE_KIOSK_KEY || ''
  }
}

export function setKioskKey(key) {
  if (key) localStorage.setItem(STORAGE_KEY, key)
  else localStorage.removeItem(STORAGE_KEY)
}

const MESSAGES = {
  0: 'Bağlantı kurulamadı. Lütfen resepsiyona başvurun.',
  401: 'Kiosk cihazı tanınmadı.',
  429: 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.',
}

export async function kioskFetch(path, { method = 'GET', body, key = getKioskKey(), signal } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        'X-Kiosk-Key': key,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(MESSAGES[0], { status: 0 })
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // gövdesiz yanıt
  }
  if (!response.ok) {
    throw new ApiError(data?.message || MESSAGES[response.status] || 'Bir sorun oluştu. Lütfen resepsiyona başvurun.', {
      status: response.status,
      code: data?.code,
    })
  }
  return data
}

export const pingKiosk = (key) => kioskFetch('/kiosk/ping', { key })
export const getNotices = () => kioskFetch('/kiosk/notices')
export const searchKioskHosts = (search, { signal } = {}) =>
  kioskFetch(`/kiosk/hosts?search=${encodeURIComponent(search)}`, { signal })
export const createKioskWalkIn = (body) => kioskFetch('/kiosk/walk-ins', { method: 'POST', body })
export const lookupInvitation = (qr) => kioskFetch('/kiosk/invitations/lookup', { method: 'POST', body: { qr } })
export const getAttendanceDisplayQr = () => kioskFetch('/attendance/display-qr')
