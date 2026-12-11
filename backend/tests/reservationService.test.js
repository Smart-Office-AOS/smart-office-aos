// #120 — Rezervasyon servisinin saf parçaları (birim)
const { buildIcs, isOverlapViolation } = require('../src/services/reservationService');

describe('buildIcs (RES-05)', () => {
  const reservation = {
    id: 'r-1',
    title: 'Planlama, 1; taslak\\son\nsatır',
    startAt: new Date('2026-12-21T07:00:00Z'),
    endAt: new Date('2026-12-21T08:30:00Z'),
    status: 'ACTIVE',
    resource: { name: 'Toplantı Odası 1', location: '1. kat' },
  };

  test('RFC 5545: CRLF satırlar, UTC zamanlar, kaçışlanmış metin', () => {
    const text = buildIcs(reservation, new Date('2026-12-11T12:00:00Z'));
    const lines = text.split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('DTSTART:20261221T070000Z');
    expect(lines).toContain('DTEND:20261221T083000Z');
    expect(lines).toContain('DTSTAMP:20261211T120000Z');
    expect(lines).toContain('SUMMARY:Planlama\\, 1\\; taslak\\\\son\\nsatır (Toplantı Odası 1)');
    expect(lines).toContain('LOCATION:Toplantı Odası 1\\, 1. kat');
    expect(lines).toContain('STATUS:CONFIRMED');
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  test('konu yoksa özet kaynak adı; iptal edilmişse CANCELLED', () => {
    const text = buildIcs({ ...reservation, title: null, status: 'CANCELLED' });
    expect(text).toContain('SUMMARY:Toplantı Odası 1\r\n');
    expect(text).toContain('STATUS:CANCELLED');
  });
});

describe('isOverlapViolation', () => {
  test('kısıt adını ya da 23P01 kodunu tanır', () => {
    expect(isOverlapViolation(new Error('violates exclusion constraint "reservations_no_overlap"'))).toBe(true);
    expect(isOverlapViolation({ message: 'x', meta: { code: '23P01' } })).toBe(true);
    expect(isOverlapViolation(new Error('başka hata'))).toBe(false);
    expect(isOverlapViolation(undefined)).toBe(false);
  });
});
