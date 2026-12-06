// Ziyaret / davet API'si. Backend: backend/src/routes/visitRoutes.js
// Görünürlük backend'de: EMPLOYEE yalnızca kendi davetlerini, DEPT_MANAGER departmanınınkileri,
// ADMIN ve RECEPTION tümünü görür. Ev sahibi her zaman giriş yapan kullanıcıdır (hostId sunucuda atanır).

import { apiFetch, toQuery } from './client'
import { USE_MOCK } from './config'

const mock = () => import('./mockVisits')

// params: { page, limit, search, status, from, to } -> { data, pagination }
export async function listVisits(params = {}, { signal } = {}) {
  if (USE_MOCK) return (await mock()).listVisits(params)
  return apiFetch(`/visits${toQuery(params)}`, { signal })
}

// input: { visitorName, visitorEmail, visitorPhone, visitorCompany, purpose, scheduledStart, scheduledEnd }
// hostId backend şemasında zorunlu ama yok sayılır; istemci yine de kendi id'sini gönderir.
export async function createVisit(input) {
  if (USE_MOCK) return (await mock()).createVisit(input)
  return apiFetch('/visits', { method: 'POST', body: input })
}

// Yalnızca PLANNED ziyaret iptal edilir; QR kodları geçersiz olur.
export async function cancelVisit(id) {
  if (USE_MOCK) return (await mock()).cancelVisit(id)
  return apiFetch(`/visits/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}

// Daveti yeniden gönderir; eski QR kodları geçersiz olur, yenileri e-postayla gider.
export async function resendInvitation(id) {
  if (USE_MOCK) return (await mock()).resendInvitation(id)
  return apiFetch(`/visits/${encodeURIComponent(id)}/resend`, { method: 'POST' })
}
