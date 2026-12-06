// Resepsiyon API'si (RECEPTION ve ADMIN). Backend: backend/src/routes/receptionRoutes.js
// Reddedilen QR taramalarında ApiError.code alanı: QR_EXPIRED, QR_NOT_YET_VALID, QR_REVOKED,
// QR_USED, QR_INVALID, INVALID_STATE (bkz. pages/reception/scanOutcomes.js).

import { apiFetch, toQuery } from './client'
import { USE_MOCK } from './config'

const mock = () => import('./mockReception')

// Bugünkü (İstanbul günü) ziyaretler, planlanan saate göre artan. params: { search, status }
// -> { data: { visits } }
export async function listTodayVisits(params = {}, { signal } = {}) {
  if (USE_MOCK) return (await mock()).listTodayVisits(params)
  return apiFetch(`/reception/today${toQuery(params)}`, { signal })
}

// scanType: 'CHECK_IN' | 'CHECK_OUT' -> { data: { visit } }
export async function scanQr({ qr, scanType }) {
  if (USE_MOCK) return (await mock()).scanQr({ qr, scanType })
  return apiFetch('/reception/scan', { method: 'POST', body: { qr, scanType } })
}

// QR olmadan giriş/çıkış; gerekçe en az 10 karakter, denetim kaydına yazılır.
export async function manualAction({ visitId, action, reason }) {
  if (USE_MOCK) return (await mock()).manualAction({ visitId, action, reason })
  return apiFetch('/reception/manual', { method: 'POST', body: { visitId, action, reason } })
}

// input: { visitorName, visitorEmail?, visitorPhone?, visitorCompany?, hostId, purpose, immediateCheckIn }
export async function createWalkIn(input) {
  if (USE_MOCK) return (await mock()).createWalkIn(input)
  return apiFetch('/reception/walk-ins', { method: 'POST', body: input })
}

// Ev sahibi araması (aktif çalışanlar, en fazla 20) -> { data: { hosts: [{ id, firstName, lastName, departmentName }] } }
export async function searchHosts(search, { signal } = {}) {
  if (USE_MOCK) return (await mock()).searchHosts(search)
  return apiFetch(`/reception/hosts${toQuery({ search })}`, { signal })
}
