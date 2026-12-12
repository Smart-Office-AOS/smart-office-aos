// Hesap bağlantıları (Hafta 7, K21–K22): parola sıfırlama ve e-posta doğrulama.
// Bağlantıdaki token rastgele 32 bayttır; veritabanında yalnızca SHA-256 özeti tutulur,
// token düz metin olarak hiçbir yere (veritabanı, log, denetim kaydı) yazılmaz.
const passwordHasher = require('./passwordHasher');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const mailService = require('./mailService');
const { APP_URL } = require('../config/origins');

const { AUDIT_ACTIONS, ENTITY_TYPES } = auditService;

const PURPOSES = Object.freeze({
  PASSWORD_RESET: 'PASSWORD_RESET',
  EMAIL_VERIFICATION: 'EMAIL_VERIFICATION',
});

const TOKEN_BYTES = 32;
const PASSWORD_HASH_ROUNDS = 12;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
// Aynı hesaba bir saatte en fazla bu kadar sıfırlama e-postası gider; fazlası sessizce yok sayılır
// (yanıt aynı kalır, böylece sınırdan hesabın varlığı anlaşılamaz).
const PASSWORD_RESET_MAX_PER_HOUR = 3;
// Sıfırlama isteğinin yanıtı en az bu kadar sürer: kayıtlı ve kayıtsız e-postada süre benzer olsun.
const FORGOT_MIN_DURATION_MS = 300;

const LINK_PATHS = {
  PASSWORD_RESET: '/reset-password',
  EMAIL_VERIFICATION: '/verify-email',
};

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function buildLink(purpose, token) {
  return `${APP_URL}${LINK_PATHS[purpose]}?token=${encodeURIComponent(token)}`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Yeni token üretir; kullanıcının aynı amaçla verilmiş, kullanılmamış eski token'larını geçersiz kılar.
async function issueToken(tx, { user, purpose, ttlMs, now = new Date() }) {
  await tx.accountToken.updateMany({
    where: { userId: user.id, purpose, usedAt: null },
    data: { usedAt: now },
  });

  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');

  await tx.accountToken.create({
    data: {
      userId: user.id,
      purpose,
      tokenHash: hashToken(token),
      email: user.email,
      expiresAt: new Date(now.getTime() + ttlMs),
      createdAt: now,
    },
  });

  return token;
}

// Token'ı tek seferlik tüketir. Kullanılmış, süresi dolmuş, başka amaçlı ya da e-posta adresi
// sonradan değişmiş hesaba ait token'da aynı hata döner (ayrıntı verilmez).
async function consumeToken(tx, { token, purpose, now = new Date() }) {
  const invalid = () =>
    httpError(400, 'TOKEN_INVALID', 'Bağlantı geçersiz ya da süresi dolmuş. Lütfen yeni bir bağlantı isteyin.');

  if (typeof token !== 'string' || token.length === 0) {
    throw invalid();
  }

  const tokenHash = hashToken(token);

  // Atomik güncelleme: aynı token'la gelen eşzamanlı iki istekten yalnızca biri geçer.
  const claimed = await tx.accountToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });

  if (claimed.count !== 1) {
    throw invalid();
  }

  const record = await tx.accountToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record.user || record.user.status !== 'ACTIVE' || record.email !== record.user.email) {
    throw invalid();
  }

  return record;
}

// POST /api/auth/forgot-password. Hesap var olsun olmasın aynı şekilde biter; e-posta arka planda gider.
async function requestPasswordReset(
  { email },
  { now = new Date(), minDurationMs = FORGOT_MIN_DURATION_MS, sendMail = mailService.queueAccountEmail } = {}
) {
  const startedAt = Date.now();

  try {
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (!user || user.status !== 'ACTIVE') {
      return;
    }

    const recentCount = await prisma.accountToken.count({
      where: {
        userId: user.id,
        purpose: PURPOSES.PASSWORD_RESET,
        createdAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) },
      },
    });

    if (recentCount >= PASSWORD_RESET_MAX_PER_HOUR) {
      return;
    }

    const token = await prisma.$transaction((tx) =>
      issueToken(tx, { user, purpose: PURPOSES.PASSWORD_RESET, ttlMs: PASSWORD_RESET_TTL_MS, now })
    );

    sendMail({
      userId: user.id,
      purpose: PURPOSES.PASSWORD_RESET,
      recipientName: `${user.firstName} ${user.lastName}`,
      recipientEmail: user.email,
      link: buildLink(PURPOSES.PASSWORD_RESET, token),
    });

  } finally {
    const remaining = minDurationMs - (Date.now() - startedAt);
    if (remaining > 0) {
      await wait(remaining);
    }
  }
}

// POST /api/auth/reset-password. Parola değişir, tüm oturumlar kapanır, işlem denetime yazılır.
// Bağlantı e-postaya geldiği için e-posta adresi de doğrulanmış sayılır.
async function resetPassword({ token, password, ipAddress }, { now = new Date() } = {}) {
  const passwordHash = await passwordHasher.hash(password, PASSWORD_HASH_ROUNDS);

  return prisma.$transaction(async (tx) => {
    const record = await consumeToken(tx, { token, purpose: PURPOSES.PASSWORD_RESET, now });
    const { user } = record;

    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
      },
    });

    const revoked = await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });

    // Aynı anda verilmiş başka sıfırlama bağlantısı kalmasın.
    await tx.accountToken.updateMany({
      where: { userId: user.id, purpose: PURPOSES.PASSWORD_RESET, usedAt: null },
      data: { usedAt: now },
    });

    await auditService.recordFor(tx, { id: user.id, ipAddress }, {
      action: AUDIT_ACTIONS.PASSWORD_RESET,
      entityType: ENTITY_TYPES.USER,
      entityId: user.id,
      metadata: { revokedSessions: revoked.count },
    });

    return { userId: user.id };
  });
}

// E-posta doğrulama bağlantısını işlem içinde hazırlar ve denetime yazar (K22).
// E-posta, işlem kesinleştikten sonra gönderilsin diye gönderimi yapan bir işlev döner.
async function prepareVerification(tx, { user, actor, reason, now = new Date() }) {
  const token = await issueToken(tx, {
    user,
    purpose: PURPOSES.EMAIL_VERIFICATION,
    ttlMs: EMAIL_VERIFICATION_TTL_MS,
    now,
  });

  await auditService.recordFor(tx, actor, {
    action: AUDIT_ACTIONS.VERIFICATION_SENT,
    entityType: ENTITY_TYPES.USER,
    entityId: user.id,
    metadata: { reason },
  });

  const mail = {
    userId: user.id,
    purpose: PURPOSES.EMAIL_VERIFICATION,
    recipientName: `${user.firstName} ${user.lastName}`,
    recipientEmail: user.email,
    link: buildLink(PURPOSES.EMAIL_VERIFICATION, token),
  };

  return () => mailService.queueAccountEmail(mail);
}

// POST /api/users/:id/resend-verification (ADMIN). Önceki doğrulama bağlantıları geçersiz olur.
async function resendVerification(userId, actor, { now = new Date() } = {}) {
  const send = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw httpError(404, 'USER_NOT_FOUND', 'Kullanıcı bulunamadı.');
    }
    if (user.emailVerifiedAt) {
      throw httpError(409, 'EMAIL_ALREADY_VERIFIED', 'Bu kullanıcının e-posta adresi zaten doğrulanmış.');
    }
    if (user.status !== 'ACTIVE') {
      throw httpError(409, 'USER_INACTIVE', 'Pasif kullanıcıya doğrulama bağlantısı gönderilemez.');
    }

    return prepareVerification(tx, { user, actor, reason: 'RESENT', now });
  });

  send();
}

// POST /api/auth/verify-email. Bağlantı tek kullanımlıktır; e-posta doğrulanmış olarak işaretlenir.
async function verifyEmail({ token, ipAddress }, { now = new Date() } = {}) {
  return prisma.$transaction(async (tx) => {
    const { user } = await consumeToken(tx, { token, purpose: PURPOSES.EMAIL_VERIFICATION, now });

    await tx.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: user.emailVerifiedAt ?? now },
    });

    await auditService.recordFor(tx, { id: user.id, ipAddress }, {
      action: AUDIT_ACTIONS.EMAIL_VERIFIED,
      entityType: ENTITY_TYPES.USER,
      entityId: user.id,
      metadata: null,
    });

    return { userId: user.id, email: user.email };
  });
}

module.exports = {
  PURPOSES,
  PASSWORD_RESET_TTL_MS,
  PASSWORD_RESET_MAX_PER_HOUR,
  EMAIL_VERIFICATION_TTL_MS,
  hashToken,
  buildLink,
  issueToken,
  consumeToken,
  requestPasswordReset,
  resetPassword,
  prepareVerification,
  resendVerification,
  verifyEmail,
};
