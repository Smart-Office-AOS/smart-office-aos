// KVKK veri talepleri (Hafta 7). Backend: backend/src/routes/dataRequestRoutes.js
import { apiFetch, apiFetchBlob, toQuery } from './client'

export const createDataRequest = async (body) => (await apiFetch('/data-requests', { method: 'POST', body })).data
// { data, truncated, limit }: liste 100 kayıtla sınırlıdır (Hafta 9, #172).
export const listMyDataRequests = ({ signal } = {}) => apiFetch('/data-requests/me', { signal })
// { data, pagination, overdue }
export const listDataRequests = (params = {}, { signal } = {}) => apiFetch(`/data-requests${toQuery(params)}`, { signal })
// Onaylanan erişim talebinde yanıtta export (JSON döküm) bulunur.
export const decideDataRequest = async (id, body) =>
  (await apiFetch(`/data-requests/${id}/decide`, { method: 'POST', body })).data
export const downloadDataExport = (id) => apiFetchBlob(`/data-requests/${id}/export`)
export const searchVisitorsForRequest = async (search, { signal } = {}) =>
  (await apiFetch(`/data-requests/visitors${toQuery({ search })}`, { signal })).data
