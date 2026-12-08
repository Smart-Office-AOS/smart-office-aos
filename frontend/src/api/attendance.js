// Çalışan devamı API'si (Hafta 4). Backend: backend/src/routes/attendanceRoutes.js
// Mock modu yok: bu ekranlar backend'le çalışır.
import { apiFetch, toQuery } from './client'

export const scanAttendance = ({ qr, location }) =>
  apiFetch('/attendance/scan', { method: 'POST', body: { qr, location } })

export const listMyAttendance = (params = {}, { signal } = {}) =>
  apiFetch(`/attendance/me${toQuery(params)}`, { signal })

export const listAttendance = (params = {}, { signal } = {}) =>
  apiFetch(`/attendance${toQuery(params)}`, { signal })

export const listAttendanceReviews = ({ signal } = {}) => apiFetch('/attendance/reviews', { signal })

export const reviewAttendance = (id, { decision, note }) =>
  apiFetch(`/attendance/${id}/review`, { method: 'POST', body: { decision, note } })

export const requestCorrection = (recordId, body) =>
  apiFetch(`/attendance/${recordId}/corrections`, { method: 'POST', body })

export const listMyCorrections = ({ signal } = {}) => apiFetch('/attendance/corrections/me', { signal })

export const listCorrections = (params = {}, { signal } = {}) =>
  apiFetch(`/attendance/corrections${toQuery(params)}`, { signal })

export const decideCorrection = (id, { decision, note }) =>
  apiFetch(`/attendance/corrections/${id}/decision`, { method: 'POST', body: { decision, note } })
