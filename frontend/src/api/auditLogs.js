// Audit log API'si (yalnızca ADMIN). Backend: backend/src/routes/auditLogRoutes.js
// Yanıt: { data: [{ id, action, entityType, entityId, metadata, ipAddress, createdAt, actor }], pagination }

import { apiFetch, toQuery } from './client'
import { USE_MOCK } from './config'

const mock = () => import('./mockAdmin')

// params: page, limit, actorId, action, entityType, entityId, from, to (UTC ISO)
export async function listAuditLogs(params = {}, { signal } = {}) {
  if (USE_MOCK) return (await mock()).listAuditLogs(params)
  return apiFetch(`/audit-logs${toQuery(params)}`, { signal })
}
