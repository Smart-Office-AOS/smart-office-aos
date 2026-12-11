import { describe, expect, it } from 'vitest'
import { addMinutesToInput, formatDateTime, formatRange, istanbulDateKey, istanbulInputToIso, startOfTodayIso, toIstanbulInput } from './datetime'

describe('tarih yardımcıları (UTC <-> Europe/Istanbul)', () => {
  it('form girişini İstanbul saati kabul edip UTC ISO\'ya çevirir', () => {
    expect(istanbulInputToIso('2030-03-10T14:00')).toBe('2030-03-10T11:00:00.000Z')
    expect(istanbulInputToIso('2030-01-01T01:30')).toBe('2029-12-31T22:30:00.000Z')
  })

  it('UTC anını İstanbul gününe çevirir (gece yarısından sonra ertesi gün)', () => {
    expect(istanbulDateKey('2026-12-11T22:30:00.000Z')).toBe('2026-12-12')
    expect(istanbulDateKey('2026-12-11T20:59:00.000Z')).toBe('2026-12-11')
  })

  it('geçersiz girişte null döner', () => {
    expect(istanbulInputToIso('')).toBeNull()
    expect(istanbulInputToIso('2030-13-40T25:00')).toBeNull()
    expect(istanbulInputToIso('dün')).toBeNull()
  })

  it('UTC değeri İstanbul saatiyle gösterir', () => {
    expect(formatDateTime('2030-01-15T07:00:00.000Z')).toBe('15 Oca 2030 10:00')
    expect(toIstanbulInput(new Date('2030-01-15T21:30:00.000Z'))).toBe('2030-01-16T00:30')
  })

  it('aynı gündeki aralıkta bitişte yalnızca saat yazar', () => {
    expect(formatRange('2030-01-15T07:00:00.000Z', '2030-01-15T08:30:00.000Z')).toBe('15 Oca 2030 10:00 – 11:30')
    expect(formatRange('2030-01-15T20:00:00.000Z', '2030-01-15T22:00:00.000Z')).toBe('15 Oca 2030 23:00 – 16 Oca 2030 01:00')
  })

  it('İstanbul\'da bugünün başlangıcını ve dakika eklemeyi hesaplar', () => {
    // UTC 22:30 = İstanbul'da ertesi gün 01:30
    expect(startOfTodayIso(new Date('2030-01-15T22:30:00.000Z'))).toBe('2030-01-15T21:00:00.000Z')
    expect(startOfTodayIso(new Date('2030-01-15T10:00:00.000Z'))).toBe('2030-01-14T21:00:00.000Z')
    expect(addMinutesToInput('2030-12-31T23:30', 60)).toBe('2031-01-01T00:30')
    expect(addMinutesToInput('', 60)).toBe('')
  })
})
