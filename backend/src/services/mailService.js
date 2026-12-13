const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const prisma = require('../config/prisma');

const TIME_ZONE = 'Europe/Istanbul';
const MAX_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 1000;

const dateTimeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

let defaultTransport;

// SMTP bağlantı ayarları. SMTP_SECURE=false iken (587/STARTTLS) bağlantının şifreli olması
// requireTLS ile zorunlu tutulur: sunucu STARTTLS sunmazsa ya da araya giren biri bu teklifi
// silerse gönderim düz metne düşmez, hata verir. Böylece sıfırlama bağlantıları, QR kodları ve
// SMTP parolası açık metin gitmez. Varsayılan üretimde açık, geliştirmede kapalıdır (Mailpit
// STARTTLS sunmaz); SMTP_REQUIRE_TLS=true/false ile açıkça seçilebilir.
function smtpTransportOptions(env = process.env) {
  const secure = env.SMTP_SECURE === 'true';
  let requireTLS = env.NODE_ENV === 'production';

  if (env.SMTP_REQUIRE_TLS === 'true') {
    requireTLS = true;
  } else if (env.SMTP_REQUIRE_TLS === 'false') {
    requireTLS = false;
  }

  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure,
    // secure=true zaten baştan TLS'dir; requireTLS yalnızca STARTTLS yolunda anlamlıdır.
    requireTLS: !secure && requireTLS,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  };
}

// SMTP ayarı yoksa (ör. testler, SMTP'siz kurulum) null döner; davet yine oluşturulur, PENDING kalır.
function getDefaultTransport() {
  if (defaultTransport !== undefined) {
    return defaultTransport;
  }

  if (!process.env.SMTP_HOST) {
    defaultTransport = null;
    return defaultTransport;
  }

  defaultTransport = nodemailer.createTransport(smtpTransportOptions());

  return defaultTransport;
}

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
}

function formatVisitTime(start, end) {
  return `${dateTimeFormat.format(start)} – ${timeFormat.format(end)}`;
}

// Davet e-postası: zaman, ev sahibi ve iki QR (giriş, çıkış). QR'lar e-postaya PNG olarak
// gömülür (cid); dış bir sunucudan görsel yüklenmez.
async function buildInvitationEmail({
  visitorName,
  visitorEmail,
  hostName,
  purpose,
  scheduledStart,
  scheduledEnd,
  checkInQr,
  checkOutQr,
}) {
  const qrOptions = { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 320 };
  const [checkInImage, checkOutImage] = await Promise.all([
    QRCode.toBuffer(checkInQr, qrOptions),
    QRCode.toBuffer(checkOutQr, qrOptions),
  ]);

  const when = formatVisitTime(scheduledStart, scheduledEnd);

  const text = [
    `Merhaba ${visitorName},`,
    '',
    `${hostName} sizi Smart Office'e davet etti.`,
    '',
    `Zaman: ${when}`,
    `Ev sahibi: ${hostName}`,
    `Amaç: ${purpose}`,
    '',
    'Girişte resepsiyona "Giriş QR" kodunu, çıkışta "Çıkış QR" kodunu gösterin.',
    'Her kod yalnızca bir kez kullanılabilir. Lütfen yanınızda kimlik bulundurun.',
    '',
    'Bu e-posta otomatik gönderilmiştir.',
  ].join('\n');

  const qrBlock = (title, cid, note) => `
    <td style="padding:8px;text-align:center;vertical-align:top">
      <div style="font-weight:600;margin-bottom:6px">${title}</div>
      <img src="cid:${cid}" width="200" height="200" alt="${title}" style="display:block;margin:0 auto">
      <div style="font-size:12px;color:#555;margin-top:6px">${note}</div>
    </td>`;

  const html = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><title>Ziyaret daveti</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;line-height:1.5">
  <p>Merhaba ${escapeHtml(visitorName)},</p>
  <p><strong>${escapeHtml(hostName)}</strong> sizi Smart Office'e davet etti.</p>
  <table style="border-collapse:collapse;margin:12px 0">
    <tr><td style="padding:2px 12px 2px 0;color:#555">Zaman</td><td>${escapeHtml(when)}</td></tr>
    <tr><td style="padding:2px 12px 2px 0;color:#555">Ev sahibi</td><td>${escapeHtml(hostName)}</td></tr>
    <tr><td style="padding:2px 12px 2px 0;color:#555">Amaç</td><td>${escapeHtml(purpose)}</td></tr>
  </table>
  <table style="border-collapse:collapse"><tr>
    ${qrBlock('Giriş QR', 'qr-giris', 'Girişte resepsiyona gösterin')}
    ${qrBlock('Çıkış QR', 'qr-cikis', 'Çıkışta resepsiyona gösterin')}
  </tr></table>
  <p>Her kod yalnızca bir kez kullanılabilir. Lütfen yanınızda kimlik bulundurun.</p>
  <p style="font-size:12px;color:#777">Bu e-posta otomatik gönderilmiştir.</p>
</body>
</html>`;

  return {
    from: process.env.MAIL_FROM || 'Smart Office <no-reply@smartoffice.test>',
    to: visitorEmail,
    subject: `Ziyaret davetiniz: ${dateTimeFormat.format(scheduledStart)}`,
    text,
    html,
    attachments: [
      { filename: 'giris-qr.png', content: checkInImage, cid: 'qr-giris', contentType: 'image/png' },
      { filename: 'cikis-qr.png', content: checkOutImage, cid: 'qr-cikis', contentType: 'image/png' },
    ],
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Gönderim hatasında e-posta adresi ve QR değeri loglanmaz; yalnızca hata kodu yazılır
// (SMTP hata mesajları çoğu zaman alıcı adresini içerir).
function describeError(error) {
  return error?.responseCode ? `${error.code || 'SMTP'} ${error.responseCode}` : error?.code || 'UNKNOWN';
}

// Davet e-postasını artan beklemeyle (1 sn, 2 sn, ...) en fazla 3 kez dener.
// Başarıda davet SENT olur ve sentAt yazılır. Başarısızlıkta davet PENDING kalır.
// Hiçbir durumda hata fırlatmaz: davet kaydı e-posta yüzünden geri alınmamalıdır.
async function deliverInvitation(
  { invitationId, ...details },
  {
    transport = getDefaultTransport(),
    maxAttempts = MAX_ATTEMPTS,
    baseDelayMs = BASE_RETRY_DELAY_MS,
    sleep = wait,
    logger = console,
  } = {}
) {
  if (!transport) {
    logger.warn(`Davet e-postası gönderilmedi: SMTP ayarlı değil (davet ${invitationId}).`);
    return { sent: false, attempts: 0 };
  }

  let message;

  try {
    message = await buildInvitationEmail(details);
  } catch (error) {
    logger.error(`Davet e-postası hazırlanamadı (davet ${invitationId}): ${describeError(error)}`);
    return { sent: false, attempts: 0 };
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await transport.sendMail(message);
    } catch (error) {
      logger.warn(
        `Davet e-postası gönderilemedi (davet ${invitationId}, deneme ${attempt}/${maxAttempts}): ${describeError(error)}`
      );

      if (attempt < maxAttempts) {
        await sleep(baseDelayMs * 2 ** (attempt - 1));
      }
      continue;
    }

    try {
      // İptal edilmiş ya da süresi dolmuş davet SENT'e çevrilmez.
      await prisma.invitation.updateMany({
        where: { id: invitationId, status: { in: ['PENDING', 'SENT'] } },
        data: { status: 'SENT', sentAt: new Date() },
      });
    } catch (error) {
      logger.error(`Davet durumu güncellenemedi (davet ${invitationId}): ${describeError(error)}`);
    }

    return { sent: true, attempts: attempt };
  }

  return { sent: false, attempts: maxAttempts };
}

// Davet API'si (H3-3) bunu transaction tamamlandıktan sonra çağırır; isteği bekletmez.
function queueInvitationDelivery(input, options) {
  setImmediate(() => {
    deliverInvitation(input, options).catch(() => {});
  });
}

// Kargo bildirimi (PRC-02). Uygulama içi bildirimin yanında e-posta; kargo kaydından
// bağımsızdır: gönderilemezse yalnızca loglanır (alıcı adresi loglanmaz).
function buildParcelArrivedEmail({ recipientName, recipientEmail, carrier, description, arrivedAt }) {
  const when = dateTimeFormat.format(arrivedAt);
  const rows = [
    ['Geliş', when],
    ...(carrier ? [['Firma', carrier]] : []),
    ...(description ? [['Açıklama', description]] : []),
  ];

  const text = [
    `Merhaba ${recipientName},`,
    '',
    'Adınıza gelen bir kargo resepsiyonda sizi bekliyor.',
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'Teslim almak için resepsiyona uğrayabilirsiniz.',
    '',
    'Bu e-posta otomatik gönderilmiştir.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><title>Kargonuz geldi</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;line-height:1.5">
  <p>Merhaba ${escapeHtml(recipientName)},</p>
  <p>Adınıza gelen bir kargo resepsiyonda sizi bekliyor.</p>
  <table style="border-collapse:collapse;margin:12px 0">
    ${rows
      .map(
        ([label, value]) =>
          `<tr><td style="padding:2px 12px 2px 0;color:#555">${label}</td><td>${escapeHtml(value)}</td></tr>`
      )
      .join('\n    ')}
  </table>
  <p>Teslim almak için resepsiyona uğrayabilirsiniz.</p>
  <p style="font-size:12px;color:#777">Bu e-posta otomatik gönderilmiştir.</p>
</body>
</html>`;

  return {
    from: process.env.MAIL_FROM || 'Smart Office <no-reply@smartoffice.test>',
    to: recipientEmail,
    subject: 'Kargonuz resepsiyonda',
    text,
    html,
  };
}

// En fazla 3 deneme, artan bekleme. Hiçbir durumda hata fırlatmaz.
async function deliverParcelNotice(
  { parcelId, ...details },
  {
    transport = getDefaultTransport(),
    maxAttempts = MAX_ATTEMPTS,
    baseDelayMs = BASE_RETRY_DELAY_MS,
    sleep = wait,
    logger = console,
  } = {}
) {
  if (!transport) return { sent: false, attempts: 0 };

  const message = buildParcelArrivedEmail(details);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await transport.sendMail(message);
      return { sent: true, attempts: attempt };
    } catch (error) {
      logger.warn(
        `Kargo e-postası gönderilemedi (kargo ${parcelId}, deneme ${attempt}/${maxAttempts}): ${describeError(error)}`
      );
      if (attempt < maxAttempts) await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
  return { sent: false, attempts: maxAttempts };
}

function queueParcelNotice(input, options) {
  setImmediate(() => {
    deliverParcelNotice(input, options).catch(() => {});
  });
}

// Hesap e-postaları (Hafta 7): parola sıfırlama ve e-posta doğrulama. Bağlantı yalnızca
// e-postanın gövdesinde bulunur; gönderim hatasında da loglanmaz.
const ACCOUNT_MAIL_TEXTS = {
  PASSWORD_RESET: {
    subject: 'Parola sıfırlama isteği',
    intro: 'Hesabınız için parola sıfırlama isteği aldık.',
    action: 'Yeni parola belirle',
    validity: 'Bağlantı 30 dakika geçerlidir ve yalnızca bir kez kullanılabilir.',
    ignore: 'Bu isteği siz yapmadıysanız e-postayı yok sayabilirsiniz; parolanız değişmez.',
  },
  EMAIL_VERIFICATION: {
    subject: 'E-posta adresinizi doğrulayın',
    intro: 'Smart Office hesabınız oluşturuldu. Giriş yapabilmek için e-posta adresinizi doğrulayın.',
    action: 'E-postamı doğrula',
    validity: 'Bağlantı 24 saat geçerlidir ve yalnızca bir kez kullanılabilir.',
    ignore: 'Bu hesabı siz beklemiyorsanız yöneticinize haber verin.',
  },
};

function buildAccountEmail({ purpose, recipientName, recipientEmail, link }) {
  const texts = ACCOUNT_MAIL_TEXTS[purpose];

  if (!texts) {
    throw new Error(`Bilinmeyen hesap e-postası türü: ${purpose}`);
  }

  const text = [
    `Merhaba ${recipientName},`,
    '',
    texts.intro,
    '',
    `${texts.action}: ${link}`,
    '',
    texts.validity,
    texts.ignore,
    '',
    'Bu e-posta otomatik gönderilmiştir.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><title>${escapeHtml(texts.subject)}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;line-height:1.5">
  <p>Merhaba ${escapeHtml(recipientName)},</p>
  <p>${escapeHtml(texts.intro)}</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:6px">${escapeHtml(texts.action)}</a></p>
  <p style="font-size:13px;color:#555">Düğme çalışmazsa bu adresi tarayıcınıza yapıştırın:<br>${escapeHtml(link)}</p>
  <p>${escapeHtml(texts.validity)}<br>${escapeHtml(texts.ignore)}</p>
  <p style="font-size:12px;color:#777">Bu e-posta otomatik gönderilmiştir.</p>
</body>
</html>`;

  return {
    from: process.env.MAIL_FROM || 'Smart Office <no-reply@smartoffice.test>',
    to: recipientEmail,
    subject: texts.subject,
    text,
    html,
  };
}

// En fazla 3 deneme, artan bekleme. Hiçbir durumda hata fırlatmaz.
// SMTP yoksa bağlantı yalnızca NODE_ENV=development iken loglanır (yerel deneme için);
// test ve üretimde bağlantı hiçbir yere yazılmaz.
async function deliverAccountEmail(
  { userId, ...details },
  {
    transport = getDefaultTransport(),
    maxAttempts = MAX_ATTEMPTS,
    baseDelayMs = BASE_RETRY_DELAY_MS,
    sleep = wait,
    logger = console,
  } = {}
) {
  if (!transport) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn(`SMTP ayarlı değil. Geliştirme bağlantısı (${details.purpose}, kullanıcı ${userId}): ${details.link}`);
    }
    return { sent: false, attempts: 0 };
  }

  const message = buildAccountEmail(details);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await transport.sendMail(message);
      return { sent: true, attempts: attempt };
    } catch (error) {
      logger.warn(
        `Hesap e-postası gönderilemedi (${details.purpose}, kullanıcı ${userId}, deneme ${attempt}/${maxAttempts}): ${describeError(error)}`
      );
      if (attempt < maxAttempts) await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
  return { sent: false, attempts: maxAttempts };
}

function queueAccountEmail(input, options) {
  setImmediate(() => {
    deliverAccountEmail(input, options).catch(() => {});
  });
}

module.exports = {
  smtpTransportOptions,
  buildInvitationEmail,
  deliverInvitation,
  queueInvitationDelivery,
  formatVisitTime,
  escapeHtml,
  buildParcelArrivedEmail,
  deliverParcelNotice,
  queueParcelNotice,
  buildAccountEmail,
  deliverAccountEmail,
  queueAccountEmail,
};
