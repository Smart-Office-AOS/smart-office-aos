// Kargo API'si (Hafta 5). Backend: backend/src/routes/parcelRoutes.js
import { apiFetch, toQuery } from './client'

export const registerParcel = (body) => apiFetch('/parcels', { method: 'POST', body })
export const listParcels = (params = {}, { signal } = {}) => apiFetch(`/parcels${toQuery(params)}`, { signal })
export const listMyParcels = ({ signal } = {}) => apiFetch('/parcels/me', { signal })
export const deliverParcel = (id, body) => apiFetch(`/parcels/${id}/deliver`, { method: 'POST', body })
export const returnParcel = (id, body = {}) => apiFetch(`/parcels/${id}/return`, { method: 'POST', body })
export const cancelParcel = (id, body = {}) => apiFetch(`/parcels/${id}/cancel`, { method: 'POST', body })
