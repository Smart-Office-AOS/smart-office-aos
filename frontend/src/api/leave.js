// İzin talepleri API'si (Hafta 4). Backend: backend/src/routes/leaveRoutes.js
import { apiFetch, toQuery } from './client'

export const createLeaveRequest = (body) => apiFetch('/leave-requests', { method: 'POST', body })
export const listMyLeaveRequests = ({ signal } = {}) => apiFetch('/leave-requests/me', { signal })
export const listLeaveRequests = (params = {}, { signal } = {}) =>
  apiFetch(`/leave-requests${toQuery(params)}`, { signal })
export const decideLeaveRequest = (id, { decision, note }) =>
  apiFetch(`/leave-requests/${id}/decision`, { method: 'POST', body: { decision, note } })
export const cancelLeaveRequest = (id) => apiFetch(`/leave-requests/${id}/cancel`, { method: 'POST' })
