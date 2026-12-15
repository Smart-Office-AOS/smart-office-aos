
const bcrypt = require('bcryptjs');
const passwordHasher = require('./passwordHasher');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { numberFromEnv } = require('../config/env');

const {
  jwt,
  JWT_SECRET,
  ACCESS_TOKEN_EXPIRES_IN,
} = require('../config/jwt');

const REFRESH_TOKEN_BYTES = 64;
const REFRESH_TOKEN_DAYS = 7;
// Döndürülen refresh token'ın eşzamanlı ikinci kullanımı bu süre içinde hırsızlık sayılmaz.
const ROTATION_GRACE_MS = 30 * 1000;

// Hesap kilidi (#36): aynı e-postaya aynı IP adresinden 15 dakika içinde art arda 5 hatalı giriş
// yapılırsa o e-posta ve IP çifti son hatalı denemeden itibaren 15 dakika kilitlenir. Kilit yalnızca
// e-postaya bağlıyken e-postayı bilen herkes hesabı başka bir yerden sürekli kilitli tutabiliyordu
// (güvenlik taraması F1). Dağıtık deneme için hesabın bütün IP'lerden aldığı hatalar ayrıca daha
// yüksek bir eşikle sınırlanır.
const MAX_FAILED_ATTEMPTS = 5;
const ACCOUNT_MAX_FAILED_ATTEMPTS = numberFromEnv('LOGIN_ACCOUNT_MAX_FAILURES', 50);
const FAILED_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const LOCK_DURATION_MS = 15 * 60 * 1000;

// Kayıtlı olmayan e-postada karşılaştırılacak sahte hash (kullanıcı parolalarıyla aynı maliyet).
// Modül yüklenirken bir kez üretilir.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

// K22: e-postası doğrulanmamış hesap giriş yapamaz. Yalnızca parola doğruysa döner,
// böylece yanıttan parolanın doğru olup olmadığı başkası tarafından öğrenilemez.
class EmailNotVerifiedError extends Error {
  constructor() {
    super('E-posta adresiniz doğrulanmamış. Size gönderilen doğrulama bağlantısını açın ya da yöneticinizden yeni bağlantı isteyin.');
    this.name = 'EmailNotVerifiedError';
    this.statusCode = 403;
    this.code = 'EMAIL_NOT_VERIFIED';
  }
}

class AccountLockedError extends Error {
  constructor(retryAfterSeconds) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    super(`Çok fazla hatalı giriş denemesi. ${minutes} dakika sonra tekrar deneyin.`);
    this.name = 'AccountLockedError';
    this.statusCode = 429;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Hatalar şu andan sonra sayılır: e-postanın son başarılı girişi ya da hesabın son başarılı parola
// sıfırlaması (güvenlik taraması F1). Sıfırlamayla parolayı yenileyen kişi kilitten kurtulur.
async function countingSince(email, userId, lookback) {
  const [lastSuccess, lastReset] = await Promise.all([
    prisma.loginAttempt.findFirst({
      where: { email, success: true, createdAt: { gt: lookback } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
    userId
      ? prisma.auditLog.findFirst({
          where: { action: 'PASSWORD_RESET', entityId: userId, createdAt: { gt: lookback } },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        })
      : null,
  ]);
  const times = [lookback, lastSuccess?.createdAt, lastReset?.createdAt].filter(Boolean);
  return new Date(Math.max(...times.map((time) => time.getTime())));
}

// En yeni `max` hata 15 dakikalık pencereye sığıyorsa son hatadan itibaren kilit.
function lockFrom(failures, max, now) {
  if (failures.length < max) return { locked: false, count: failures.length };
  const latest = failures[0].createdAt.getTime();
  const oldest = failures[max - 1].createdAt.getTime();
  if (latest - oldest >= FAILED_ATTEMPT_WINDOW_MS) return { locked: false, count: failures.length };
  const remainingMs = latest + LOCK_DURATION_MS - now.getTime();
  if (remainingMs <= 0) return { locked: false, count: failures.length };
  return { locked: true, count: failures.length, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
}

// Kayıtlı olmayan e-postalar da aynı şekilde kilitlenir, böylece yanıtlardan hesabın var olup
// olmadığı anlaşılamaz. `max` ve `accountMax`: kilit için gereken hata sayıları (önceden kaydedilen
// denemeyi de saymak için birer fazla verilir). `upTo`: yalnızca sıralamada bu denemeden önce gelenler
// ve denemenin kendisi sayılır. Sıra zaman damgası, eşitlikte kayıt kimliğidir; böylece aynı anda
// gelen denemeler arasında da kesin bir sıra olur ve sınıra yalnızca ilk gelenler sığar.
async function getLockStatus(
  { email, ipAddress = null, userId = null },
  now = new Date(),
  { max = MAX_FAILED_ATTEMPTS, accountMax = ACCOUNT_MAX_FAILED_ATTEMPTS, upTo = null } = {}
) {
  const lookback = new Date(now.getTime() - FAILED_ATTEMPT_WINDOW_MS - LOCK_DURATION_MS);
  const since = await countingSince(email, userId, lookback);
  const where = {
    email,
    success: false,
    createdAt: { gt: since },
    ...(upTo && {
      OR: [
        { createdAt: { lt: upTo.createdAt } },
        { createdAt: upTo.createdAt, id: { lte: upTo.id } },
      ],
    }),
  };

  const [pairFailures, accountFailures] = await Promise.all([
    prisma.loginAttempt.findMany({
      where: { ...where, ipAddress },
      orderBy: { createdAt: 'desc' },
      take: max,
      select: { createdAt: true },
    }),
    prisma.loginAttempt.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: accountMax,
      select: { createdAt: true },
    }),
  ]);

  const pair = lockFrom(pairFailures, max, now);
  if (pair.locked) return pair;
  return lockFrom(accountFailures, accountMax, now);
}

function createAccessToken(user) {
  const roles = user.roles.map((item) => item.role.name);

  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      roles,
    },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createRefreshToken() {
  return crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
}

function getRefreshTokenExpiry() {
  return new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
}

async function login({ email, password, ipAddress = null, userAgent }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      roles: { include: { role: true } },
      department: true,
    },
  });
  const subject = { email: normalizedEmail, ipAddress, userId: user?.id ?? null };

  // Kilitliyken parola hiç denenmez ve deneme kaydedilmez; böylece kilit süresi
  // saldırgan tarafından uzatılamaz.
  const lock = await getLockStatus(subject);

  if (lock.locked) {
    throw new AccountLockedError(lock.retryAfterSeconds);
  }

  // Deneme parola karşılaştırılmadan önce hatalı olarak kaydedilir; sonra yeniden sayılır. Aynı anda
  // gelen denemeler kilit kontrolünü birlikte geçse de sınırı aşanların parolası denenmez
  // (güvenlik taraması F2). Doğru parolada kayıt başarılıya çevrilir.
  const attempt = await prisma.loginAttempt.create({
    data: {
      email: normalizedEmail,
      userId: user?.id || null,
      ipAddress,
      success: false,
    },
  });

  const reserved = await getLockStatus(subject, new Date(), {
    max: MAX_FAILED_ATTEMPTS + 1,
    accountMax: ACCOUNT_MAX_FAILED_ATTEMPTS + 1,
    upTo: { createdAt: attempt.createdAt, id: attempt.id },
  });

  // Sınırı aşan deneme silinir: parolası denenmediği için hata sayılmaz, kilidi uzatmaz ve başka
  // IP'lerden gelen eşzamanlı denemeler hesap genelindeki sınırı olduğundan hızlı doldurmaz. Sırada
  // önde olan denemeler kalır; kilit onlarla oluşur.
  if (reserved.locked) {
    await prisma.loginAttempt.delete({ where: { id: attempt.id } });
    throw new AccountLockedError(reserved.retryAfterSeconds);
  }

  // Kullanıcı yoksa da bcrypt çalıştırılır: yanıt süresi hesabın varlığını ele vermesin.
  // Doğrulama iş parçacığında yapılır (#163); sahte hash de aynı yoldan geçer.
  const passwordMatches = await passwordHasher.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

  const success = Boolean(
    user && passwordMatches && user.status === 'ACTIVE'
  );

  // Doğrulanmamış hesap: deneme hatalı sayılmaz (kilide eklenmez), oturum da açılmaz.
  if (success && !user.emailVerifiedAt) {
    await prisma.loginAttempt.delete({ where: { id: attempt.id } });
    throw new EmailNotVerifiedError();
  }

  if (!success) {
    // Kilidi tetikleyen denemede kullanıcı hemen bilgilendirilir.
    const lockAfterFailure = await getLockStatus(subject);

    if (lockAfterFailure.locked) {
      throw new AccountLockedError(lockAfterFailure.retryAfterSeconds);
    }

    throw new Error('E-posta veya şifre hatalı.');
  }

  await prisma.loginAttempt.update({ where: { id: attempt.id }, data: { success: true } });

  const accessToken = createAccessToken(user);
  const refreshToken = createRefreshToken();

  await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      userAgent,
      ipAddress,
      expiresAt: getRefreshTokenExpiry(),
    },
  });

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles.map((item) => item.role.name),
      department: user.department?.name || null,
    },
  };
}

async function refreshSession({ refreshToken }) {
  if (!refreshToken) {
    throw new Error('Refresh token gerekli.');
  }

  const refreshTokenHash = hashRefreshToken(refreshToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { refreshTokenHash },
    include: {
      user: {
        include: {
          roles: { include: { role: true } },
        },
      },
    },
  });

  if (!session) {
    throw new Error('Geçersiz veya süresi dolmuş oturum.');
  }

  // İptal edilmiş bir token tekrar geldiyse çalınmış olabilir:
  // kullanıcının tüm açık oturumları kapatılır. Az önce döndürülmüş token ise istisna:
  // aynı tarayıcının iki sekmesi aynı çerezle eşzamanlı yenileme yapmış olabilir.
  // Bu durumda yalnızca bu istek reddedilir; sekme yeni çerezle tekrar dener.
  if (session.revokedAt && now - session.revokedAt < ROTATION_GRACE_MS) {
    const error = new Error('Geçersiz veya süresi dolmuş oturum.');
    // Çerez silinmemeli: tarayıcıdaki çerez öbür sekmenin az önce aldığı yeni token'dır.
    error.code = 'REFRESH_RACE';
    throw error;
  }

  if (session.revokedAt) {
    await prisma.session.updateMany({
      where: {
        userId: session.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    throw new Error('Geçersiz veya süresi dolmuş oturum.');
  }

  if (session.expiresAt <= now || session.user.status !== 'ACTIVE') {
    throw new Error('Geçersiz veya süresi dolmuş oturum.');
  }

  const newRefreshToken = createRefreshToken();

  // Eski oturum iptal edilip yerine yenisi açılır. Eski token kaydı
  // silinmediği için tekrar kullanıldığında yukarıda tespit edilir.
  const rotated = await prisma.$transaction(async (tx) => {
    // Atomik güncelleme: Eski token hâlâ geçerliyse iptal et.
    const updateResult = await tx.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        revokedAt: now,
      },
    });

    // Başka bir istek tokenı önce yenilediyse bu istek başarısız olur.
    if (updateResult.count !== 1) {
      return false;
    }

    await tx.session.create({
      data: {
        userId: session.userId,
        refreshTokenHash: hashRefreshToken(newRefreshToken),
        userAgent: session.userAgent,
        ipAddress: session.ipAddress,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    return true;
  });

  if (!rotated) {
    throw new Error('Geçersiz veya süresi dolmuş oturum.');
  }

  return {
    accessToken: createAccessToken(session.user),
    refreshToken: newRefreshToken,
  };
}

async function logout({ refreshToken }) {
  if (!refreshToken) {
    throw new Error('Refresh token gerekli.');
  }

  const refreshTokenHash = hashRefreshToken(refreshToken);

  // Yalnızca mevcut ve iptal edilmemiş oturumu iptal et.
  await prisma.session.updateMany({
    where: {
      refreshTokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

module.exports = {
  login,
  refreshSession,
  logout,
  AccountLockedError,
  EmailNotVerifiedError,
  MAX_FAILED_ATTEMPTS,
  ACCOUNT_MAX_FAILED_ATTEMPTS,
};
