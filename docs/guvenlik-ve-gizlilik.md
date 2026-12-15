# Güvenlik ve gizlilik

Bu belge H9-7 ([#171](https://github.com/Smart-Office-AOS/smart-office-aos/issues/171)) kapsamında yazıldı. Uygulamanın kimlik doğrulama, yetki, kişisel veri ve saklama kurallarını tek yerde toplar. Ayrıca OWASP Top 10 (2021) gözden geçirmesini, `npm audit` sonuçlarını ve bilinen sınırları içerir.

Değerler koddan okundu; her satırda kaynak dosya yazılıdır. `.env` ile değişebilen değerler "varsayılan" olarak belirtilmiştir. Testlerle doğrulanan güvenlik vakaları ve bulunan açıklar [Güvenlik testleri](test/guvenlik-testleri.md) belgesindedir; burada tekrar edilmez.

> **KVKK uyarısı:** Bu belge yazılımın ne yaptığını anlatır, hukuki görüş değildir. Aydınlatma metinleri, saklama süreleri ve talep yanıt süresi (30 gün) yetkili bir KVKK danışmanı tarafından doğrulanmalıdır. Belge, uygulamanın mevzuata uygunluğu hakkında bir iddia taşımaz.

## İçindekiler

1. [Kimlik doğrulama](#1-kimlik-doğrulama)
2. [Belirteçler ve çerezler](#2-belirteçler-ve-çerezler)
3. [Yetki](#3-yetki)
4. [Hız sınırları](#4-hız-sınırları)
5. [Girdi, çıktı ve HTTP başlıkları](#5-girdi-çıktı-ve-http-başlıkları)
6. [Kişisel veri envanteri](#6-kişisel-veri-envanteri)
7. [Saklama ve anonimleştirme (K23)](#7-saklama-ve-anonimleştirme-k23)
8. [KVKK talepleri (K24)](#8-kvkk-talepleri-k24)
9. [Log ve denetim kaydı](#9-log-ve-denetim-kaydı)
10. [Yedeklerin korunması](#10-yedeklerin-korunması)
11. [OWASP Top 10 (2021) gözden geçirmesi](#11-owasp-top-10-2021-gözden-geçirmesi)
12. [Bağımlılık taraması (`npm audit`)](#12-bağımlılık-taraması-npm-audit)
13. [Otomatik güvenlik taraması](#13-otomatik-güvenlik-taraması)
14. [Bilinen sınırlar](#14-bilinen-sınırlar)

## 1. Kimlik doğrulama

| Konu | Kural | Kaynak |
|---|---|---|
| Parola saklama | bcrypt, 12 tur. Özetleme ayrı bir iş parçacığında yapılır, istek döngüsünü bloklamaz | `backend/src/services/userService.js`, `passwordHasher.js` |
| Kullanıcı adı tahmini | Olmayan e-postayla girişte de sahte bir özet karşılaştırılır; mesaj aynıdır, yanıt süresi yakındır | `authService.js` (`DUMMY_PASSWORD_HASH`) |
| Hesap kilidi | Aynı e-posta ve IP için 15 dakikada 5 başarısız denemeden sonra 15 dakika kilit; e-posta için bütün IP'lerden toplam 50 hatada her IP için kilit. Başarılı parola sıfırlama sayacı sıfırlar | `authService.js` (`MAX_FAILED_ATTEMPTS`, `LOCK_DURATION_MS`) |
| Pasif hesap ve roller | Pasife alınan ya da silinen kullanıcının erişim belirteci bir sonraki istekte `401` alır. Hesap durumu ve roller her istekte tek sorguyla veritabanından okunur | `authMiddleware.js`, `accountStatus.js` |
| Parola sıfırlama | Tek kullanımlık bağlantı, 30 dakika geçerli. Var olmayan e-posta için de aynı yanıt; yanıt en az 300 ms sürer | `accountTokenService.js` |
| E-posta doğrulama | Tek kullanımlık bağlantı, 24 saat geçerli. Eşzamanlı kullanımda yalnızca biri başarılı olur | `accountTokenService.js` |
| Bağlantı belirteçleri | Veritabanında SHA-256 özeti tutulur, düz değer tutulmaz | `accountTokenService.js` |
| Kiosk cihazı | `X-Kiosk-Key` başlığı; veritabanında SHA-256 özeti. Pasif cihaz reddedilir | `kioskMiddleware.js`, `kioskDeviceService.js` |

## 2. Belirteçler ve çerezler

| Belirteç | Ömür | Nerede tutulur | Kaynak |
|---|---|---|---|
| Erişim belirteci (JWT) | 15 dakika | Tarayıcı belleği. `localStorage` ya da `sessionStorage`'a yazılmaz | `backend/src/config/jwt.js`, `frontend/src/api/auth.js` |
| Yenileme belirteci | 7 gün | `refreshToken` çerezi; veritabanında yalnızca SHA-256 özeti | `authService.js`, `authRoutes.js` |
| Ziyaret QR kodu | Ziyaret penceresi | Davet e-postası; veritabanında özet, karşılaştırma sabit sürede (`timingSafeEqual`) | `qrTokenService.js` |
| Devam QR kodu | Kısa süreli, sürekli yenilenir | Giriş ekranı; veritabanına yazılmaz, HMAC-SHA256 imzası ve süresiyle doğrulanır, imza sabit sürede karşılaştırılır | `attendanceQrService.js` |
| Kiosk anahtarı | Cihaz pasife alınana kadar | Kiosk tarayıcısının `localStorage`'ı | `frontend/src/api/kiosk.js` |

- JWT HMAC ile imzalanır (`JWT_SECRET`, en az 32 karakter; anahtar yoksa ya da kısaysa sunucu açılmaz). Koddaki gizli anahtarlar için yedek (varsayılan) değer yoktur. Devam QR imza anahtarı `JWT_SECRET`'tan HKDF ile türetilir; JWT ile aynı anahtar kullanılmaz (`backend/src/config/attendance.js`). `jwt.verify` çağrısında `algorithms` seçeneği verilmez. Kullanılan `jsonwebtoken` 9 sürümü gizli bir anahtarla doğrularken yalnızca HMAC algoritmalarını kabul eder; `alg: none` ve başka anahtarla imzalanmış belirteçlerin reddi testlidir ([Güvenlik testleri §3](test/guvenlik-testleri.md#3-belirteç-istek-kaynağı-ve-hız-sınırı)). Algoritmanın açıkça yazılması teslim sonrası için önerilen bir sertleştirmedir.
- Çerez seçenekleri: `httpOnly`, üretimde `secure`, `sameSite: 'strict'`, `path: '/api/auth'`. Çerez yalnızca yenileme ve çıkış uçlarına gider.
- **Döndürme:** her yenilemede yeni belirteç verilir, eskisi iptal edilir. İptal edilmiş bir belirteç 30 saniyelik pencereden sonra tekrar gelirse çalınmış sayılır ve kullanıcının bütün açık oturumları kapatılır. 30 saniye, aynı tarayıcının iki sekmesinin eşzamanlı yenilemesi içindir (`authService.js`, `ROTATION_GRACE_MS`).
- **CSRF:** yenileme ve çıkış uçları `Origin` başlığını `ALLOWED_ORIGINS` listesiyle karşılaştırır; listede olmayan köken `403` alır (`csrfMiddleware.js`). Diğer uçlar çerez değil `Authorization` başlığı kullandığı için CSRF'ye açık değildir.

## 3. Yetki

- Roller: `ADMIN`, `DEPT_MANAGER`, `EMPLOYEE`, `RECEPTION`. Uç nokta başına rol tablosu [Rol ve yetki matrisi](rol-yetki-matrisi.md) belgesindedir.
- Rol kontrolü her uçta `authorizeRoles` ile yapılır. Bütün uçların rol kapsamı (oturumsuz `401`, yanlış rol `403`) `backend/tests/integration/routeAccess.int.test.js` ile doğrulanır. Aynı tablo OpenAPI belgesindeki `x-roles` alanıyla da karşılaştırılır (`backend/tests/openapi.test.js`).
- Kayıt sahipliği ve departman kapsamı servis katmanında uygulanır. Yetkisiz erişim, kaydın varlığını sızdırmamak için `404` döner (SEC-02). Kapsamın uç nokta listesi [Güvenlik testleri §5](test/guvenlik-testleri.md#5-sahiplik-idor-kapsamı) belgesindedir.
- Roller erişim belirtecinden değil, hesap durumuyla aynı sorguda her istekte veritabanından okunur (`backend/src/services/accountStatus.js`, H9-8). Kaldırılan ya da eklenen rol bir sonraki istekte etkilidir; belirteçte olup veritabanında olmayan rol yetki vermez (`securityEdges.int.test.js`). Arayüzdeki menü, kullanıcı bilgisi yeniden alınana kadar (sayfa yenilemesi ya da yeniden giriş) eski rollere göre görünebilir; API ise her istekte yeni rolleri uygular.

## 4. Hız sınırları

| Uç | Sınır (varsayılan) | Anahtar | Kaynak |
|---|---|---|---|
| `POST /auth/login` | 15 dakikada 20 istek; başarılı girişler sayılmaz. `LOGIN_RATE_LIMIT` yalnızca test ortamları içindir | IP | `authRoutes.js` |
| `POST /auth/forgot-password` | 15 dakikada 10 istek, `429` ile `Retry-After` | IP | `authRoutes.js` |
| Sıfırlama ve doğrulama bağlantısı uçları | 15 dakikada 20 istek, `Retry-After` | IP | `authRoutes.js` |
| Kiosk uçları | Dakikada 30 istek | Cihaz | `kioskMiddleware.js` |
| `POST /visits`, `POST /visits/:id/resend` | 15 dakikada 30 istek, ikisi aynı sayaçta (`INVITATION_RATE_LIMIT`); `429 RATE_LIMITED` ile `Retry-After` | Kullanıcı | `visitRoutes.js` |
| `GET /reports/:type/export` | Dakikada 10 indirme (`REPORT_EXPORT_RATE_LIMIT_PER_MINUTE`) ve aynı anda tek indirme; `429 RATE_LIMITED` ile `Retry-After` | Kullanıcı | `reportRoutes.js` |
| Hesap kilidi | 15 dakikada 5 başarısız deneme; e-posta için bütün IP'lerden toplam 50 (`LOGIN_ACCOUNT_MAX_FAILURES`) | E-posta ve IP; e-posta | `authService.js` |

IP adresi ters vekil arkasında `TRUST_PROXY` ayarına göre okunur. Hesap kilidi de bu IP'ye dayanır. Ayar yanlışsa ya da uygulama portu dışarıya açıksa istemci `X-Forwarded-For` ile IP'sini değiştirip sınırı aşabilir; ayar hiç verilmezse bütün istekler vekilin IP'sinden gelir ve kilit yine e-posta başına çalışır; kurulum bunu kapatmayı anlatır ([Kurulum, üretim bölümü](kurulum.md)). Sınırlar bellekte tutulur; birden fazla backend kopyası çalıştırılırsa her kopya ayrı sayar.

## 5. Girdi, çıktı ve HTTP başlıkları

- **Doğrulama:** bütün gövde, sorgu ve yol parametreleri Zod şemalarıyla doğrulanır. Kullanıcı, departman, ziyaret ve denetim kaydı uçlarının şemaları bilinmeyen alanı reddeder (`strict`); diğer uçlarda bilinmeyen alanlar Zod varsayılanıyla atılır ve işleme girmez. Liste uçlarında `page` ve `limit` sınırlıdır.
- **Gövde boyutu:** `express.json` varsayılanı 100 KB; aşınca `413`. nginx `client_max_body_size 1m`.
- **SQL:** sorgular Prisma ile yapılır. Dört dosyadaki ham sorgular (`retentionService.js`, `emergencyService.js`, `accountStatus.js`, `reportService.js`) Prisma'nın parametreli `$queryRaw` şablonunu kullanır; `$queryRawUnsafe` yoktur.
- **Elektronik tablo formülü:** Excel dışa aktarımında `=`, `+`, `-`, `@`, sekme ve satır başıyla başlayan metinlerin önüne `'` eklenir (`backend/src/utils/xlsxWriter.js`).
- **XSS:** arayüz React ile yazılır; `dangerouslySetInnerHTML` kullanılmaz.
- **Hata yanıtları:** beklenmeyen hatada istemciye yalnızca genel bir mesaj gider; yığın izi gönderilmez (`errorMiddleware.js`).
- **API başlıkları:** `helmet()` varsayılanları (CSP, `X-Content-Type-Options`, `Strict-Transport-Security` vb.) API yanıtlarına eklenir.
- **Arayüz başlıkları:** nginx HTML ve statik dosyalara `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` ve `Permissions-Policy` (kamera ve konum yalnızca kendi kökenimize) ekler; `server_tokens off` (`frontend/nginx.conf`). Arayüz için CSP ve HSTS yazılmadı (bkz. §14).
- **CORS:** yalnızca `ALLOWED_ORIGINS` listesindeki kökenler; çerezli istekler bu kökenlerle sınırlı.

## 6. Kişisel veri envanteri

Hangi tabloda hangi alanın kişisel veri olduğu [Veri sözlüğü](er/veri-sozlugu.md) belgesinde alan bazında işaretlidir ("Kişisel veri" sütunu). Özet tablo [Veri sözlüğü §7](er/veri-sozlugu.md#7-kişisel-veri-ve-saklama) bölümündedir. Sözlük bir birim testiyle şemaya bağlıdır (`backend/tests/dataDictionary.test.js`); alan eklenip sözlük güncellenmezse test kırılır.

Özetle kişisel veri taşıyan başlıca kayıtlar:

- **Çalışan:** ad, soyad, e-posta, telefon, parola özeti; devam kayıtları (saat, isteğe bağlı konum doğruluğu), izin talepleri, düzeltme gerekçeleri.
- **Ziyaretçi:** ad soyad, e-posta, telefon, şirket; KVKK ve İSG onayının sürümü ve zamanı; ziyaret saatleri.
- **Teknik:** oturumların IP adresi ve tarayıcı bilgisi, giriş denemelerinin e-posta ve IP'si, denetim kaydı ve QR okutma kaydının IP'si.

## 7. Saklama ve anonimleştirme (K23)

Kurallar ve varsayılan süreler [API sözleşmesi §19](api/api-sozlesmesi.md#19-saklama-ve-anonimleştirme) ve [Veri sözlüğü §7](er/veri-sozlugu.md#7-kişisel-veri-ve-saklama) bölümlerindedir. Özet (varsayılan, `RETENTION_*_DAYS` ile değişir, `backend/src/config/retention.js`):

| Veri | Kural |
|---|---|
| Ziyaretçi adı, e-postası, telefonu | Son ziyaretin bitişinden 365 gün sonra anonimleşir; açık ziyareti olana dokunulmaz |
| Giriş denemeleri | 90 gün sonra silinir |
| Okunmuş bildirimler | Okunduktan 180 gün sonra silinir |
| Kapanmış oturumlar, kullanılmış ya da süresi dolmuş hesap bağlantıları | 30 gün sonra silinir |
| Denetim kaydı, QR okutma kaydı | Silinmez |

Görev günde bir kez ve sunucu açılınca çalışır (`backend/src/jobs/retentionJob.js`); idempotenttir. Davranışı `backend/tests/integration/retention.int.test.js` ve `backend/tests/retentionJob.test.js` doğrular.

Anonimleştirmenin kapsamı dışında kalanlar §14'tedir (ziyaretçinin `company` alanı, denetim kaydındaki IP).

## 8. KVKK talepleri (K24)

Kurallar [API sözleşmesi §18](api/api-sozlesmesi.md#18-kvkk-veri-talepleri) bölümündedir. Özet:

- Çalışan yalnızca kendisi için talep açar. Ziyaretçi adına talebi resepsiyon ya da ADMIN, kimliği doğruladıktan sonra açar. Kimlik doğrulamasının nasıl yapılacağı uygulamanın dışında, kurum prosedürüdür.
- Türler: erişim, düzeltme, silme. Karar yalnızca ADMIN'dedir. Son tarih talepten 30 gün sonradır; geciken talepler listede işaretlenir.
- **Erişim:** onayda kişinin verisi JSON olarak indirilir. Dökümde parola ya da belirteç özeti ve başka kişilerin verisi yoktur; istisna, kişiye gelen bildirim metinlerinde geçen adlardır (§14). Her indirme denetime yazılır.
- **Silme:** anonimleştirmedir. Ziyaretçinin açık ziyareti varsa, çalışanın hesabı hâlâ aktifse reddedilir. Ziyaretçi silmesi aynı e-postayı ya da telefonu taşıyan bütün ziyaretçi kayıtlarını birlikte anonimleştirir. Çalışan silmesinde kişinin kendi kayıtlarındaki serbest metin alanları (izin açıklaması, rezervasyon başlığı, kargo notu, düzeltme gerekçesi, talep açıklaması) boşaltılır. Ziyaret, devam, izin kayıtları ve denetim izi kalır; anonimleşen kayıt artık kimseyle eşleşmez. Bildirim metinlerine kişi adı ve izin türü yazılmaz. Kalan sınırlar §14'tedir.
- **Düzeltme:** onaydan sonra ilgili ekrandan elle yapılır; uygulama kaydı kendisi değiştirmez.
- Ziyaretçi aramasında anonimleşmiş kayıtlar gelmez, e-posta maskeli gösterilir.

Testler: `backend/tests/integration/dataRequests.int.test.js`, `e2e/tests/privacy.spec.js`.

## 9. Log ve denetim kaydı

- **Uygulama logu:** hata ara katmanı yalnızca hata mesajını (Prisma hatasında yalnızca hata adı ve kodu), yöntemi ve sorgu dizesi olmadan yolu yazar. İstek gövdesi, başlıklar, belirteç ve parola yazılmaz (`errorMiddleware.js`, `logSummary`).
- **Denetim kaydı (`audit_logs`):** işlemi yapan, işlem, varlık türü ve kimliği, `metadata` ve IP adresi. Kayıt silinmez. Yalnızca ADMIN okur (`GET /audit-logs`). Olay listesi [API sözleşmesi §20](api/api-sozlesmesi.md#20-audit-log) bölümündedir.
- `metadata` alanına kimlikler, durumlar, sayılar ve değişen alanların adları yazılır; ad, e-posta, telefon gibi değerler yazılmaz. Ayrıca `auditService.sanitizeMetadata` parola, gizli anahtar, belirteç ve QR anahtarlarının değerini ve QR içeriğine benzeyen her değeri `[GIZLENDI]` ile değiştirir (`backend/tests/auditService.test.js`).
- İstisna gerekçe ve karar notlarıdır. Şu olaylarda kullanıcının yazdığı serbest metin `metadata.reason` olarak kaydedilir: `MANUAL_OVERRIDE`, `LEAVE_DECIDED`, `ATTENDANCE_REVIEWED`, `ATTENDANCE_CORRECTION_DECIDED`, `PARCEL_RETURNED`, `PARCEL_CANCELLED`, `RESERVATION_CANCELLED`. Kullanıcı bu metne kişisel veri yazabilir; alan anonimleştirilmez (bkz. §14).
- **QR okutma kaydı (`qr_scan_logs`):** okutma türü, sonuç, okutan, manuel işlem gerekçesi ve IP. Silinmez.
- **Yedek kaydı:** yedek betiği her çalıştırmayı ayrı bir dosyaya yazar ([Yedekleme](yedekleme.md)).

## 10. Yedeklerin korunması

Ayrıntılar [Yedekleme ve geri yükleme](yedekleme.md) belgesindedir. Güvenlikle ilgili noktalar:

- Yedekler `pg_dump` biçiminde sunucuda tutulur; varsayılan olarak son 7 yedek saklanır (`KEEP=7`).
- Parola crontab'a yazılmaz; `~/.pgpass` (izin `600`) kullanılır. Betikler adresteki parolayı komut satırına yazmaz, `PGPASSWORD` ile verir.
- Anonimleştirilen ya da silinen veri eski yedeklerde en çok 7 gün daha kalır. Yedek geri yüklenirse sonraki silme kararları (`DATA_REQUEST_DECIDED` kayıtları) yeniden uygulanmalıdır.
- Yedekler şifrelenmez. Sunucu dışına kopya alınacaksa şifreli olmalıdır; bu karar bulut kurulumunda ekip tarafından verilecek (H9-2, [#166](https://github.com/Smart-Office-AOS/smart-office-aos/issues/166)).

## 11. OWASP Top 10 (2021) gözden geçirmesi

Gözden geçirme 12.12.2026'da kod okunarak yapıldı. "Test" sütunu davranışı doğrulayan dosyayı gösterir; "Kalan risk" sütunu §14'teki sınırlara bağlanır.

| Madde | Uygulamadaki kontrol | Test | Kalan risk |
|---|---|---|---|
| A01 Erişim kontrolü | Her uçta rol kontrolü; servis katmanında sahiplik ve departman kapsamı; yetkisiz kayıt için `404` | `routeAccess.int.test.js`, `visitAccess.int.test.js`, [Güvenlik testleri §5](test/guvenlik-testleri.md#5-sahiplik-idor-kapsamı) | — |
| A02 Kriptografik hatalar | bcrypt 12 tur; belirteç ve anahtarların SHA-256 özeti; çerez `secure` ve `httpOnly`; gizli değerlerde sabit süreli karşılaştırma; üretimde SMTP için STARTTLS zorunlu (`SMTP_REQUIRE_TLS`) | `passwordHasher.test.js`, `qrTokenService.test.js`, `securityEdges.int.test.js`, `mailService.test.js` | HTTPS kurulumu ekipte (H9-2); veritabanı ve yedekler şifrelenmez; JWT'de `algorithms` açık yazılmaz |
| A03 Enjeksiyon | Prisma ve parametreli `$queryRaw`; Zod ile katı doğrulama; Excel formül önlemi; React kaçışı | `securityEdges.int.test.js` (§4 girdi vakaları), `reportService.test.js` | — |
| A04 Güvensiz tasarım | Durum makineleri ve koşullu güncellemeler (yarışta tek kazanan); kullanıcı adı tahminine karşı aynı yanıt ve süre; yenileme belirteci döndürme ve yeniden kullanım tespiti | `visitStateMachine.int.test.js`, `reception.int.test.js`, `emailVerification.int.test.js`, `passwordReset.int.test.js` | — |
| A05 Yanlış yapılandırma | `helmet`; nginx güvenlik başlıkları; `server_tokens off`; hata yanıtında yığın izi yok; üretimde sahte mod kapalı; kısa `JWT_SECRET` ile sunucu açılmaz | `errorMiddleware.test.js` | Arayüz için CSP ve HSTS yok; `TRUST_PROXY` yanlış ayarlanırsa hız sınırı aşılabilir |
| A06 Eski ve açıklı bileşenler | `npm audit` (§12); CI'da `npm ci` ile kilitli sürümler | §12 | Prisma CLI zincirinde 1 yüksek uyarı kabul edildi (§12) |
| A07 Kimlik doğrulama hataları | Hesap kilidi, IP sınırı, pasif hesabın anında reddi, tek kullanımlık ve süreli bağlantılar, oturum döndürme | `authService.test.js`, `loginRateLimit.test.js`, `rateLimits.int.test.js`, `securityEdges.int.test.js` | Çok faktörlü doğrulama yok (kapsam dışı). Hesap kilidi e-posta ve IP çiftine bağlandı (F1, §13); sıfırlamadan sonra erişim belirteci 15 dakika geçerli (F3) |
| A08 Yazılım ve veri bütünlüğü | Kilit dosyalarıyla `npm ci`; JWT imza doğrulaması; imajlarda `.env` yok | `securityEdges.int.test.js` (değiştirilmiş JWT) | Bağımlılık imzası ya da SBOM yok |
| A09 Log ve izleme | Silinmeyen denetim kaydı; kişisel veri ve gizli değer içermeyen hata logu; yedek kaydı | `auditService.test.js`, `auditLogRoutes.test.js` | Merkezi log toplama ve alarm yok; izleme ekibin kurulumuna bağlı |
| A10 SSRF | Backend kullanıcı girdisiyle dış adrese istek yapmaz; dış bağlantı yalnızca yapılandırmadaki SMTP sunucusudur | — (yüzey yok) | — |

## 12. Bağımlılık taraması (`npm audit`)

12.12.2026, npm 10.9.9. Komutlar ilgili klasörde çalıştırıldı. Backend 13.12.2026'da `deepmerge-ts` düzeltmesinden sonra yeniden tarandı.

| Paket | Komut | Sonuç |
|---|---|---|
| backend | `npm audit --omit=dev` | 0 (13.12.2026). Önce 3 yüksek: tek bir açık, üç paketlik zincirde (aşağıda) |
| backend | `npm audit` (geliştirme dahil) | 19 orta, yalnızca geliştirme araçlarında |
| frontend | `npm audit` | 0 |
| e2e | `npm audit` | 0 |

**Yüksek uyarı (düzeltildi): `deepmerge-ts` 7.1.5** ([GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), çok derin iç içe nesnede yığın taşması). Zincir: `prisma@6.19.3`, `@prisma/config@6.19.3`, `deepmerge-ts@7.1.5`. npm üç paketi ayrı sayar; açık bir tanedir.

- **Nerede çalışır:** `@prisma/config`, Prisma CLI açılırken bizim `prisma.config.ts` dosyamızı varsayılan ayarlarla birleştirmek için kullanır. Uygulama kodu (`backend/src`) bu paketi içe aktarmaz; HTTP isteğiyle bu koda ulaşılamaz.
- **Üretimde:** üretimde `migrate` servisi `prisma migrate deploy` çalıştırır (`docker-compose.prod.yml`). Bu yüzden paket üretimde, açılışta bir kez ve yalnızca depodaki yapılandırma dosyasıyla çalışır. Saldırganın girdi verebileceği bir yol yoktur.
- **Düzeltme:** 6.x serisinin son sürümleri (6.19.1–6.19.3) `deepmerge-ts`'i tam olarak 7.1.5'e sabitler; 6.x içinde düzeltme yoktur. `npm audit fix` Prisma 7'ye geçişi önerir; bu büyük sürüm geçişidir.
- **Düzeltme yapıldı (13.12.2026):** `backend/package.json`'daki `overrides` ile `deepmerge-ts` 8.0.2'ye yükseltildi; Prisma 6.19.3'te kalındı. `@prisma/config` paketten yalnızca `deepmerge` işlevini kullanır; 8.x bu işlevi aynı adla dışa aktarır ve CommonJS ile ESM'i birlikte sunar. Doğrulama: `prisma.config.ts` yükleniyor, `prisma validate`, `migrate status`, `migrate deploy` ve `generate` çalışıyor, backend birim ve entegrasyon testleri geçiyor. Üretim imajı CI'daki `production-images` işinde derlenip `migrate` servisiyle başlatılır; bu düzeltmeyle imaj CI'da `278ca9e` üzerinde derlendi ve `production-images` işi yeşil geçti (PR #178). Prisma 7'ye geçildiğinde bu satır kaldırılabilir.

**Orta uyarılar (19, yalnızca geliştirme):** `glob` ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)) ve `minimatch` ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)); Jest zinciri ve `nodemon` üzerinden gelir. Üretim imajına girmez (`--omit=dev` taramasında görünmez); yalnızca geliştiricinin kendi dosyalarıyla çalışır. Düzeltme Jest'in büyük sürüm geçişini gerektirir; dondurma süresince yapılmadı.

## 13. Otomatik güvenlik taraması

Claude Security taraması 13–14.12.2026'da `34b5a1a` üzerinde çalıştırıldı. Kapsam `backend/src`, `backend/prisma` ve `frontend/src` (220 dosya), düzey `medium`. Testler ve sabit dosyalar (görsel, stil) bilerek dışarıda bırakıldı. Her aday bulgu bağımsız doğrulayıcılarca sınandı; rapora yalnızca en az iki doğrulayıcının gerçek bulduğu bulgular girdi.

**İlk tarama eksik kaldı.** Kullanım kotası dolduğu için 16 bileşenden 12'si okundu. Okunmayan dört bileşen:

- KVKK ve denetim kaydı (`dataRequestService`, `retentionService`, `auditService` ve rotaları);
- veritabanı şeması ve seed (`backend/prisma`);
- frontend oturum ve API istemcisi (`frontend/src/api`, `frontend/src/auth`, hesap sayfaları);
- frontend sayfaları ve bileşenleri.

Bu dört alan iki taramayla daha okundu:

- **13.12.2026, `90dc30a`, düzey `low`:** 164 dosyayı tek bir araştırmacı okudu. Doğrulanmış bulgu çıkmadı. Üç aday geliştirme seed betiğindeki varsayılan değerlerdi; betik üretim imajına girmediği ve CI bunu denetlediği için doğrulayıcılar üçünü de reddetti.
- **14.12.2026, `322a0da`, düzey `medium`:** Aynı 164 dosya 13 bileşene bölündü. 43 araştırmacı çalıştı, hepsi döndü. Bileşenlerdeki 152 dosyadan 122'si sonuna kadar okundu. Kalan 30 dosyayı araştırmacılar bilerek okumadı; bunlar çoğunlukla test, stil ve geliştirme sahte verisi. Araştırmacıların takip için not ettiği yerlerden 27'si incelendi, 5'i incelenmedi. Kullanım kotası bir kez doldu; doğrulanmamış 22 aday ikinci bir doğrulama turunda sınandı, doğrulanmadan kalan aday yok. 9 bulgu doğrulandı (M1–M9, hepsi düşük).

İlk taramanın diğer bileşenlerinde not edilen 29 takip yeri bu taramaların kapsamında değildi; hâlâ incelenmedi.

`medium` taramada incelenmeyen 5 yer sonradan elle okundu (14.12.2026, otomatik tarama değildir; doğrulayıcı paneli yoktur):

| Yer | Sonuç |
|---|---|
| Ziyaret ayrıntısı, tarama geçmişi | Tarama cihazının IP adresi ev sahibine ve departman yöneticisine de dönüyordu. **Düzeltildi:** yalnızca ADMIN ve resepsiyona döner (`visitAccess.int.test.js`) |
| Kargo teslimi | Elle girilen teslim zamanı geliş zamanından önce olabiliyordu. **Düzeltildi:** `400 DELIVERY_BEFORE_ARRIVAL` (`parcels.int.test.js`) |
| Üretim Docker Compose, arayüz portu | Port bütün ağ arayüzlerinde açılır; [kurulum rehberi §6](kurulum.md) güvenlik duvarıyla kapatılmasını zaten söylüyor. Değişiklik yok |
| Resepsiyon manuel işlem | Gerekçenin ve davetsiz kayıt alanlarının üst uzunluğu yoktu. **Düzeltildi:** gerekçe en fazla 500 karakter; davetsiz kayıt alanları davet formuyla aynı sınırlarda |
| Devam kaydı, konum doğruluğu | Doğruluk değeri istemciden gelir; F6 ve M1 ile aynı konu |

İlk taramada doğrulanan 7 bulgu (1 orta, 6 düşük):

| No | Bulgu | Önem | Durum |
|---|---|---|---|
| F1 | Hesap kilidi yalnızca e-postaya bağlı. Saldırgan bir hesaba 15 dakikada 5 hatalı deneme yaparak o hesabı sürekli kilitli tutabilir; parola sıfırlama kilidi kaldırmaz (hizmet engelleme) | Orta | **Daraltıldı:** kilit e-posta ve IP çiftine bağlı (5 hata); e-posta için bütün IP'lerden toplam 50 hata (`LOGIN_ACCOUNT_MAX_FAILURES`) ayrıca kilitler; başarılı parola sıfırlama sayacı sıfırlar. Kalan risk §14'te. `authService.test.js`, `auth.int.test.js`, `passwordReset.int.test.js` |
| F2 | Kilit kontrolü ile başarısız denemenin yazılması arasında yarış var: aynı anda gelen denemeler kilidi aşabilir | Düşük | **Düzeltildi:** deneme parola karşılaştırmasından önce kaydedilir ve yeniden sayılır; sırayı aşan deneme silinir. Aynı anda gelen 20 denemede parola en fazla 5 kez denenir, en fazla 5 hata kaydedilir. `auth.int.test.js` |
| F3 | Parola sıfırlama oturumları kapatır ama verilmiş erişim belirteçleri 15 dakika daha geçerli kalır | Düşük | **Ertelendi** (şema değişikliği gerekir, özellik dondurma). Arayüz iletisi düzeltildi: diğer cihazların en geç 15 dakika içinde çıkış yaptığı yazıyor |
| F4 | SMTP bağlantısı STARTTLS'ten düz metne düşürülebiliyordu; sıfırlama bağlantıları ve SMTP parolası açık gidebilirdi | Düşük | **Düzeltildi:** üretimde `requireTLS` zorunlu (`SMTP_REQUIRE_TLS`), `mailService.test.js`. Yerel Mailpit ile denendi: `NODE_ENV=production` iken STARTTLS sunmayan sunucuya gönderim reddedildi, `SMTP_REQUIRE_TLS=false` ve geliştirme ortamında gönderildi |
| F5 | Ziyaret penceresinin üst sınırı yok; çalışan yıllarca geçerli bir giriş QR'ı üretebilir ve hesabı pasife alınınca bu QR iptal olmaz | Düşük | **Düzeltildi:** başlangıç en fazla 30 gün ileri, süre en fazla 24 saat (`VISIT_MAX_DAYS_AHEAD`, `VISIT_MAX_DURATION_HOURS`); ev sahibi pasife alınınca planlanmış ziyaretleri iptal edilir ve QR kodları geçersiz olur. `visitWindow.int.test.js` |
| F6 | Devam kaydında konum istemciden gelir ve kiosk kodu kişiye bağlı değildir; konum "uygun" görünürse kayıt resepsiyon incelemesine düşmez | Düşük | **Ertelendi:** kiosk kodunu gizlemek iPhone'da yoklamayı engeller (QR okuyucu `BarcodeDetector` gerektirir, iPhone Safari'de yok); kişiye özel kod şema gerektirir. Ayrıntı: [Karar önerileri §4](karar-onerileri.md#4-güvenlik-taraması-bulguları) |
| F7 | 5000 satırlık PDF/XLSX dışa aktarma tek iş parçacığında üretilir; döngüyle çağrılırsa diğer kullanıcıları bekletebilir | Düşük | **Sınırlandı:** kullanıcı başına dakikada 10 indirme ve aynı anda tek indirme (`REPORT_EXPORT_RATE_LIMIT_PER_MINUTE`), `reportExportRateLimit.test.js`. Dosya hâlâ tek iş parçacığında üretilir ve tek bir indirmenin süresi ölçülmedi; istemci bağlantıyı keserse sıra açılır ama sunucu dosyayı üretmeyi sürdürür |

`medium` taramada doğrulanan 9 bulgu (hepsi düşük):

| No | Bulgu | Durum |
|---|---|---|
| M1 | Devam kaydında kiosk kodu kişiye bağlı değil ve konum istemciden gelir (F6 ile aynı konu) | Ekip kararı (F6 ile birlikte) |
| M2 | Ziyaretçi silme talebi yalnızca seçilen ziyaretçi kaydını anonimleştirir; aynı kişinin diğer ziyaretlerindeki kayıtlar kalır | **Düzeltildi:** aynı e-postayı ya da telefonu taşıyan kayıtlar birlikte anonimleşir; birinin açık ziyareti varsa hiçbiri anonimleşmez. `dataRequests.int.test.js` |
| M3 | Ziyaretçi silindikten sonra adı ev sahibinin bildirimlerinde ve ev sahibinin erişim dökümünde kalır | **Düzeltildi:** ev sahibine giden bildirimlere ziyaretçi adı yazılmaz (ziyaret saati yazılır). `notifications.int.test.js` |
| M4 | Çalışan silindikten sonra adı ve izin türü başkalarına giden bildirimlerde kalır | **Düzeltildi:** onaycılara giden izin ve devam düzeltme bildirimlerine ad ve izin türü yazılmaz |
| M5 | Davet oluşturma ve yeniden gönderme sınırsızdı; her istek dış bir adrese e-posta gönderir | **Sınırlandı:** kullanıcı başına 15 dakikada 30 istek (`INVITATION_RATE_LIMIT`), `visitInvitationRateLimit.test.js`. Ayrıca bir davet en fazla 5 kez yeniden gönderilir (`INVITATION_MAX_RESENDS`) ve ev sahibi başına son 24 saatte en fazla 100 davet oluşturulur (`INVITATION_DAILY_LIMIT`), `abuseLimits.int.test.js` |
| M6 | Bir çalışanın açabileceği etkin rezervasyon sayısına üst sınır yok | **Düzeltildi:** kullanıcı başına en fazla 10 etkin, bitmemiş rezervasyon (`RESERVATION_MAX_ACTIVE_PER_USER`), `abuseLimits.int.test.js` |
| M7 | Aynı kişi ve türde iki KVKK talebi aynı anda gelirse ikisi de açılabiliyordu | **Düzeltildi:** denetim ve kayıt aynı serializable işlemde, `dataRequests.int.test.js` (5 eşzamanlı istekten düzeltmeden önce 5'i, sonra 1'i açıldı) |
| M8 | Yedekleme betikleri veritabanı parolasını komut satırında geçiriyordu (aynı makinedeki kullanıcılar `ps` ile görebilir) | **Düzeltildi:** parola `PGPASSWORD` ile verilir, `compare-db.js` adresleri ortam değişkeninden okur. Parola isteyen bir PostgreSQL ve Docker Compose ile denendi ([Yedekleme §5.6](yedekleme.md#56-parolanın-komut-satırından-çıkarılması)) |
| M9 | Çalışan silindikten sonra kendi kayıtlarındaki serbest metin alanlarında (izin açıklaması, kargo notu, rezervasyon başlığı gibi) adı ve ayrıntıları kalabilir | **Düzeltildi:** çalışan silmesinde kendi kayıtlarındaki serbest metin alanları boşaltılır. `erasureFreeText.int.test.js` |

Bulgular kod okumasından çıktı; doğrulayıcılar kodu çalıştırmadı. Tarama raporları depoya eklenmedi.

Bu belgedeki diğer bulgular kod okuması, `npm audit` ve el ile yazılmış testlerden çıktı ([Güvenlik testleri](test/guvenlik-testleri.md)).

## 14. Bilinen sınırlar

- **Arayüz menüsü ve roller:** API rolleri her istekte veritabanından okur; arayüzdeki menü ise kullanıcı bilgisi yeniden alınana kadar (sayfa yenilemesi ya da yeniden giriş) eski rollere göre görünebilir. Yetkisi kalmayan bir menüye tıklayan kullanıcı `403` alır.
- **Ziyaretçi şirketi:** saklama görevi ve silme talebi ziyaretçinin `company` alanını anonimleştirmez. Alanın kişisel veri sayılıp sayılmayacağı ekip ve danışman kararıdır.
- **Denetim kaydındaki IP ve gerekçeler:** denetim ve QR okutma kayıtları silinmez. IP adresleri, QR okutma kaydındaki manuel işlem gerekçesi ve denetim kaydındaki gerekçe ve karar notları (§9) süresiz kalır, saklama görevi ve silme talebi bunlara dokunmaz. Kullanıcılara bu alanlara kişisel veri yazmamaları söylenmelidir; alanların süreyle temizlenmesi ekip kararıdır.
- **Kiosk anahtarı:** kiosk tarayıcısının `localStorage`'ında tutulur. Üretim imajına yazılmaz (`frontend/Dockerfile`); kiosk ilk açılışta sorar. Cihaza fiziksel erişen kişi anahtarı okuyabilir; anahtar ADMIN tarafından cihaz pasife alınarak geçersiz kılınır.
- **Arayüz başlıkları:** nginx arayüz için CSP ve HSTS göndermez. HSTS, HTTPS'i sonlandıran yük dengeleyicide ya da ters vekilde ayarlanmalıdır (H9-2).
- **Şifreleme:** veritabanı ve yedekler şifrelenmez; disk şifrelemesi ve sunucu dışı yedeğin şifrelenmesi bulut kurulumunun parçasıdır.
- **Hız sınırları bellekte:** birden fazla backend kopyasında her kopya ayrı sayar.
- **Hesap kilidi (F1):** kilit IP'ye bağlandığı için birçok IP'den deneyen biri hâlâ hesabı herkes için 15 dakika kilitleyebilir: bunun için en az 10 farklı IP'den toplam 50 hata gerekir (her IP'den 15 dakikada en fazla 5 hata kaydedilir). Aynı nedenle birçok IP'den deneyenin 15 dakikadaki tahmin hakkı 5'ten 50'ye çıkar. Ofiste ortak IP (NAT) arkasındaki kullanıcılar aynı IP'den sayılır. Kilit `TRUST_PROXY` doğru ayarlandığında istemcinin IP'sine göre çalışır (§5).
- **Bağımlılık:** Prisma CLI zincirindeki `deepmerge-ts` için `overrides` kullanılır (§12); Prisma güncellenirken bu kayıt gözden geçirilmelidir.
- **Otomatik tarama:** Claude Security taramaları uygulama kodunun bütün bileşenlerini `medium` düzeyde okudu (ilki 12, sonuncusu kalan 4 bileşeni). Açık kalan bulgular ve incelenmemiş takip notları §13'tedir.
- **KVKK silmenin kapsamı:** ziyaretçi kayıtları e-posta ya da telefonla eşleştirilir; ikisi de farklı girilmiş bir kayıt (örneğin yalnızca adı aynı olan) eşleşmez, onun için ayrı silme talebi açılır. Bildirimlere ad yazılmaması bu değişiklikten sonra oluşan bildirimler için geçerlidir; daha önce oluşmuş bildirimler okunduktan 180 gün sonra saklama işiyle silinir. Ziyaret amacı gibi başkalarının yazdığı serbest metinlerde geçen adlar temizlenmez. Kapsamın hukuken yeterliliği K24 ile birlikte danışmana sorulmalıdır ([Karar önerileri §4](karar-onerileri.md#4-güvenlik-taraması-bulguları)).
- **Dışa aktarma sırası bellekte:** "aynı anda tek dışa aktarma" kuralı, hız sınırları gibi her backend kopyasında ayrı tutulur.
- **JWT algoritması:** `jwt.verify` çağrısında `algorithms` açık yazılmaz; kütüphane HMAC ile sınırlar.
