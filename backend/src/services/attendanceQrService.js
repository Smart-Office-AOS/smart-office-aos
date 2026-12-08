// Giriş ekranında gösterilen, sürekli yenilenen devam QR'ı (Hafta 4, ATT-01, K9).
// Biçim: att1.<kioskId>.<iat>.<imza>  — imza = HMAC-SHA256(anahtar, "att1.<kioskId>.<iat>")
// Veritabanına yazılmaz; doğrulama yalnızca imza ve süreyle yapılır. QR kişiye özel değildir:
// kimliği çalışanın oturumu, yerinde olduğunu konum + QR'ın tazeliği gösterir.
const crypto = require('crypto');
const { ATTENDANCE_QR_KEY, ATTENDANCE_QR_TTL_S, ATTENDANCE_QR_GRACE_S } = require('../config/attendance');

const PREFIX = 'att1';

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function sign(payload) {
  return crypto.createHmac('sha256', ATTENDANCE_QR_KEY).update(payload).digest('base64url');
}

function issue(kioskId, now = new Date()) {
  const iat = Math.floor(now.getTime() / 1000);
  const payload = `${PREFIX}.${kioskId}.${iat}`;
  return {
    qr: `${payload}.${sign(payload)}`,
    issuedAt: new Date(iat * 1000),
    expiresAt: new Date((iat + ATTENDANCE_QR_TTL_S) * 1000),
    refreshInSeconds: ATTENDANCE_QR_TTL_S,
  };
}

// Geçerliyse { kioskId, issuedAt } döner; değilse 422 ATTENDANCE_QR_INVALID / ATTENDANCE_QR_EXPIRED
function verify(qr, now = new Date()) {
  const parts = typeof qr === 'string' ? qr.trim().split('.') : [];
  if (parts.length !== 4 || parts[0] !== PREFIX || !/^\d{9,11}$/.test(parts[2])) {
    throw httpError(422, 'ATTENDANCE_QR_INVALID', 'Bu QR devam kodu değil. Giriş ekranındaki kodu okutun.');
  }

  const [, kioskId, iatText, signature] = parts;
  const expected = Buffer.from(sign(`${PREFIX}.${kioskId}.${iatText}`));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    throw httpError(422, 'ATTENDANCE_QR_INVALID', 'Bu QR devam kodu değil. Giriş ekranındaki kodu okutun.');
  }

  const iat = Number(iatText);
  const ageS = now.getTime() / 1000 - iat;
  if (ageS > ATTENDANCE_QR_TTL_S + ATTENDANCE_QR_GRACE_S || ageS < -ATTENDANCE_QR_GRACE_S) {
    throw httpError(422, 'ATTENDANCE_QR_EXPIRED', 'Kodun süresi doldu. Ekrandaki yeni kodu okutun.');
  }

  return { kioskId, issuedAt: new Date(iat * 1000) };
}

module.exports = { issue, verify };
