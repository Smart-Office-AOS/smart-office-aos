
// Log satırına kişisel veri düşmesin (#150, KVKK):
// - yol sorgu dizesi olmadan yazılır (ör. ?search=ad@ornek.com loglanmaz),
// - Prisma hatalarının mesajı sorgu argümanlarını (e-posta, ad) içerebildiği için
//   yalnızca hata türü ve kodu yazılır.
function logSummary(err, req) {
  const isPrisma = typeof err?.name === 'string' && err.name.startsWith('PrismaClient');
  return {
    message: isPrisma ? [err.name, err.code].filter(Boolean).join(' ') : err?.message,
    method: req.method,
    path: `${req.baseUrl ?? ''}${req.path ?? ''}` || req.originalUrl?.split('?')[0],
  };
}

function errorMiddleware(err, req, res, next) {
  console.error('API Hatası:', logSummary(err, req));

  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || err.status || 500;

  const safeStatusCode =
    Number.isInteger(statusCode) &&
    statusCode >= 400 &&
    statusCode <= 599
      ? statusCode
      : 500;

  const message =
    safeStatusCode === 500
      ? 'Sunucu hatası oluştu.'
      : err.message || 'Bir hata oluştu.';

  const body = {
    success: false,
    message,
  };

  // İş kuralı hata kodu (ör. QR_EXPIRED, INVALID_STATE) istemciye iletilir;
  // ekranlar mesajı bu koda göre seçer (API sözleşmesi K5). 500'lerde ve
  // veritabanı kodlarında (ör. Prisma P2002) gönderilmez.
  if (
    safeStatusCode < 500 &&
    typeof err.code === 'string' &&
    /^[A-Z][A-Z_]*$/.test(err.code)
  ) {
    body.code = err.code;
  }

  return res.status(safeStatusCode).json(body);
}

module.exports = errorMiddleware;
