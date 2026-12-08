// #100, #101 — Devam QR'ı, konum değerlendirmesi, geç kalma ve onay kuralları (birim)
const attendanceQrService = require('../src/services/attendanceQrService');
const { evaluateLocation, markLate, distanceMeters } = require('../src/services/attendanceService');

const OFFICE = { lat: 41.037, lng: 28.985 };

describe('attendanceQrService', () => {
  const now = new Date('2026-12-14T06:00:00Z');

  test('üretilen QR doğrulanır ve kiosk kimliğini taşır', () => {
    const { qr, expiresAt } = attendanceQrService.issue('kiosk-1', now);
    expect(qr).toMatch(/^att1\.kiosk-1\.\d+\./);
    expect(expiresAt - now).toBe(30000);
    expect(attendanceQrService.verify(qr, new Date(now.getTime() + 20000))).toMatchObject({ kioskId: 'kiosk-1' });
  });

  test('süre + tolerans geçince ATTENDANCE_QR_EXPIRED', () => {
    const { qr } = attendanceQrService.issue('kiosk-1', now);
    expect(() => attendanceQrService.verify(qr, new Date(now.getTime() + 41000))).toThrow(
      expect.objectContaining({ code: 'ATTENDANCE_QR_EXPIRED', statusCode: 422 })
    );
  });

  test('imzası değiştirilmiş, kiosk kimliği değiştirilmiş ya da ziyaretçi QR\'ı reddedilir', () => {
    const { qr } = attendanceQrService.issue('kiosk-1', now);
    const parts = qr.split('.');
    const tampered = [
      `${parts.slice(0, 3).join('.')}.${parts[3].slice(0, -2)}xx`,
      ['att1', 'kiosk-2', parts[2], parts[3]].join('.'),
      'aos1.11111111-1111-4111-8111-111111111111.c2Vjcm',
      '',
    ];
    for (const value of tampered) {
      expect(() => attendanceQrService.verify(value, now)).toThrow(expect.objectContaining({ code: 'ATTENDANCE_QR_INVALID' }));
    }
  });
});

describe('evaluateLocation', () => {
  test('yarıçap içinde ve doğruluk iyi: OK', () => {
    expect(evaluateLocation({ lat: 41.0375, lng: 28.9852, accuracy: 20 }, OFFICE)).toEqual({ status: 'OK', accuracyM: 20 });
  });
  test('konum yok: MISSING; ofis tanımsız: UNCONFIGURED', () => {
    expect(evaluateLocation(null, OFFICE).status).toBe('MISSING');
    expect(evaluateLocation({ lat: 41, lng: 29, accuracy: 5 }, null).status).toBe('UNCONFIGURED');
  });
  test('doğruluk 100 m\'den kötü: INACCURATE; uzakta: OUTSIDE', () => {
    expect(evaluateLocation({ lat: 41.037, lng: 28.985, accuracy: 500 }, OFFICE).status).toBe('INACCURATE');
    expect(evaluateLocation({ lat: 41.05, lng: 28.985, accuracy: 10 }, OFFICE).status).toBe('OUTSIDE');
  });
  test('mesafe hesabı', () => {
    expect(Math.round(distanceMeters(OFFICE, { lat: 41.038, lng: 28.985 }))).toBe(111);
  });
});

describe('markLate', () => {
  const rec = (id, userId, checkInAt, reviewStatus = 'NOT_REQUIRED') => ({ id, userId, checkInAt: new Date(checkInAt), reviewStatus });

  test('günün ilk girişi 09:15\'ten (İstanbul) sonraysa geç', () => {
    const records = [
      rec('a', 'u1', '2026-12-14T06:10:00Z'), // 09:10
      rec('b', 'u1', '2026-12-14T11:00:00Z'), // öğleden sonra ikinci giriş
      rec('c', 'u2', '2026-12-14T06:20:00Z'), // 09:20
    ];
    const isLate = markLate(records);
    expect(records.map(isLate)).toEqual([false, false, true]);
  });

  test('reddedilmiş kayıt geç kalma hesabına girmez', () => {
    const records = [rec('a', 'u1', '2026-12-14T05:00:00Z', 'REJECTED'), rec('b', 'u1', '2026-12-14T07:00:00Z')];
    expect(records.map(markLate(records))).toEqual([false, true]);
  });
});
