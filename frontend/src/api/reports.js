// Dashboard ve raporlar (Hafta 6). Backend: backend/src/routes/reportRoutes.js
import { apiFetch, apiFetchBlob, toQuery } from './client'

// Doluluk ve özet yanıtı { success, data } biçimindedir; ekranlar doğrudan data'yı kullanır.
export const getOccupancy = async (params = {}, { signal } = {}) =>
  (await apiFetch(`/reports/occupancy${toQuery(params)}`, { signal })).data
export const getReportSummary = async (params = {}, { signal } = {}) =>
  (await apiFetch(`/reports/summary${toQuery(params)}`, { signal })).data
// Satırlar: { data, pagination, truncated, range }
export const listReportRows = (type, params = {}, { signal } = {}) => apiFetch(`/reports/${type}${toQuery(params)}`, { signal })
export const downloadReport = (type, params) => apiFetchBlob(`/reports/${type}/export${toQuery(params)}`)
