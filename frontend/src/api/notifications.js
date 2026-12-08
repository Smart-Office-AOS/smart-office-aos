// Uygulama içi bildirimler (Hafta 4). Backend: backend/src/routes/notificationRoutes.js
import { apiFetch, toQuery } from './client'

export const listNotifications = (params = {}, { signal } = {}) =>
  apiFetch(`/notifications${toQuery(params)}`, { signal })
export const getUnreadCount = ({ signal } = {}) => apiFetch('/notifications/unread-count', { signal })
export const markNotificationRead = (id) => apiFetch(`/notifications/${id}/read`, { method: 'POST' })
export const markAllNotificationsRead = () => apiFetch('/notifications/read-all', { method: 'POST' })
