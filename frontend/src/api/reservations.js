// Rezervasyon API'si (Hafta 5). Backend: backend/src/routes/reservationRoutes.js
import { apiFetch, apiFetchBlob, toQuery } from './client'

export const createReservation = (body) => apiFetch('/reservations', { method: 'POST', body })
export const getReservationCalendar = (params, { signal } = {}) =>
  apiFetch(`/reservations/calendar${toQuery(params)}`, { signal })
export const listMyReservations = (scope = 'upcoming', { signal } = {}) =>
  apiFetch(`/reservations/me${toQuery({ scope })}`, { signal })
export const cancelReservation = (id, body = {}) => apiFetch(`/reservations/${id}/cancel`, { method: 'POST', body })
export const checkInReservation = (id) => apiFetch(`/reservations/${id}/check-in`, { method: 'POST' })
export const downloadReservationIcs = (id) => apiFetchBlob(`/reservations/${id}/ics`)
