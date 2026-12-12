
const express = require('express');
const { z } = require('zod');
const { rateLimit } = require('express-rate-limit');
const authService = require('../services/authService');
const accountTokenService = require('../services/accountTokenService');
const csrfProtection = require('../middleware/csrfMiddleware');

const router = express.Router();

const isProduction = process.env.NODE_ENV === 'production';

const refreshCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/api/auth',
};

// IP bazlı sınır, aynı IP'den çok sayıda hesaba yapılan denemeleri yavaşlatır.
// Asıl koruma hesap kilididir (authService). Ofiste çalışanların çoğu aynı dış IP'yi
// paylaştığı için sınır geniş tutulur ve başarılı girişler sayılmaz.
// LOGIN_RATE_LIMIT yalnızca test ortamları içindir (E2E ve yük testi aynı IP'den
// çok sayıda hatalı deneme yapar); boşsa 20 kullanılır.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT || 20),
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message:
      'Çok fazla giriş denemesi yaptınız. 15 dakika sonra tekrar deneyin.',
  },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// LOGIN
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: 'Geçersiz e-posta veya şifre formatı.',
      });
    }

    const result = await authService.login({
      ...validation.data,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.cookie('refreshToken', result.refreshToken, {
      ...refreshCookieOptions,
      expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    return res.json({
      message: 'Giriş başarılı.',
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (error) {
    if (error.message === 'E-posta veya şifre hatalı.') {
      return res.status(401).json({
        message: error.message,
      });
    }

    if (error.code === 'EMAIL_NOT_VERIFIED') {
      return res.status(403).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }

    // Hesap kilidi (authService.AccountLockedError)
    if (error.statusCode === 429 && error.retryAfterSeconds) {
      res.set('Retry-After', String(error.retryAfterSeconds));

      return res.status(429).json({
        message: error.message,
        retryAfterSeconds: error.retryAfterSeconds,
      });
    }

    next(error);
  }
});

// REFRESH TOKEN
router.post('/refresh', csrfProtection, async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        message: 'Refresh token bulunamadı.',
      });
    }

    const result = await authService.refreshSession({ refreshToken });

    res.cookie('refreshToken', result.refreshToken, {
      ...refreshCookieOptions,
      expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    return res.json({
      message: 'Token yenilendi.',
      data: {
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    // Eşzamanlı yenileme: çerez öbür isteğin yazdığı yeni token olabilir, silinmez.
    if (error.code === 'REFRESH_RACE') {
      return res.status(401).json({
        message: 'Oturum geçersiz veya süresi dolmuş.',
      });
    }

    if (
      error.message === 'Geçersiz veya süresi dolmuş oturum.' ||
      error.message === 'Refresh token gerekli.'
    ) {
      res.clearCookie('refreshToken', refreshCookieOptions);

      return res.status(401).json({
        message: 'Oturum geçersiz veya süresi dolmuş.',
      });
    }

    next(error);
  }
});

// LOGOUT
router.post('/logout', csrfProtection, async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (refreshToken) {
      await authService.logout({ refreshToken });
    }

    res.clearCookie('refreshToken', refreshCookieOptions);

    return res.json({
      message: 'Çıkış başarılı.',
    });
  } catch (error) {
    next(error);
  }
});

// Hesap bağlantısı uçları (K21–K22). IP başına sınır; aşılınca 429 RATE_LIMITED ve Retry-After.
// Sınırlar ortam değişkeniyle değiştirilebilir (15 dakikalık pencere).
function createAccountLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next, options) => {
      res.set('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      return res.status(options.statusCode).json({
        success: false,
        code: 'RATE_LIMITED',
        message: 'Çok fazla istek yapıldı. Lütfen 15 dakika sonra tekrar deneyin.',
      });
    },
  });
}

const forgotPasswordLimiter = createAccountLimiter(Number(process.env.FORGOT_PASSWORD_RATE_LIMIT || 10));
const accountTokenLimiter = createAccountLimiter(Number(process.env.ACCOUNT_TOKEN_RATE_LIMIT || 20));

// Kullanıcı oluşturmadaki parola kuralıyla aynı (userRoutes).
const passwordSchema = z.string().min(8).max(128);

const forgotPasswordSchema = z.object({ email: z.string().trim().email().max(254) });
const resetPasswordSchema = z.object({
  token: z.string().min(1).max(200),
  password: passwordSchema,
});

function validationError(res, message) {
  return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message });
}

function accountTokenError(error, res, next) {
  if (error.code === 'TOKEN_INVALID') {
    return res.status(400).json({ success: false, code: error.code, message: error.message });
  }
  return next(error);
}

const FORGOT_PASSWORD_MESSAGE =
  'Bu e-posta adresi kayıtlıysa parola sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol edin.';

// PAROLA SIFIRLAMA İSTEĞİ: hesap var olsun olmasın aynı yanıt.
router.post('/forgot-password', forgotPasswordLimiter, async (req, res, next) => {
  try {
    const validation = forgotPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return validationError(res, 'Geçerli bir e-posta adresi girin.');
    }

    await accountTokenService.requestPasswordReset({ email: validation.data.email });

    return res.json({ success: true, message: FORGOT_PASSWORD_MESSAGE });
  } catch (error) {
    return next(error);
  }
});

// YENİ PAROLA: tek seferlik bağlantıyla.
router.post('/reset-password', accountTokenLimiter, async (req, res, next) => {
  try {
    const validation = resetPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return validationError(res, 'Parola 8–128 karakter olmalıdır.');
    }

    await accountTokenService.resetPassword({ ...validation.data, ipAddress: req.ip });

    return res.json({
      success: true,
      message: 'Parolanız değiştirildi. Yeni parolanızla giriş yapabilirsiniz.',
    });
  } catch (error) {
    return accountTokenError(error, res, next);
  }
});

const verifyEmailSchema = z.object({ token: z.string().min(1).max(200) });

// E-POSTA DOĞRULAMA: tek seferlik bağlantıyla (K22).
router.post('/verify-email', accountTokenLimiter, async (req, res, next) => {
  try {
    const validation = verifyEmailSchema.safeParse(req.body);

    if (!validation.success) {
      return validationError(res, 'Doğrulama bağlantısı eksik.');
    }

    await accountTokenService.verifyEmail({ token: validation.data.token, ipAddress: req.ip });

    return res.json({
      success: true,
      message: 'E-posta adresiniz doğrulandı. Artık giriş yapabilirsiniz.',
    });
  } catch (error) {
    return accountTokenError(error, res, next);
  }
});

module.exports = router;
