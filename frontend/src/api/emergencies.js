// Acil durum ve tahliye takibi (Hafta 7). Backend: backend/src/routes/emergencyRoutes.js
import { apiFetch, apiFetchBlob, toQuery } from './client'

// Açık olay; yoksa null
export const getActiveEmergency = async ({ signal } = {}) => (await apiFetch('/emergencies/active', { signal })).data
export const startEmergency = async (body = {}) => (await apiFetch('/emergencies', { method: 'POST', body })).data
export const markEmergencyPerson = async (eventId, personId, status) =>
  (await apiFetch(`/emergencies/${eventId}/people/${personId}`, { method: 'PATCH', body: { status } })).data
export const endEmergency = async (eventId, body = {}) =>
  (await apiFetch(`/emergencies/${eventId}/end`, { method: 'POST', body })).data
// Geçmiş: { data, pagination }
export const listEmergencies = (params = {}, { signal } = {}) => apiFetch(`/emergencies${toQuery(params)}`, { signal })
export const downloadEmergencyReport = (eventId) => apiFetchBlob(`/emergencies/${eventId}/report`)
