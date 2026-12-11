// Oda ve masa API'si (Hafta 5). Backend: backend/src/routes/resourceRoutes.js
import { apiFetch, toQuery } from './client'

export const listResources = (params = {}, { signal } = {}) => apiFetch(`/resources${toQuery(params)}`, { signal })
export const createResource = (body) => apiFetch('/resources', { method: 'POST', body })
export const updateResource = (id, body) => apiFetch(`/resources/${id}`, { method: 'PATCH', body })
