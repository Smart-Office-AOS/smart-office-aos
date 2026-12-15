# Smart Office (AOS) – Kurulum ve Sorun Giderme

> Bu rehber, projenin temiz bir klasörde sıfırdan kurulup çalıştırılmasıyla doğrulanmıştır (issue #18). Yeni bir bilgisayarda yaşanan sorunlar buraya eklenmelidir.

## 1. Gereksinimler

| Araç | Not |
|---|---|
| Git | Windows'ta Git Bash ile gelir |
| Node.js | 22.12 veya üzeri (22 LTS önerilir). Node 20 kullanılacaksa en az 20.19 olmalı: frontend'deki Vite 8 daha eski sürümlerde çalışmaz. Sürümü `node -v` ile kontrol edin |
| Docker Desktop | **Açık olmalı** (sol altta "Engine running" görünene kadar bekleyin) |

Windows'ta komutları **Git Bash**'te çalıştırın. Satır başındaki `$` işaretini kopyalamayın. Etkileşimli araçlar (`gh auth login`, `npm create vite`) Git Bash'te takılırsa **PowerShell** kullanın.

## 2. Kurulum

### 2.1 Repoyu indirin
```bash
git clone https://github.com/Smart-Office-AOS/smart-office-aos.git
cd smart-office-aos
```

### 2.2 Veritabanını başlatın
```bash
docker compose up -d
docker ps
```
`postgres:16` konteyneri `Up` ve `5432` portunda görünmelidir. Yanında `mailpit` konteyneri de açılır: geliştirmede gönderilen davet e-postalarını yakalar, dışarı göndermez. Gelen kutusu: http://localhost:8025 (SMTP portu `1025`).

`backend/.env` dosyanız bu değişiklikten önce oluşturulduysa `.env.example`'daki `SMTP_*` ve `MAIL_FROM` satırlarını ekleyin; eklemezseniz davetler oluşturulur ama e-posta gönderilmez.

### 2.3 Backend
```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```
Beklenen çıktılar:

- `npm run db:seed` şu beş satırı yazar:
  ```
  Roller hazir: ADMIN, RECEPTION, DEPT_MANAGER, EMPLOYEE
  Departmanlar hazir: Genel, Bilgi Teknolojileri, Muhasebe
  Test kullanicilari hazir: admin@smartoffice.test, resepsiyon@smartoffice.test, yonetici@smartoffice.test, calisan@smartoffice.test
  Kiosk hazir: Gelistirme kiosku, KVKK ve ISG metinleri (2026-12)
  Oda ve masalar hazir: Toplantı Odası 1, Toplantı Odası 2, Masa A-1, Masa A-2
  ```
- `npm run dev`: `API 3000 portunda calisiyor`

Tarayıcıda http://localhost:3000/api/health adresi `{"status":"ok"}` döndürmelidir.

> `.env.example` geliştirme için hazır değerler içerir (gerçek parola değildir). Üretimde bu değerler **kullanılmaz**.

> **Windows PowerShell:** `npm` komutu "running scripts is disabled on this system" hatası verirse `npm` yerine `npm.cmd` yazın (ör. `npm.cmd run dev`). Yürütme ilkesini değiştirmeniz gerekmez.

`backend/.env` dosyanız Hafta 4'ten önce oluşturulduysa `.env.example`'daki "Hafta 4" bloğunu (`OFFICE_LAT`, `OFFICE_LNG`, `OFFICE_RADIUS_M`, `LOCATION_MAX_ACCURACY_M`, `ATTENDANCE_QR_TTL_S`, `ATTENDANCE_LATE_AFTER`, `KIOSK_RATE_LIMIT_PER_MINUTE`, `SEED_KIOSK_KEY`) ekleyin. Ofis koordinatı yoksa devam kayıtları açılır ama hepsi resepsiyon incelemesine düşer.

### 2.4 Frontend
Yeni bir terminalde:
```bash
cd frontend
npm install
npm run dev
```
http://localhost:5173 adresinde sayfa açılmalıdır.

### 2.5 Test kullanıcıları (yalnızca geliştirme)
| Rol | E-posta | Parola | Departman |
|---|---|---|---|
| `ADMIN` | `admin@smartoffice.test` | `Admin123!dev` | Genel |
| `RECEPTION` | `resepsiyon@smartoffice.test` | `Test123!dev` | Genel |
| `DEPT_MANAGER` | `yonetici@smartoffice.test` | `Test123!dev` | Bilgi Teknolojileri (yöneticisi) |
| `EMPLOYEE` | `calisan@smartoffice.test` | `Test123!dev` | Bilgi Teknolojileri |

Muhasebe departmanı boştur.

### 2.6 Kiosk (giriş tableti)

Kiosk ekranları kullanıcı oturumu olmadan, cihaz anahtarıyla çalışır:

| Adres | Ne için |
|---|---|
| http://localhost:5173/kiosk | Ziyaretçi ekranı: "Davetim var" (QR sorgusu) / "Davetim yok" (KVKK + İSG onaylı kayıt) |
| http://localhost:5173/kiosk/devam | Çalışan devam QR'ı (30 sn'de bir yenilenir); çalışan **Kişisel › Devamım**'dan okutur |

İlk açılışta ekran cihaz anahtarı ister; anahtar o tarayıcıda saklanır.

- **Geliştirme:** seed bir kiosk oluşturur. Anahtarı `gelistirme-kiosk-anahtari-yalnizca-yerel-0001` (ya da `SEED_KIOSK_KEY`). İsterseniz `frontend/.env.local` içine `VITE_KIOSK_KEY=...` yazarak sormasını engelleyebilirsiniz.
- **Yeni cihaz:** backend klasöründe
  ```bash
  npm run kiosk:create -- "Lobi kiosku"
  ```
  Anahtar **yalnızca bir kez** ekrana yazılır (veritabanında özeti tutulur); kaybolursa yeni cihaz oluşturun ve eskisini veritabanında pasife alın (`kiosk_devices."isActive" = false`); pasif cihazın anahtarı hemen reddedilir.

### 2.7 Kargo ve rezervasyon (Hafta 5)

- Hafta 5 migration'ı PostgreSQL'in `btree_gist` eklentisini açar (rezervasyon çakışma kısıtı için). Eklenti PostgreSQL ile birlikte gelir ve veritabanı sahibi tarafından açılabilir; `docker compose` ile kurulan veritabanında ek işlem gerekmez. Güncellemeden sonra `npx prisma migrate deploy && npm run db:seed` çalıştırın.
- Seed örnek olarak 2 oda ve 2 masa ekler (**Yönetim › Oda ve masalar**'dan değiştirilebilir).
- Kullanılmayan rezervasyonları otomatik iptal eden görev sunucuyla birlikte başlar; `DISABLE_JOBS=true` ile kapanır. Süreler `.env.example`'daki Hafta 5 bloğundadır.
- SMTP ayarlıysa kargo kaydında alıcıya e-posta da gider; ayarlı değilse yalnızca uygulama içi bildirim yazılır.

### 2.8 Dashboard ve raporlar (Hafta 6)

- Yeni migration yok. Excel ve PDF için üç paket eklendi (`fflate`, `pdfkit`, `dejavu-fonts-ttf`); güncellemeden sonra `backend` klasöründe `npm install` çalıştırın. Yazı tipi paketle gelir, sisteme yazı tipi kurmak gerekmez.
- Ekranlar: **Yönetim › Genel bakış** ve **Raporlar**, **Departmanım › Departman raporları**, **Resepsiyon › Raporlar**. Resepsiyonun **Bugünkü ziyaretler** ekranında anlık doluluk kartı var.
- Rapor sınırları kodda sabittir (`backend/src/config/reports.js`): en fazla 92 günlük aralık, dışa aktarmada en fazla 5000 satır, oda kullanımı için iş günü 08:00–18:00.
- Genel bakış boş bir veritabanında sıfır gösterir. Örnek görünüm için [Hafta 6 demosuna](demo/hafta6/README.md) bakın.

### 2.9 Acil durum, KVKK ve hesap güvenliği (Hafta 7)

- Yeni migration var: güncellemeden sonra `cd backend && npx prisma migrate deploy` çalıştırın. Migration mevcut bütün hesapları **e-postası doğrulanmış** sayar; seed hesapları da doğrulanmıştır.
- `backend/.env` dosyanıza `.env.example`'daki yeni satırları ekleyin:

| Değişken | Varsayılan | Ne işe yarar |
|---|---|---|
| `APP_URL` | `ALLOWED_ORIGINS`'in ilk adresi | Parola sıfırlama ve e-posta doğrulama e-postalarındaki bağlantının açılacağı frontend adresi. Üretimde gerçek adresi yazın |
| `RETENTION_VISITOR_DAYS` | 365 | Ziyaretçinin adı, e-postası ve telefonu son ziyaretinden bu kadar gün sonra anonimleşir |
| `RETENTION_LOGIN_ATTEMPT_DAYS` | 90 | Giriş denemeleri bu kadar gün sonra silinir |
| `RETENTION_NOTIFICATION_DAYS` | 180 | Okunmuş bildirimler okunduktan bu kadar gün sonra silinir |
| `RETENTION_SESSION_DAYS` | 30 | Kapanmış oturumlar ve kullanılmış hesap bağlantıları bu kadar gün sonra silinir |
| `FORGOT_PASSWORD_RATE_LIMIT` | 10 | IP başına 15 dakikada en fazla parola sıfırlama isteği (isteğe bağlı) |
| `ACCOUNT_TOKEN_RATE_LIMIT` | 20 | IP başına 15 dakikada en fazla yeni parola / e-posta doğrulama isteği (isteğe bağlı) |
| `LOGIN_RATE_LIMIT` | 20 | IP başına 15 dakikada en fazla hatalı giriş denemesi. Yalnızca E2E ve yük testi için yükseltilir; normal kurulumda boş bırakın |

- **Yeni kullanıcılar** e-postalarındaki doğrulama bağlantısını açmadan giriş yapamaz. Geliştirmede e-postalar Mailpit'e düşer (http://localhost:8025). SMTP ayarlı değilse bağlantı yalnızca `NODE_ENV=development` iken backend konsoluna yazılır; diğer durumlarda **Yönetim › Kullanıcılar › Doğrulama gönder** ile SMTP ayarlandıktan sonra yeniden gönderin.
- Saklama görevi sunucuyla birlikte başlar ve günde bir çalışır; `DISABLE_JOBS=true` ile kapanır. Denetim kaydı hiçbir zaman silinmez.
- Ekranlar: **Yönetim › Acil durum** ve **KVKK talepleri**, **Resepsiyon › Acil durum** ve **Ziyaretçi KVKK talebi**, **Kişisel › KVKK taleplerim**; giriş ekranında **Parolamı unuttum**. Örnek akış için [Hafta 7 demosuna](demo/hafta7/README.md) bakın.
- Acil durum modülü fiziksel alarm, sensör ya da turnikeye bağlı değildir; liste, olay başladığı andaki giriş kayıtlarından oluşur.
- Sunucu bir ters vekilin (nginx, yük dengeleyici) arkasında çalışacaksa `TRUST_PROXY=1` yazın; yoksa hız sınırları bütün kullanıcılar için ortak işler ve audit log'da vekilin IP'si görünür. Yerel geliştirmede boş kalır.

### 2.10 Güvenlik taraması düzeltmeleri (Hafta 9 sonrası)

Yeni ayarlar aşağıdadır; hepsinin varsayılanı güvenlidir, `.env` dosyanızı değiştirmeniz gerekmez. Mevcut `backend/.env` dosyanızda `SMTP_REQUIRE_TLS` yoksa geliştirmede kapalı sayılır ve Mailpit eskisi gibi çalışır.

| Değişken | Varsayılan | Ne işe yarar |
|---|---|---|
| `REPORT_EXPORT_RATE_LIMIT_PER_MINUTE` | 10 | Kullanıcı başına dakikada en fazla rapor dışa aktarma (PDF/XLSX); aynı anda tek dışa aktarma (isteğe bağlı) |
| `INVITATION_RATE_LIMIT` | 30 | Kullanıcı başına 15 dakikada en fazla davet oluşturma ve yeniden gönderme (ikisi birlikte sayılır; isteğe bağlı) |
| `INVITATION_MAX_RESENDS` | 5 | Bir davetin en fazla kaç kez yeniden gönderilebileceği (isteğe bağlı) |
| `INVITATION_DAILY_LIMIT` | 100 | Ev sahibi başına son 24 saatte en fazla davet (isteğe bağlı) |
| `RESERVATION_MAX_ACTIVE_PER_USER` | 10 | Kullanıcı başına en fazla etkin, bitmemiş rezervasyon (isteğe bağlı) |
| `LOGIN_ACCOUNT_MAX_FAILURES` | 50 | Bir e-posta için bütün IP adreslerinden 15 dakikada toplam en fazla hatalı giriş; aşılınca hesap her IP için 15 dakika kilitlenir. Aynı e-posta ve IP için sınır 5'tir (isteğe bağlı) |
| `VISIT_MAX_DAYS_AHEAD` | 30 | Bir ziyaretin en fazla kaç gün sonrası için planlanabileceği (isteğe bağlı) |
| `VISIT_MAX_DURATION_HOURS` | 24 | Bir ziyaretin en fazla süresi, saat (isteğe bağlı) |
| `SMTP_REQUIRE_TLS` | üretimde `true` | 587/STARTTLS bağlantısında şifrelemeyi zorunlu kılar; sunucu STARTTLS sunmazsa e-posta düz metin gitmez, gönderim hata verir. Geliştirmede (Mailpit) `false` |

- Üretimde SMTP sunucusu 587 portunda STARTTLS sunmuyorsa e-postalar artık gönderilmez ve backend günlüğünde hata görünür. Sağlayıcınızın STARTTLS ya da 465 (`SMTP_SECURE=true`) desteklediğinden emin olun.
- Aynı kullanıcı bir rapor indirmesi bitmeden ikincisini başlatırsa `429` ile "Önceki dışa aktarma henüz bitmedi" iletisi alır.
- Yedek karşılaştırma betiği (`compare-db.js`) adresleri artık `SOURCE_DATABASE_URL` ve `TARGET_DATABASE_URL` ortam değişkenlerinden okur ([Yedekleme §4](yedekleme.md#4-geri-yükleme)). Yedekleme betikleri parolayı komut satırına yazmaz; kullanım değişmedi.

## 3. Günlük kullanım

| İş | Komut |
|---|---|
| Veritabanını başlat / durdur | `docker compose up -d` / `docker compose stop` |
| Test e-postalarını görme | http://localhost:8025 (Mailpit) |
| Birim testleri | `cd backend && npm test` |
| Gerçek veritabanıyla entegrasyon testleri | `cd backend && npm run test:integration` (ayrı `smart_office_test` veritabanını kendisi oluşturur; geliştirme verinize dokunmaz) |
| Şema değiştirdikten sonra migration | `cd backend && npx prisma migrate dev --name aciklama` |
| Başkasının şema değişikliğini alma | `git pull origin main` sonra `cd backend && npx prisma migrate deploy` |
| Veritabanını **tamamen sıfırlama** | `docker compose down -v` sonra `docker compose up -d`, `npx prisma migrate deploy`, `npm run db:seed` |

`docker compose down -v` veritabanı verisini **siler**. `docker volume prune` ya da `docker system prune --volumes` komutlarını kullanmayın: bilgisayarınızdaki diğer projelerin birimlerini de silebilir.

## 4. Sorun giderme

### 4.1 `P1000: Authentication failed against database server`
En sık neden: **bilgisayarınızda Docker dışında kurulu bir PostgreSQL**, aynı portu tutuyor ve bağlantı yanlış sunucuya gidiyor. Parolanız doğru olsa bile bu hata çıkar ve Docker loglarında hiç iz görünmez.

Teşhis (Git Bash'te):
```bash
powershell.exe -Command "netstat -ano | findstr :5432"
powershell.exe -Command "Get-Process -Id PID | Select-Object ProcessName,Id"
```
İkinci komutta `PID` yerine ilk komuttaki `LISTENING` satırının en sağındaki gerçek sayıyı yazın (yer tutucu bir sayı çalışmaz). `com.docker.backend` ya da `wslrelay` normaldir. `postgres` görüyorsanız çakışma vardır.

Sağlıklı bir kurulumda Docker portu `netstat` çıktısında `LISTENING` olarak **görünmeyebilir** (Docker Desktop portları Windows'ta farklı bir mekanizmayla açar). Bu bir sorun değildir. Asıl doğrulama, uygulamanın izleyeceği yolu deneyen şu komuttur:
```bash
cd backend
npx prisma migrate status
```
`Database schema is up to date!` (ya da henüz uygulanmamış migration listesi) görüyorsanız bağlantı doğru sunucuya gidiyor demektir. `P1000` görüyorsanız yukarıdaki çakışma teşhisini uygulayın.

Çözüm: Docker'ın dış portunu değiştirin. `docker-compose.yml` içinde `"5432:5432"` yerine `"5434:5432"` yazın, `backend/.env` içindeki `DATABASE_URL`'de portu da `5434` yapın. Sonra veritabanını sıfırlayın (Bölüm 3). Bu değişikliği **commit etmeyin**, yalnızca kendi bilgisayarınıza özeldir.

Diğer olası neden: konteyner eski bir parolayla oluşmuştur. `POSTGRES_PASSWORD` yalnızca veri klasörü **ilk oluşurken** uygulanır, sonradan değiştirmek etkisizdir. Çözüm yine `docker compose down -v` ve yeniden kurulumdur.

### 4.2 `Can't reach database server`
Docker Desktop kapalı ya da konteyner çalışmıyor. Docker Desktop'ı açın, `docker compose up -d` çalıştırın, `docker ps` ile `Up` durumunu doğrulayın.

### 4.3 `cannot connect to the Docker daemon` / `error during connect`
Docker Desktop henüz tam açılmamış. "Engine running" görünene kadar bekleyin ve komutu tekrarlayın.

### 4.4 `port is already allocated`
Aynı portu başka bir konteyner ya da program kullanıyor. Bölüm 4.1'deki teşhisi uygulayıp portu değiştirin.

### 4.4.1 `toomanyrequests` / `429 Too Many Requests` (Docker imajı indirilirken)
Docker Hub, oturum açmadan yapılan imaj indirmelerini sınırlar. `docker login` ile ücretsiz hesabınızla oturum açın ya da bir süre bekleyip `docker compose up -d` komutunu tekrarlayın. Yalnızca veritabanı gerekiyorsa `docker compose up -d db` yeterlidir; Mailpit olmadan davetler oluşturulur ama e-posta gönderilmez.

### 4.5 npm: `packages have install scripts not yet covered by allowScripts`
npm 11 ve üzeri, paketlerin kurulum betiklerini onay istemeden çalıştırmaz. Prisma paketleri için:
```bash
npm install-scripts ls
npm install-scripts approve prisma
npm install-scripts approve @prisma/client
npm install-scripts approve @prisma/engines
npm rebuild
```
Listede başka paket çıkarsa, güvendiğiniz geliştirme araçlarıysa (ör. `@parcel/watcher`, `unrs-resolver`) onaylayın.

### 4.6 `npm audit` güvenlik uyarıları
`npm audit fix --force` çalıştırmayın, paketleri bozabilir. Uyarıların çoğu geliştirme araçlarının dolaylı bağımlılıklarındandır. Güncelleme gerekiyorsa ayrı bir dalda ve PR ile yapılır.

Bilinen durum: Prisma CLI zincirindeki (`prisma` → `@prisma/config`) iki uyarı `backend/package.json`'daki `overrides` ile kapatıldı; `backend` içinde `npm audit --omit=dev` 0 gösterir. `deepmerge-ts` 8.0.2'ye yükseltildi (Hafta 9, [Güvenlik ve gizlilik §12](guvenlik-ve-gizlilik.md#12-bağımlılık-taraması-npm-audit)). `effect` uyarısı (Hafta 8, #153) `backend/package.json`'daki `overrides` ile aynı ana sürümün düzeltilmiş sürümüne (3.22.6) yükseltilerek kapatıldı.

### 4.7 Terminal yapıştırma sorunları (Git Bash)
Yapıştırılan komutun başında `^[[200~` görünüyorsa:
```bash
bind 'set enable-bracketed-paste off'
echo "set enable-bracketed-paste off" >> ~/.inputrc
```
Çok satırlı komutlar bozuluyorsa satırları tek tek yapıştırın.

### 4.8 Oturum açılıyor ama sayfa yenilenince çıkış yapıyor / `CSRF koruması` hatası
Frontend'i `backend/.env` içindeki `ALLOWED_ORIGINS` listesinde olmayan bir adresten açıyorsunuz (ör. `http://127.0.0.1:5173` ya da üretim adresi). `/api/auth/refresh` ve `/api/auth/logout` bu durumda `403` döner. Adresi listeye ekleyin (virgülle ayırarak, sonda `/` olmadan) ve backend'i yeniden başlatın:
```
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

### 4.9 Yeni kullanıcı "E-posta adresiniz doğrulanmamış" uyarısı alıyor
Hafta 7'den sonra açılan hesaplar e-posta doğrulaması ister. Mailpit'te (http://localhost:8025) doğrulama e-postasını açın. Bağlantı 24 saat geçerlidir; süresi dolduysa **Yönetim › Kullanıcılar** ekranında kullanıcının satırındaki **Doğrulama gönder** ile yenisini gönderin. Bağlantı `localhost:5173` yerine başka bir adrese gidiyorsa `APP_URL`'i düzeltip backend'i yeniden başlatın.

### 4.10 `.env` hakkında
`backend/.env` dosyası **asla commit edilmez**. `git status` çıktısında `.env` görünüyorsa commit etmeyin. Yeni bir ortam değişkeni eklerseniz yalnızca `backend/.env.example` dosyasına ekleyin.

## 5. Uçtan uca testler (Playwright)

Testler `e2e/` klasöründedir. Backend ve frontend'i kendisi başlatır (backend 3100, frontend 5174 portunda); geliştirme sunucularınız açıkken de çalışır.

**Bir kez yapılacaklar:**

1. `docker compose up -d` ile veritabanını ve Mailpit'i başlatın. Testler e-posta bağlantılarını Mailpit'ten okur.
2. E2E veritabanını oluşturun:

   ```bash
   docker compose exec db createdb -U aos smart_office_e2e
   ```

3. Bağımlılıkları ve tarayıcıyı kurun:

   ```bash
   cd e2e
   npm install
   npx playwright install chromium
   ```

**Çalıştırma** (`e2e/` klasöründe):

| İş | Komut |
|---|---|
| Bütün testler (masaüstü ve telefon) | `npx playwright test` |
| Yalnızca masaüstü | `npx playwright test --project=masaustu` |
| Tek dosya | `npx playwright test tests/smoke.spec.js` |
| Tarayıcıyı görerek | `npx playwright test --headed` |
| Son çalıştırmanın raporu | `npx playwright show-report` |

Notlar:

- Testler yalnızca adında `e2e` geçen veritabanına yazar (varsayılan `smart_office_e2e`; değiştirmek için `E2E_DATABASE_URL`). Geliştirme veritabanınıza dokunulmaz.
- Her çalıştırmada göçler uygulanır ve seed çalışır; veritabanı silinmez. Testler her seferinde benzersiz sentetik veri ürettiği için tekrar çalıştırmak sorun olmaz. Veritabanını temizlemek isterseniz `docker compose exec db dropdb -U aos smart_office_e2e` ve ardından yukarıdaki `createdb` komutunu çalıştırın.
- Testler tek işçiyle sırayla çalışır (aynı anda tek açık acil durum olayı olabilir).
- Seed hesapları testlerde kilitlenmez ve parolaları değiştirilmez. Bunu gerektiren bir test, `createUser` yardımcısıyla kendi hesabını açar (`e2e/support/fixtures.js`).
- Seçiciler rol ve erişilebilir adla yazılır (`getByRole`, `getByLabel`); CSS sınıfına bağlanmaz.
- CI'daki `e2e` işi aynı testleri PostgreSQL ve Mailpit servisleriyle çalıştırır. Bir test kırılırsa HTML raporu ve iz dosyaları işin "Artifacts" bölümünden indirilebilir.


## 6. Üretim kurulumu (Docker)

Bu bölüm uygulamanın bir sunucuda gerçek kullanıcılara açılmasını anlatır (H9-1, [#165](https://github.com/Smart-Office-AOS/smart-office-aos/issues/165)). Geliştirme kurulumundan (Bölüm 2) farkları:
- Seed çalıştırılmaz. Test hesapları, geliştirme kiosku ve örnek odalar yoktur.
- İlk yönetici kurulum betiğiyle açılır.
- Bütün gizli değerler yeniden üretilir.

### 6.1 Ne kurulur

`docker-compose.prod.yml` dört servis tanımlar:

| Servis | İmaj | Görevi |
|---|---|---|
| `db` | `postgres:16` | Veritabanı. Dışarıya port açmaz; veri `pgdata` biriminde kalır |
| `migrate` | `smart-office-backend` | Göçleri uygular ve çıkar. Backend yalnızca bu adım başarıyla bitince başlar |
| `backend` | `smart-office-backend` | API. Root olmayan kullanıcıyla çalışır; imajda kabuk ve paket yöneticisi yoktur |
| `frontend` | `smart-office-frontend` | nginx. Arayüzü sunar ve `/api` isteklerini backend'e aktarır. Dışarıya açılan tek porttur (`HTTP_PORT`, varsayılan 8080) |

İmajlara `.env` dosyaları, testler, geliştirme bağımlılıkları ve geliştirme seed'i (bilinen test parolaları ve kiosk anahtarı) girmez.

### 6.2 Gereksinimler

| Gereksinim | Neden |
|---|---|
| Docker Engine ve Docker Compose v2 (`docker compose version`) | Servisler bu dosyayla kurulur |
| Alan adı ve **HTTPS** | Oturum çerezi yalnızca HTTPS üzerinden gönderilir. Tarayıcılar kamera (QR okuma) ve konum (devam kaydı) iznini de yalnızca HTTPS'te verir. HTTPS, bulut sağlayıcısının yük dengeleyicisinde ya da sunucudaki bir ters vekilde sonlanır ve `HTTP_PORT`'a yönlendirilir |
| **SMTP** hesabı | Davet, parola sıfırlama ve e-posta doğrulama bağlantıları e-postayla gider. SMTP olmadan yeni kullanıcılar hesaplarını doğrulayamaz ve giriş yapamaz |

`HTTP_PORT` sunucunun bütün ağ arayüzlerinde açılır. HTTPS'i aynı sunucudaki bir ters vekil sonlandırıyorsa bu porta dışarıdan doğrudan erişilmemelidir: güvenlik duvarıyla kapatın ya da `docker-compose.prod.yml`'deki port satırını `"127.0.0.1:${HTTP_PORT:-8080}:80"` yapın. Aksi hâlde doğrudan gelen biri `X-Forwarded-For` başlığıyla kendini başka bir IP gibi gösterebilir ve hız sınırlarını aşabilir.

### 6.3 İlk kurulum

1. Repoyu indirin ve ayar dosyasını oluşturun:
   ```bash
   git clone https://github.com/Smart-Office-AOS/smart-office-aos.git
   cd smart-office-aos
   cp .env.production.example .env.production
   ```
2. `.env.production` dosyasını doldurun. Gizli değerleri şu komutlarla üretin; veritabanı parolası bağlantı adresine yazıldığı için yalnızca harf ve rakamdan oluşmalıdır:
   ```bash
   openssl rand -hex 24
   ```
   ```bash
   openssl rand -hex 32
   ```
   İlki `POSTGRES_PASSWORD`, ikincisi `JWT_SECRET` olur. `ALLOWED_ORIGINS` ve `APP_URL`, kullanıcıların açacağı HTTPS adresidir (ör. `https://ofis.example.com`, sonda `/` olmadan). Önünde yük dengeleyici varsa `TRUST_PROXY=2` yazın. `.env.production` commit edilmez (`git status`'ta görünmemelidir).
3. İmajları derleyip başlatın:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
   ```
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production ps -a
   ```
   `migrate` için `Exited (0)`, `backend` için `healthy` görünmelidir. Göç hatası olursa `logs migrate` ile bakın.
4. Rolleri, kiosk bilgilendirme metinlerini ve ilk yöneticiyi oluşturun. Parola ortam değişkeniyle verilir; `read -rs` yazılanı ekrana yansıtmaz ve kabuk geçmişine yazmaz:
   ```bash
   read -rs -p "Yönetici parolası: " ADMIN_PASSWORD; echo; export ADMIN_PASSWORD
   ```
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm -e ADMIN_PASSWORD backend scripts/bootstrap.js yonetici@ofis.example.com Ad Soyad
   ```
   ```bash
   unset ADMIN_PASSWORD
   ```
   Parola en az 8, en çok 128 karakter olmalıdır. Betik tekrar çalıştırılabilir: var olan kayda dokunmaz, bir yönetici zaten varsa yeni yönetici açmaz. Parola komut satırına argüman olarak yazılmaz.
5. Onaylı KVKK ve İSG metinlerini ekleyin. Metin verilmezse betik örnek metinleri ekler ve uyarır; örnek metinler hukuki metin değildir. Onaylı metinler bir JSON dosyasında verilir:
   ```json
   [
     { "type": "KVKK", "version": "2027-01", "title": "…", "body": "…" },
     { "type": "ISG", "version": "2027-01", "title": "…", "body": "…" }
   ]
   ```
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm -v ./metinler.json:/app/metinler.json:ro backend scripts/bootstrap.js --notices metinler.json
   ```
   Dosya kapsayıcıya salt okunur bağlanır ve kapsayıcıdaki kullanıcı (uid 65532) tarafından okunabilmelidir (`chmod 644 metinler.json`). Dosyadaki her yeni sürüm eklenir ve kioskta en son eklenen gösterilir. Var olan sürüm değiştirilmez, çünkü ziyaretçi onayları metnin sürümüne bağlıdır. Metin değişince yeni bir `version` ile tekrar çalıştırın.
6. Kiosk tableti için cihaz anahtarı oluşturun. Anahtar yalnızca bir kez yazılır:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm backend scripts/createKioskDevice.js "Lobi tableti"
   ```
7. HTTPS adresini açıp ilk yöneticiyle giriş yapın. Departmanları, odaları ve kullanıcıları **Yönetim** menüsünden oluşturun.

İmajda `npm` yoktur. Betikler yukarıdaki gibi yollarıyla çalıştırılır (`scripts/bootstrap.js`, `scripts/createKioskDevice.js`).

### 6.4 Güncelleme

```bash
git pull
```
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Yeni göçler `migrate` adımında kendiliğinden uygulanır. Güncellemeden önce yedek alın (6.5).

### 6.5 Yedek

[`docs/yedekleme.md`](yedekleme.md) betikleri üretim kurulumunda da çalışır; `pg_dump` `db` kapsayıcısının içinde çağrılır:

```bash
set -a; . ./.env.production; set +a
PG_DUMP="docker compose -f docker-compose.prod.yml --env-file .env.production exec -T db pg_dump" \
DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@localhost:5432/${POSTGRES_DB}" \
  bash scripts/backup/backup-db.sh
```

`docker compose -f docker-compose.prod.yml down -v` veritabanı birimini **siler**; üretimde kullanmayın.

### 6.6 Doğrulama

**Yapılanlar (13.12.2026, Linux, Docker 29.9.3; commit `6e28068`, kurulum betiği için `1feb947`):** Temiz bir klonda imajlar derlendi ve `up` ile başlatıldı. Sonuçlar:
- Dört göç uygulandı (`migrate` `Exited (0)`) ve backend `healthy` oldu.
- Kurulum betiği şunları yaptı: rolleri ve örnek metinleri ekledi; parola verilmeden yönetici açmadı; ilk yöneticiyi açtı ve ikinci çalıştırmada yeni yönetici açmadı. İlk sürümdeki etkileşimli parola sorusu pty altında denendiğinde Backspace'ten sonra parolayı ekrana yansıttığı görüldü; kaldırıldı, parola yalnızca `ADMIN_PASSWORD` ile verilir. `--notices` ile yeni sürüm eklendi; aynı dosya ikinci kez verilince sürüm tekrar eklenmedi.
- nginx üzerinden şunlar çalıştı:
  - `/api/health`
  - Giriş ve `Secure` bayraklı yenileme çerezi
  - Yenileme isteği. Başka bir kökenden gelen yenileme isteği `403` aldı
  - Yetkili liste isteği ve rapor PDF'i (`%PDF`; yazı tipi imajda)
  - Kiosk anahtarıyla `/api/kiosk/notices` (`200`); anahtarsız istek `401` aldı
  - Derin bağlantı (`/admin/users`), güvenlik başlıkları, tarayıcıda giriş ve sayfa yenilemesinden sonra oturumun sürmesi
- Denetim kaydında ve giriş denemelerinde istemcinin adresi kaydedildi, nginx kapsayıcısının adresi kaydedilmedi. İstemcinin gönderdiği sahte `X-Forwarded-For` dikkate alınmadı.
- Yedek betiği üretim veritabanından yedek aldı (`BASARILI`).
- İmajlarda `.env`, seed, test parolası ve geliştirme kiosk anahtarı aranarak bulunmadı.
- İmaj boyutları: backend 613 MB, frontend 94 MB.

Bu doğrulamada derleme, ajan vekili arkasındaki bir bulut oturumunda yapıldı. Bu yüzden Dockerfile'ların yerel bir kopyasına vekil sertifikası satırları eklendi; depodaki Dockerfile'larda bu satırlar yoktur.

**Yapılmayanlar:** Gerçek alan adı ve HTTPS ile kurulum, bulut sağlayıcısında çalıştırma ve SMTP ile e-posta gönderimi. Bunlar H9-2 ([#166](https://github.com/Smart-Office-AOS/smart-office-aos/issues/166)) ve H9-3'te ([#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167)) ekip tarafından yapılacak. Windows'ta Docker Desktop ile derleme de denenmedi.
