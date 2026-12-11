import { describe, expect, it } from 'vitest'
import { actionLabel, entityTypeLabel, formatMetadataValue, summarize } from './auditActions'

describe('audit log etiketleri (Hafta 7)', () => {
  it('yeni eylem ve kaynakları Türkçe gösterir', () => {
    expect(actionLabel('EMERGENCY_ENDED')).toBe('Acil durum sonlandırıldı')
    expect(actionLabel('RETENTION_APPLIED')).toBe('Saklama süresi uygulandı')
    expect(entityTypeLabel('DATA_REQUEST')).toBe('KVKK talebi')
    expect(actionLabel('BILINMEYEN')).toBe('BILINMEYEN')
  })

  it('tablo özetini okunur yazar', () => {
    const row = (action, metadata) => ({ action, metadata })
    expect(summarize(row('EMERGENCY_PERSON_MARKED', { previousStatus: 'UNVERIFIED', newStatus: 'EVACUATED' }))).toBe('Doğrulanmadı → Tahliye edildi')
    expect(summarize(row('EMERGENCY_STARTED', { employees: 4, visitors: 2 }))).toBe('4 çalışan · 2 ziyaretçi')
    expect(summarize(row('DATA_REQUEST_DECIDED', { type: 'ERASURE', subjectType: 'VISITOR', decision: 'APPROVED', anonymized: true }))).toBe('Silme · Ziyaretçi · Onaylandı')
    expect(summarize(row('VERIFICATION_SENT', { reason: 'USER_CREATED' }))).toBe('Yeni hesap')
    expect(summarize(row('RETENTION_APPLIED', { visitors: 1, loginAttempts: 0, sessions: 3 }))).toBe('1 ziyaretçi anonimleşti · 3 oturum')
    expect(summarize(row('REPORT_EXPORTED', { type: 'emergency', format: 'pdf', rows: 6 }))).toBe('Acil durum · PDF · 6 satır')
  })

  it('KVKK talep türünü ayrıntıda çevirir, rapor türüyle karıştırmaz', () => {
    expect(formatMetadataValue('type', 'ACCESS', 'DATA_REQUEST_CREATED')).toBe('Erişim')
    expect(formatMetadataValue('type', 'data-access', 'REPORT_EXPORTED')).toBe('KVKK veri dökümü')
  })
})
