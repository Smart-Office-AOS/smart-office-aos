# Hafta 7 genel kontrol raporu (H7-12, #150)

Tarih: 2026-12-11. Kapsam: 1–7. haftalarda yazılan kod, şema, belge ve demo. Amaç: Hafta 8 test haftasına girmeden önce kurulumun, yetkilerin, güvenliğin ve belgelerin tutarlı olduğunu görmek. Bütün kontroller sentetik verilerle ve yerel ortamda yapıldı.

## 1. Neye bakıldı, sonuç

| Alan | Nasıl bakıldı | Sonuç |
|---|---|---|
| Temiz kurulum | Boş bir veritabanında `npx prisma migrate deploy`, ardından `npm run db:seed` iki kez | Bütün göçler sırayla uygulandı. Tohum iki kez çalıştı, kopya kayıt oluşmadı; dört rolün tohum hesabı ile giriş yapıldı. |
| Şema ile göçlerin uyumu | `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma` | "No difference detected". Şemada göçe yansımamış değişiklik yok. |
| ER diyagramı | `docs/er/er-diagram.md` alan alan `schema.prisma` ile karşılaştırıldı | Eksik alanlar vardı (aşağıda 2.1). Düzeltildi. |
| Uç nokta yetkileri | Yeni `routeAccess.int.test.js`: 91 uç noktanın tamamı `app.js`'ten çıkarılıp oturumsuz ve dört rolle denendi | Rapor uçlarında bir tutarsızlık bulundu (2.2), düzeltildi. Matris API sözleşmesi §21 ile örtüşüyor. |
| Sahiplik (IDOR) | Mevcut modül testleri tek tek okundu | Bildirim, rezervasyon (iptal, takvim dosyası, check-in), izin, mesai, ziyaret erişimi ve KVKK taleplerinde başka kullanıcının kaydına erişim 403/404 ile testli. |
| Güvenlik | Kod okuma: parola, belirteç, çerez, hız sınırı, hata yanıtı, log ve audit içerikleri | Parolalar bcrypt; yenileme, QR, kiosk ve hesap bağlantısı belirteçleri SHA-256 özetiyle saklanıyor. Çerezler `httpOnly` ve `sameSite=strict`. Giriş, parola sıfırlama, doğrulama ve kiosk uçlarında hız sınırı var. 500 yanıtı iç ayrıntıyı göstermiyor. Log'larda kişisel veri sızma riski bulundu (2.3), düzeltildi. |
| Bağımlılık açıkları | `npm audit` (backend `--omit=dev` ve frontend) | Backend'de `ws`/`engine.io` yüksek seviyeli açıkları, frontend'de geliştirme araçlarındaki açıklar vardı. `npm audit fix` (zorlamasız) ile kapatıldı (2.4). |
| Uçtan uca gezinti | Playwright ile temiz kurulum üzerinde: dört rol × masaüstü (1280 px) ve telefon (iPhone 13) görünümü, menüdeki her sayfa, ayrıca kiosk | 130 sayfa ziyareti. Sayfa hatası, 4xx/5xx API yanıtı, oturum düşmesi, boş ekran ve sayfa düzeyinde yatay taşma görülmedi. |
| Testler | Backend birim ve entegrasyon, frontend birim, eslint, üretim derlemesi | Backend birim 398/398, entegrasyon 193/193 (25 dosya); frontend 123/123, eslint temiz, `npm run build` başarılı. |
| Belgeler | README, kurulum, API sözleşmesi, rol-yetki matrisi, ER, demo | Eksikler tamamlandı (2.5). |

## 2. Ne bulundu, ne düzeltildi

### 2.1 ER diyagramı eksikleri

Diyagram şemadaki son eklemelerle tam güncellenmemişti. Eklenen alanlar: `roles.description`, `users.phone`, `sessions.userAgent` ve `ipAddress`, `login_attempts.userId`, `visitors.anonymizedAt`, `visits.purpose`, `invitations.cancelledAt`, `qr_tokens.revokedAt`, `qr_scan_logs.ipAddress`, `audit_logs.ipAddress` ile mesai, mesai düzeltme, izin, kargo ve rezervasyon tablolarındaki eksik alanlar. Başlığa `createdAt`/`updatedAt` alanlarının gösterilmediği notu yazıldı; geçerliliğini yitirmiş "Hafta 7'de eklenecek" cümlesi kaldırıldı.

### 2.2 Rapor uçlarında rol kontrolü sırası

`EMPLOYEE` rolü `/api/reports/export` ucuna eksik parametreyle istek attığında 403 yerine 400 alıyordu; rol kontrolü sorgu doğrulamasından sonra çalışıyordu. Veri sızmıyordu ama yanıt, ucun varlığı ve beklediği parametreler hakkında bilgi veriyordu. `reportRoutes.js` içinde `authorizeRoles('ADMIN', 'RECEPTION', 'DEPT_MANAGER')` bütün rapor uçlarının başına alındı.

Bu tür hataların geri gelmemesi için `backend/tests/integration/routeAccess.int.test.js` eklendi. Test, `app.js`'teki bağlamalardan bütün uç noktaları çıkarır ve iki şeyi doğrular: herkese açık olmayan her uç oturumsuz istekte 401 döner; her rolün aldığı 403/izin sonucu testteki beklenen matrisle aynıdır. Matrise eklenmemiş yeni bir uç nokta testi kırar, böylece yeni uçların yetkisi bilinçli olarak tanımlanır.

### 2.3 Log'larda kişisel veri riski

- Hata ara katmanı istek yolunu sorgu dizgesiyle birlikte ve hatanın tam mesajını yazıyordu. Prisma hata mesajları sorgulanan değerleri (e-posta, telefon) içerebilir. `errorMiddleware.js` artık yolu sorgu dizgesi olmadan, Prisma hatalarında yalnızca hata adı ve kodunu yazıyor; birim testi eklendi.
- Bildirim, ziyaret ve kiosk servislerindeki yakalanan hata log'ları `error.message` yerine `error.code || error.name` yazıyor.

### 2.4 Bağımlılıklar

- Backend: `socket.io` üzerinden gelen `ws` 8.23.2 ve `engine.io` 6.6.13 sürümüne yükseltildi.
- Frontend: geliştirme araçlarındaki `cross-spawn` ve `minimatch` açıkları kapandı; `npm audit` 0 açık gösteriyor.
- Kalan: Prisma CLI'nın bağımlılığı `effect` için uyarı. Önerilen "düzeltme" Prisma'yı 6.12'ye düşürmek olduğundan uygulanmadı. Bu paket yalnızca CLI'da çalışır, sunucu çalışırken yüklenmez.

### 2.5 Kurulum ve belgeler

- `app.js`'e isteğe bağlı `TRUST_PROXY` ayarı eklendi. Sunucu nginx ya da yük dengeleyici arkasında çalıştığında hız sınırlarının kullanıcı başına işlemesi ve audit log'a gerçek IP'nin yazılması için gerekir. `.env.example` ve `docs/kurulum.md` §2.9'a not düşüldü.
- API sözleşmesi §21'e belgelenmemiş iki uç eklendi (`GET /data-requests/:id`, Hafta 1'den kalan `GET /users/admin`) ve tablonun `routeAccess` testiyle doğrulandığı yazıldı.
- README: Socket.IO ve FCM'in bağlanmadığı (K11), Playwright ve k6'nın Hafta 8'de kullanılacağı notu; kurulum adımlarına `npm run db:seed`; yetkisiz erişim ve acil durum kabul kriterleri işaretlendi.
- Demo README: Kullanıcılar tablosundaki taşma notu güncellendi; #149'dan sonra tablo 1280 px'te sığıyor.

## 3. Hafta 8'e kalanlar

Bu maddeler yeni özellik değil; test haftasında ele alınacak doğrulama ve küçük düzenlemelerdir.

1. **Uçtan uca testler (Playwright).** Bugün tarayıcı düzeyinde otomatik test yok; bu raporun gezinti kontrolü elle çalıştırılan bir betikti. Öncelikli akışlar:
   - Giriş, yenileme belirteci ve çıkış; doğrulanmamış e-posta ile giriş denemesi.
   - Parola sıfırlama ve e-posta doğrulama bağlantıları (Mailpit üzerinden).
   - Davetli ziyaretçinin kioskta QR ile girişi, resepsiyon onayı, çıkış.
   - Acil durum: başlatma, kişi işaretleme, sonlandırma, PDF raporu.
   - KVKK: çalışan talebi, ziyaretçi talebi, yönetici onayı ve erişim dökümü.
   - İzin ve mesai düzeltme onay akışı (yönetici).
2. **Frontend birim testi olmayan ekranlar:** `ApprovalsPage`/`DecisionModal` (yönetici onayları) ve `privacy` klasöründeki dört KVKK ekranı. API tarafları entegrasyon testleriyle kapsanıyor; ekranlar Playwright akışlarıyla kapsanmalı. *Düzeltme (Hafta 8, #153):* bu madde eksik incelemeden çıkmıştı; tarama yalnızca aynı klasördeki test dosyasına bakmıştı. Bu ekranlar uygulama rotası üzerinden `pages/account/Account.test.jsx` (KVKK) ve `pages/portal/Hafta4Portal.test.jsx` (onay) içinde testliydi. Eksik olan ret, boş ve hata yolları #153'te `pages/manager/Approvals.test.jsx` ve `pages/privacy/Privacy.test.jsx` ile eklendi.
3. **Yük testi (k6):** kiosk ve giriş uçlarında hız sınırının ve yanıt sürelerinin ölçülmesi.
4. **Kabul kriterlerinde açık iki madde:** "Audit log, bildirim ve yedek geri yükleme test edilmiştir" (yedek alma ve geri yükleme provası yapılmadı) ve "Kurulum ve demo başka bir bilgisayarda tekrarlanabilir" (temiz veritabanında denendi, başka bir makinede denenmedi).
5. **Kullanılmayan bağımlılık:** `socket.io` paketi kurulu ama bağlı değil (K11). Takım kaldırma ya da teslimde bağlama kararını vermeli.
6. **Arayüz küçükleri:** ADMIN, resepsiyon menüsünü de gördüğü için "Acil durum" bağlantısı iki grupta çıkıyor; "KVKK talepleri" (yönetim) ile "KVKK talebi" (resepsiyonun ziyaretçi adına açtığı form) adları birbirine çok yakın; telefonda resepsiyon tablosu kendi kutusu içinde yatay kayıyor (sayfa taşmıyor).
7. **Prisma `effect` uyarısı:** Prisma'nın sonraki küçük sürümünde düzeltme çıkarsa yükseltilmeli.

## 4. Değişen dosyalar (H7-12)

- `backend/src/app.js`, `backend/.env.example`: `TRUST_PROXY`.
- `backend/src/routes/reportRoutes.js`: rol kontrolü sırası.
- `backend/src/middleware/errorMiddleware.js`, `backend/tests/errorMiddleware.test.js`: log özeti.
- `backend/src/services/{notificationService,visitService,kioskService}.js`: log içeriği.
- `backend/tests/integration/routeAccess.int.test.js`: yeni yetki matrisi testi.
- `backend/package-lock.json`, `frontend/package-lock.json`: `npm audit fix`.
- `docs/er/er-diagram.md`, `docs/api/api-sozlesmesi.md`, `docs/kurulum.md`, `docs/demo/hafta7/README.md`, `README.md`.
