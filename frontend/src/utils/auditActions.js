// Audit log eylemlerinin Türkçe etiketleri ve tablo için kısa açıklama.
// Eylem listesi: backend/src/services/auditService.js (AUDIT_ACTIONS).

export const AUDIT_ACTION_LABELS = {
  USER_CREATED: 'Kullanıcı oluşturuldu',
  USER_UPDATED: 'Kullanıcı güncellendi',
  USER_STATUS_CHANGED: 'Kullanıcı durumu değişti',
  USER_ROLES_CHANGED: 'Kullanıcı rolleri değişti',
  DEPARTMENT_CREATED: 'Departman oluşturuldu',
  DEPARTMENT_UPDATED: 'Departman güncellendi',
  DEPARTMENT_MANAGER_CHANGED: 'Departman yöneticisi değişti',
  VISIT_CREATED: 'Davet oluşturuldu',
  VISIT_CANCELLED: 'Davet iptal edildi',
  VISIT_RESENT: 'Davet yeniden gönderildi',
  CHECK_IN: 'QR ile giriş',
  CHECK_OUT: 'QR ile çıkış',
  MANUAL_OVERRIDE: 'Manuel işlem',
  WALK_IN_CREATED: 'Davetsiz kayıt',
  KIOSK_WALK_IN_CREATED: 'Kiosk kaydı',
  ATTENDANCE_REVIEWED: 'Devam kaydı incelendi',
  ATTENDANCE_CORRECTION_DECIDED: 'Devam düzeltmesi karara bağlandı',
  LEAVE_DECIDED: 'İzin talebi karara bağlandı',
  PARCEL_REGISTERED: 'Kargo kaydedildi',
  PARCEL_DELIVERED: 'Kargo teslim edildi',
  PARCEL_RETURNED: 'Kargo iade edildi',
  PARCEL_CANCELLED: 'Kargo kaydı iptal edildi',
  RESOURCE_CREATED: 'Oda/masa eklendi',
  RESOURCE_UPDATED: 'Oda/masa güncellendi',
  RESERVATION_CANCELLED: 'Rezervasyon iptal edildi',
  RESERVATION_AUTO_CANCELLED: 'Rezervasyon otomatik iptal edildi',
  REPORT_EXPORTED: 'Rapor dışa aktarıldı',
  EMERGENCY_STARTED: 'Acil durum başlatıldı',
  EMERGENCY_PERSON_MARKED: 'Tahliye durumu işaretlendi',
  EMERGENCY_ENDED: 'Acil durum sonlandırıldı',
  PASSWORD_RESET: 'Parola sıfırlandı',
  EMAIL_VERIFIED: 'E-posta doğrulandı',
  VERIFICATION_SENT: 'Doğrulama e-postası gönderildi',
  DATA_REQUEST_CREATED: 'KVKK talebi oluşturuldu',
  DATA_REQUEST_DECIDED: 'KVKK talebi karara bağlandı',
  RETENTION_APPLIED: 'Saklama süresi uygulandı',
}

export const ENTITY_TYPE_LABELS = {
  USER: 'Kullanıcı',
  DEPARTMENT: 'Departman',
  VISIT: 'Ziyaret',
  VISITOR: 'Ziyaretçi',
  QR_TOKEN: 'QR kodu',
  ATTENDANCE: 'Devam kaydı',
  ATTENDANCE_CORRECTION: 'Devam düzeltmesi',
  LEAVE_REQUEST: 'İzin talebi',
  PARCEL: 'Kargo',
  RESOURCE: 'Oda/masa',
  RESERVATION: 'Rezervasyon',
  REPORT: 'Rapor',
  EMERGENCY: 'Acil durum',
  DATA_REQUEST: 'KVKK talebi',
  RETENTION: 'Saklama',
}

const STATUS_LABELS = {
  ACTIVE: 'Aktif',
  INACTIVE: 'Pasif',
  PLANNED: 'Planlandı',
  CHECKED_IN: 'İçeride',
  CHECKED_OUT: 'Ayrıldı',
  CANCELLED: 'İptal',
  EXPIRED: 'Süresi doldu',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
  UNVERIFIED: 'Doğrulanmadı',
  CHECKED: 'Kontrol edildi',
  EVACUATED: 'Tahliye edildi',
}

// Hafta 7: doğrulama e-postası gerekçeleri ve KVKK talep türleri
const VERIFICATION_REASON_LABELS = { USER_CREATED: 'Yeni hesap', EMAIL_CHANGED: 'E-posta değişti', RESENT: 'Yeniden gönderildi' }
const DATA_REQUEST_TYPE_LABELS = { ACCESS: 'Erişim', RECTIFICATION: 'Düzeltme', ERASURE: 'Silme' }
const SUBJECT_TYPE_LABELS = { EMPLOYEE: 'Çalışan', VISITOR: 'Ziyaretçi' }

const SCAN_TYPE_LABELS = { CHECK_IN: 'Giriş', CHECK_OUT: 'Çıkış' }

// Metadata alan adlarının ayrıntı panelindeki karşılıkları.
export const METADATA_LABELS = {
  reason: 'Gerekçe',
  scanType: 'İşlem',
  previousStatus: 'Önceki durum',
  newStatus: 'Yeni durum',
  status: 'Durum',
  from: 'Önceki',
  to: 'Yeni',
  roles: 'Roller',
  previousRoles: 'Önceki roller',
  immediateCheckIn: 'Doğrudan giriş',
  resendCount: 'Gönderim sayısı',
  scheduledStart: 'Başlangıç',
  scheduledEnd: 'Bitiş',
  fields: 'Değişen alanlar',
  qrTokenId: 'QR kodu',
  decision: 'Karar',
  type: 'Tür',
  startDate: 'İzin başlangıcı',
  endDate: 'İzin bitişi',
  kioskName: 'Kiosk',
  recipientId: 'Alıcı',
  carrier: 'Kargo firması',
  userId: 'Kişi',
  resourceId: 'Oda/masa',
  startAt: 'Başlangıç',
  graceMinutes: 'Bekleme süresi (dk)',
  name: 'Ad',
  capacity: 'Kapasite',
  changes: 'Değişiklikler',
  format: 'Biçim',
  departmentId: 'Departman',
  rows: 'Satır sayısı',
  personId: 'Kişi kaydı',
  subjectType: 'Talep sahibi',
  anonymized: 'Anonimleştirildi',
  exported: 'Döküm verildi',
  revokedSessions: 'Kapatılan oturum',
  employees: 'Çalışan',
  visitors: 'Ziyaretçi',
  total: 'Toplam',
  UNVERIFIED: 'Doğrulanmadı',
  CHECKED: 'Kontrol edildi',
  EVACUATED: 'Tahliye edildi',
  loginAttempts: 'Silinen giriş denemesi',
  notifications: 'Silinen bildirim',
  sessions: 'Silinen oturum',
  accountTokens: 'Silinen hesap bağlantısı',
  days: 'Saklama süreleri (gün)',
}

// Rapor dışa aktarma kaydında from/to "önceki/yeni" değil, rapor aralığıdır (Hafta 6).
const REPORT_METADATA_LABELS = { type: 'Rapor', from: 'Aralık başlangıcı', to: 'Aralık bitişi' }
const REPORT_TYPE_LABELS = {
  visits: 'Ziyaret',
  attendance: 'Devam',
  parcels: 'Kargo',
  reservations: 'Rezervasyon',
  emergency: 'Acil durum',
  'data-access': 'KVKK veri dökümü',
}
const REPORT_FORMAT_LABELS = { xlsx: 'Excel', pdf: 'PDF', json: 'JSON' }

export function metadataLabel(action, key) {
  if (action === 'REPORT_EXPORTED' && REPORT_METADATA_LABELS[key]) return REPORT_METADATA_LABELS[key]
  return METADATA_LABELS[key] ?? key
}

export function actionLabel(action) {
  return AUDIT_ACTION_LABELS[action] ?? action
}

export function entityTypeLabel(type) {
  return ENTITY_TYPE_LABELS[type] ?? type
}

// Ayrıntı panelinde bir metadata değerini okunur metne çevirir.
export function formatMetadataValue(key, value, action) {
  if (value === null || value === undefined) return '—'
  if (action === 'REPORT_EXPORTED' && key === 'type') return REPORT_TYPE_LABELS[value] ?? value
  if (action === 'REPORT_EXPORTED' && key === 'format') return REPORT_FORMAT_LABELS[value] ?? value
  if (typeof value === 'boolean') return value ? 'Evet' : 'Hayır'
  if (key === 'scanType') return SCAN_TYPE_LABELS[value] ?? value
  if (action === 'VERIFICATION_SENT' && key === 'reason') return VERIFICATION_REASON_LABELS[value] ?? value
  if (action?.startsWith('DATA_REQUEST_') && key === 'type') return DATA_REQUEST_TYPE_LABELS[value] ?? value
  if (key === 'subjectType') return SUBJECT_TYPE_LABELS[value] ?? value
  if (typeof value === 'string' && STATUS_LABELS[value]) return STATUS_LABELS[value]
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

// Tablodaki "Ayrıntı" sütunu için tek satırlık özet.
export function summarize(entry) {
  const meta = entry.metadata ?? {}
  if (entry.action === 'REPORT_EXPORTED') {
    const rows = typeof meta.rows === 'number' ? `${meta.rows} satır` : null
    const range = meta.from && meta.to ? `${meta.from} – ${meta.to}` : null
    return [REPORT_TYPE_LABELS[meta.type], REPORT_FORMAT_LABELS[meta.format], range, rows].filter(Boolean).join(' · ')
  }
  if (entry.action.startsWith('DATA_REQUEST_')) {
    const decision = meta.decision ? formatMetadataValue('', meta.decision) : null
    return [DATA_REQUEST_TYPE_LABELS[meta.type], SUBJECT_TYPE_LABELS[meta.subjectType], decision].filter(Boolean).join(' · ')
  }
  if (['EMERGENCY_STARTED'].includes(entry.action) && typeof meta.employees === 'number') {
    return `${meta.employees} çalışan · ${meta.visitors ?? 0} ziyaretçi`
  }
  if (entry.action === 'EMERGENCY_ENDED' && typeof meta.total === 'number') {
    return `${meta.total} kişi · ${meta.UNVERIFIED ?? 0} doğrulanmadı`
  }
  if (entry.action === 'VERIFICATION_SENT' && meta.reason) return VERIFICATION_REASON_LABELS[meta.reason] ?? meta.reason
  if (entry.action === 'RETENTION_APPLIED') {
    return [
      meta.visitors ? `${meta.visitors} ziyaretçi anonimleşti` : null,
      meta.loginAttempts ? `${meta.loginAttempts} giriş denemesi` : null,
      meta.notifications ? `${meta.notifications} bildirim` : null,
      meta.sessions ? `${meta.sessions} oturum` : null,
      meta.accountTokens ? `${meta.accountTokens} bağlantı silindi` : null,
    ].filter(Boolean).join(' · ')
  }
  if (entry.action === 'MANUAL_OVERRIDE') {
    const type = SCAN_TYPE_LABELS[meta.scanType] ?? ''
    return [type, meta.reason].filter(Boolean).join(' · ')
  }
  if (meta.previousStatus && meta.newStatus) {
    return `${formatMetadataValue('', meta.previousStatus)} → ${formatMetadataValue('', meta.newStatus)}`
  }
  if (['USER_STATUS_CHANGED', 'USER_ROLES_CHANGED'].includes(entry.action) && meta.from && meta.to) {
    return `${formatMetadataValue('', meta.from)} → ${formatMetadataValue('', meta.to)}`
  }
  if (entry.action === 'USER_UPDATED' && Array.isArray(meta.fields)) return meta.fields.join(', ')
  if (meta.decision) return [formatMetadataValue('', meta.decision), meta.reason].filter(Boolean).join(' · ')
  if (entry.action === 'KIOSK_WALK_IN_CREATED' && meta.kioskName) return meta.kioskName
  if (['RESOURCE_CREATED', 'RESOURCE_UPDATED'].includes(entry.action) && meta.name) return meta.name
  if (entry.action.startsWith('PARCEL_') && meta.carrier) return meta.carrier
  if (meta.reason) return meta.reason
  return ''
}
