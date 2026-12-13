jest.mock('../src/config/prisma', () => ({
  invitation: { updateMany: jest.fn() },
}));

const QRCode = require('qrcode');
const prisma = require('../src/config/prisma');
const {
  buildInvitationEmail,
  deliverInvitation,
  queueInvitationDelivery,
  formatVisitTime,
  escapeHtml,
} = require('../src/services/mailService');

const CHECK_IN_QR = 'aos1.11111111-1111-4111-8111-111111111111.Z2lyaXMtZ2l6bGktZGVnZXItMzItYmF5dA';
const CHECK_OUT_QR = 'aos1.22222222-2222-4222-8222-222222222222.Y2lraXMtZ2l6bGktZGVnZXItMzItYmF5dA';
const VISITOR_EMAIL = 'ziyaretci@ornek.test';

const details = {
  visitorName: 'Çağrı Şükrü Öztürk',
  visitorEmail: VISITOR_EMAIL,
  hostName: 'İlknur Güneş',
  purpose: 'Proje toplantısı',
  scheduledStart: new Date('2026-12-04T07:00:00Z'), // 10:00 İstanbul
  scheduledEnd: new Date('2026-12-04T08:30:00Z'), // 11:30 İstanbul
  checkInQr: CHECK_IN_QR,
  checkOutQr: CHECK_OUT_QR,
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function fakeTransport(results = []) {
  const queue = [...results];
  return {
    sendMail: jest.fn(async () => {
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return { messageId: 'test' };
    }),
  };
}

function smtpError() {
  const error = new Error(`Can't send mail - all recipients were rejected: 550 <${VISITOR_EMAIL}>`);
  error.code = 'EENVELOPE';
  error.responseCode = 550;
  return error;
}

// PNG kodlaması Jest ortamında yavaş (~0,6 sn/görsel) ve tüm testler birlikte koşarken
// 5 sn sınırını aşabiliyor (#87). Görsel yalnızca "gerçek QR görseli" testinde üretilir;
// diğer testlerde sahte PNG kullanılır (imza + QR değeri, iki görsel birbirinden farklı olsun).
function useFakeQrImages() {
  return jest.spyOn(QRCode, 'toBuffer').mockImplementation(async (value) => {
    if (!value) throw new Error('No input text');
    return Buffer.concat([PNG_SIGNATURE, Buffer.from(value)]);
  });
}

function silentLogger() {
  return { warn: jest.fn(), error: jest.fn(), info: jest.fn() };
}

describe('mailService (#62)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.invitation.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('buildInvitationEmail', () => {
    beforeEach(() => {
      useFakeQrImages();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test('Zaman, ev sahibi, amaç ve iki QR görseli içermeli', async () => {
      const message = await buildInvitationEmail(details);

      expect(message.to).toBe(VISITOR_EMAIL);
      expect(message.subject).toContain('4 Aralık 2026');
      expect(message.text).toContain('İlknur Güneş');
      expect(message.text).toContain('Proje toplantısı');
      expect(message.text).toContain('10:00');
      expect(message.text).toContain('11:30');

      expect(message.attachments).toHaveLength(2);
      const [checkIn, checkOut] = message.attachments;
      expect(checkIn).toMatchObject({ cid: 'qr-giris', contentType: 'image/png' });
      expect(checkOut).toMatchObject({ cid: 'qr-cikis', contentType: 'image/png' });
      expect(checkIn.content.subarray(0, 4)).toEqual(PNG_SIGNATURE);
      expect(checkOut.content.subarray(0, 4)).toEqual(PNG_SIGNATURE);
      expect(checkIn.content.equals(checkOut.content)).toBe(false);

      expect(message.html).toContain('cid:qr-giris');
      expect(message.html).toContain('cid:qr-cikis');
      expect(QRCode.toBuffer).toHaveBeenCalledWith(CHECK_IN_QR, expect.any(Object));
      expect(QRCode.toBuffer).toHaveBeenCalledWith(CHECK_OUT_QR, expect.any(Object));
    });

    test('Türkçe karakterler bozulmadan yazılmalı', async () => {
      const message = await buildInvitationEmail(details);

      expect(message.text).toContain('Merhaba Çağrı Şükrü Öztürk,');
      expect(message.html).toContain('Çağrı Şükrü Öztürk');
      expect(message.html).toContain('<meta charset="utf-8">');
      expect(message.html).toContain('lang="tr"');
    });

    test('QR değeri e-posta metninde ya da HTML de düz yazı olarak yer almamalı', async () => {
      const message = await buildInvitationEmail(details);

      for (const qr of [CHECK_IN_QR, CHECK_OUT_QR]) {
        expect(message.text).not.toContain(qr);
        expect(message.html).not.toContain(qr);
        expect(message.subject).not.toContain(qr);
      }
    });

    test('Ziyaretçinin girdiği HTML çalıştırılamaz olmalı', async () => {
      const message = await buildInvitationEmail({
        ...details,
        visitorName: '<script>alert(1)</script>',
        purpose: '<img src=x onerror=alert(1)>',
      });

      expect(message.html).not.toContain('<script>');
      expect(message.html).not.toContain('<img src=x');
      expect(message.html).toContain('&lt;script&gt;');
    });
  });

  // Tek gerçek üretim: kütüphane ve seçenekler gerçekten geçerli bir PNG çıkarıyor mu?
  test(
    'Gerçek QR görseli geçerli ve birbirinden farklı PNG olmalı',
    async () => {
      const message = await buildInvitationEmail(details);
      const [checkIn, checkOut] = message.attachments;

      expect(checkIn.content.subarray(0, 4)).toEqual(PNG_SIGNATURE);
      expect(checkOut.content.subarray(0, 4)).toEqual(PNG_SIGNATURE);
      expect(checkIn.content.length).toBeGreaterThan(100);
      expect(checkIn.content.equals(checkOut.content)).toBe(false);
    },
    15000
  );

  test('formatVisitTime İstanbul saatine göre biçimlendirmeli', () => {
    // 21:30 UTC, İstanbul'da ertesi gün 00:30
    const text = formatVisitTime(new Date('2026-12-04T21:30:00Z'), new Date('2026-12-04T22:00:00Z'));

    expect(text).toContain('5 Aralık 2026');
    expect(text).toContain('00:30');
    expect(text).toContain('01:00');
  });

  test('escapeHtml özel karakterleri kaçırmalı', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;'
    );
    expect(escapeHtml(null)).toBe('');
  });

  describe('deliverInvitation', () => {
    beforeEach(() => {
      useFakeQrImages();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test('Başarılı gönderimde davet SENT olmalı ve sentAt yazılmalı', async () => {
      const transport = fakeTransport();
      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport, logger: silentLogger() }
      );

      expect(result).toEqual({ sent: true, attempts: 1 });
      expect(transport.sendMail).toHaveBeenCalledTimes(1);
      expect(prisma.invitation.updateMany).toHaveBeenCalledWith({
        where: { id: 'inv-1', status: { in: ['PENDING', 'SENT'] } },
        data: { status: 'SENT', sentAt: expect.any(Date) },
      });
    });

    test('Geçici hatada artan beklemeyle yeniden denemeli', async () => {
      const transport = fakeTransport([smtpError(), smtpError()]);
      const sleep = jest.fn().mockResolvedValue();

      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport, sleep, baseDelayMs: 1000, logger: silentLogger() }
      );

      expect(result).toEqual({ sent: true, attempts: 3 });
      expect(sleep.mock.calls).toEqual([[1000], [2000]]);
      expect(prisma.invitation.updateMany).toHaveBeenCalledTimes(1);
    });

    test('3 deneme de başarısızsa davet PENDING kalmalı, hata fırlatılmamalı', async () => {
      const transport = fakeTransport([smtpError(), smtpError(), smtpError()]);
      const sleep = jest.fn().mockResolvedValue();
      const logger = silentLogger();

      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport, sleep, logger }
      );

      expect(result).toEqual({ sent: false, attempts: 3 });
      expect(transport.sendMail).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenCalledTimes(2);
      expect(prisma.invitation.updateMany).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(3);
    });

    test('Loglarda e-posta adresi ve QR değeri bulunmamalı', async () => {
      const transport = fakeTransport([smtpError(), smtpError(), smtpError()]);
      const logger = silentLogger();

      await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport, sleep: async () => {}, logger }
      );

      const logged = JSON.stringify([logger.warn.mock.calls, logger.error.mock.calls]);
      expect(logged).toContain('inv-1');
      expect(logged).toContain('550');
      expect(logged).not.toContain(VISITOR_EMAIL);
      expect(logged).not.toContain(CHECK_IN_QR);
      expect(logged).not.toContain(CHECK_OUT_QR);
      expect(logged).not.toContain('Çağrı');
    });

    test('SMTP ayarlı değilse göndermeden PENDING bırakmalı', async () => {
      const logger = silentLogger();

      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport: null, logger }
      );

      expect(result).toEqual({ sent: false, attempts: 0 });
      expect(prisma.invitation.updateMany).not.toHaveBeenCalled();
      expect(logger.warn.mock.calls[0][0]).toContain('SMTP ayarlı değil');
    });

    test('Durum güncellemesi başarısız olsa da gönderim başarılı sayılmalı ve hata fırlatılmamalı', async () => {
      prisma.invitation.updateMany.mockRejectedValue(Object.assign(new Error('db'), { code: 'P1001' }));
      const logger = silentLogger();

      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details },
        { transport: fakeTransport(), logger }
      );

      expect(result).toEqual({ sent: true, attempts: 1 });
      expect(logger.error.mock.calls[0][0]).toContain('P1001');
    });

    test('QR görseli üretilemezse göndermeden PENDING bırakmalı', async () => {
      const transport = fakeTransport();
      const logger = silentLogger();

      const result = await deliverInvitation(
        { invitationId: 'inv-1', ...details, checkInQr: '' },
        { transport, logger }
      );

      expect(result).toEqual({ sent: false, attempts: 0 });
      expect(transport.sendMail).not.toHaveBeenCalled();
    });
  });

  test('queueInvitationDelivery isteği bekletmeden arka planda göndermeli', async () => {
    jest.spyOn(QRCode, 'toBuffer').mockResolvedValue(PNG_SIGNATURE);
    const transport = fakeTransport();

    queueInvitationDelivery(
      { invitationId: 'inv-1', ...details },
      { transport, logger: silentLogger() }
    );
    expect(transport.sendMail).not.toHaveBeenCalled();

    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });
});

describe('Kargo e-postası (#122)', () => {
  const { buildParcelArrivedEmail, deliverParcelNotice } = require('../src/services/mailService');
  const details = {
    parcelId: 'p-1',
    recipientName: 'Ayşe Çınar',
    recipientEmail: 'ayse@smartoffice.test',
    carrier: 'Hızlı <Kargo>',
    description: 'Küçük paket',
    arrivedAt: new Date('2026-12-21T07:05:00Z'),
  };

  test('alıcı, İstanbul saatiyle geliş, firma ve açıklama; HTML kaçışlı', () => {
    const message = buildParcelArrivedEmail(details);
    expect(message).toMatchObject({ to: 'ayse@smartoffice.test', subject: 'Kargonuz resepsiyonda' });
    expect(message.text).toContain('Merhaba Ayşe Çınar');
    expect(message.text).toContain('10:05');
    expect(message.text).toContain('Firma: Hızlı <Kargo>');
    expect(message.html).toContain('Hızlı &lt;Kargo&gt;');
    expect(message.html).not.toContain('<Kargo>');
  });

  test('geçici hatada yeniden dener, hiçbir durumda hata fırlatmaz, adres loglanmaz', async () => {
    const logger = { warn: jest.fn(), error: jest.fn() };
    const transport = { sendMail: jest.fn().mockRejectedValueOnce(Object.assign(new Error('ayse@smartoffice.test reddedildi'), { code: 'EENVELOPE' })).mockResolvedValue({}) };
    await expect(deliverParcelNotice(details, { transport, sleep: async () => {}, logger })).resolves.toEqual({ sent: true, attempts: 2 });

    const failing = { sendMail: jest.fn().mockRejectedValue(new Error('ayse@smartoffice.test')) };
    await expect(deliverParcelNotice(details, { transport: failing, sleep: async () => {}, logger })).resolves.toEqual({ sent: false, attempts: 3 });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('ayse@');
  });

  test('SMTP ayarlı değilse göndermeden döner', async () => {
    await expect(deliverParcelNotice(details, { transport: null })).resolves.toEqual({ sent: false, attempts: 0 });
  });
});

describe('Hesap e-postaları (#141, #142)', () => {
  const { buildAccountEmail, deliverAccountEmail } = require('../src/services/mailService');
  const LINK = 'http://localhost:5173/reset-password?token=abc_DEF-123';
  const input = {
    userId: 'u1',
    purpose: 'PASSWORD_RESET',
    recipientName: 'Ayşe <Deneme>',
    recipientEmail: 'ayse@ornek.test',
    link: LINK,
  };

  test('bağlantı, süre ve uyarı metni bulunmalı; HTML kaçışlı olmalı', () => {
    const mail = buildAccountEmail(input);
    expect(mail.to).toBe('ayse@ornek.test');
    expect(mail.subject).toBe('Parola sıfırlama isteği');
    expect(mail.text).toContain(LINK);
    expect(mail.text).toContain('30 dakika');
    expect(mail.html).toContain('Ayşe &lt;Deneme&gt;');

    const verify = buildAccountEmail({ ...input, purpose: 'EMAIL_VERIFICATION' });
    expect(verify.text).toContain('24 saat');
    expect(() => buildAccountEmail({ ...input, purpose: 'BILINMEYEN' })).toThrow();
  });

  test('gönderim hatasında bağlantı ve adres loglanmamalı; hata fırlatmamalı', async () => {
    const transport = { sendMail: jest.fn().mockRejectedValue(Object.assign(new Error(`ret ${input.recipientEmail}`), { code: 'EENVELOPE' })) };
    const logger = { warn: jest.fn(), error: jest.fn() };
    const result = await deliverAccountEmail(input, { transport, logger, sleep: async () => {} });

    expect(result).toEqual({ sent: false, attempts: 3 });
    const logged = logger.warn.mock.calls.flat().join(' ');
    expect(logged).not.toContain('abc_DEF-123');
    expect(logged).not.toContain('ayse@ornek.test');
  });

  test('SMTP yoksa bağlantı yalnızca geliştirme ortamında loglanmalı', async () => {
    const logger = { warn: jest.fn() };
    const previous = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'test';
      await deliverAccountEmail(input, { transport: null, logger });
      expect(logger.warn).not.toHaveBeenCalled();

      process.env.NODE_ENV = 'development';
      await deliverAccountEmail(input, { transport: null, logger });
      expect(logger.warn.mock.calls[0][0]).toContain(LINK);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});

describe('SMTP bağlantı ayarları: STARTTLS düşürmeye karşı (güvenlik taraması F4)', () => {
  const { smtpTransportOptions } = require('../src/services/mailService');
  const base = { SMTP_HOST: 'smtp.ornek.test', SMTP_PORT: '587', SMTP_SECURE: 'false' };

  test('üretimde 587/STARTTLS bağlantısı şifreleme zorunlu (requireTLS) açılmalı', () => {
    const options = smtpTransportOptions({ ...base, NODE_ENV: 'production' });
    expect(options).toMatchObject({ host: 'smtp.ornek.test', port: 587, secure: false, requireTLS: true });
  });

  test('geliştirmede varsayılan kapalı olmalı (Mailpit STARTTLS sunmaz)', () => {
    expect(smtpTransportOptions({ ...base, NODE_ENV: 'development', SMTP_PORT: '1025' }).requireTLS).toBe(false);
  });

  test('SMTP_REQUIRE_TLS ortamdan bağımsız olarak açıkça seçilebilmeli', () => {
    expect(smtpTransportOptions({ ...base, NODE_ENV: 'development', SMTP_REQUIRE_TLS: 'true' }).requireTLS).toBe(true);
    expect(smtpTransportOptions({ ...base, NODE_ENV: 'production', SMTP_REQUIRE_TLS: 'false' }).requireTLS).toBe(false);
  });

  test('SMTP_SECURE=true baştan TLS olduğundan requireTLS gerekmez', () => {
    expect(smtpTransportOptions({ ...base, SMTP_SECURE: 'true', SMTP_PORT: '465', NODE_ENV: 'production' })).toMatchObject({
      secure: true,
      requireTLS: false,
      port: 465,
    });
  });

  test('kullanıcı adı yoksa kimlik bilgisi gönderilmemeli', () => {
    expect(smtpTransportOptions(base).auth).toBeUndefined();
    expect(smtpTransportOptions({ ...base, SMTP_USER: 'u', SMTP_PASS: 'p' }).auth).toEqual({ user: 'u', pass: 'p' });
  });
});
