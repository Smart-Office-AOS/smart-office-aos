# Hafta 8 test raporu (H8-11, #162)

**Tarih:** 12 Aralık 2026 · **Dal:** `claude/relaxed-mayer-nvlott` · **Kapsam:** [Hafta 8 – Güvenlik ve test](https://github.com/Smart-Office-AOS/smart-office-aos/milestone/7) kilometre taşındaki H8-1 … H8-11 (#152–#162)

Hafta 8'de yeni özellik eklenmedi; yalnızca test, düzeltme ve belge çalışması yapıldı. Bu rapordaki her sayı yerel ortamda ölçüldü ve kaynağı belirtildi. Kullanılabilirlik oturumları (H8-9) ve başka bilgisayarda kurulum provası (H8-10) ekip tarafından yapılacak. Bu ikisinin sonucu henüz yok ve rapora sonuç yazılmadı.

## 1. Durum

| Issue | Konu | Durum | Belge / kanıt |
|---|---|---|---|
| [#152](https://github.com/Smart-Office-AOS/smart-office-aos/issues/152) H8-1 | Playwright altyapısı, CI'da e2e işi | Tamam | `e2e/`, `.github/workflows/ci.yml`, `docs/kurulum.md` §5 |
| [#153](https://github.com/Smart-Office-AOS/smart-office-aos/issues/153) H8-2 | Hafta 7 kontrolünden kalan arayüz ve bağımlılık düzenlemeleri | Tamam | §4 |
| [#154](https://github.com/Smart-Office-AOS/smart-office-aos/issues/154) H8-3 | E2E: giriş, oturum, hesap güvenliği | Tamam | `e2e/tests/auth.spec.js` |
| [#155](https://github.com/Smart-Office-AOS/smart-office-aos/issues/155) H8-4 | E2E: ziyaretçi, kiosk, kargo, rezervasyon, devam | Tamam | `visitors`, `kiosk-walkin`, `parcels-reservations`, `attendance` spec dosyaları |
| [#156](https://github.com/Smart-Office-AOS/smart-office-aos/issues/156) H8-5 | E2E: acil durum, KVKK, onaylar, raporlar | Tamam | `emergency`, `privacy`, `approvals-reports` spec dosyaları |
| [#157](https://github.com/Smart-Office-AOS/smart-office-aos/issues/157) H8-6 | Eşzamanlılık, IDOR ve güvenlik testleri | Tamam | [guvenlik-testleri.md](guvenlik-testleri.md) |
| [#158](https://github.com/Smart-Office-AOS/smart-office-aos/issues/158) H8-7 | k6 yük testi (30–40 kullanıcı) | Tamam | [yuk-testi.md](yuk-testi.md) |
| [#159](https://github.com/Smart-Office-AOS/smart-office-aos/issues/159) H8-8 | Yedekleme ve geri yükleme provası | Tamam (günlük zamanlama belgede; sunucuda kurulumu Hafta 9) | [../yedekleme.md](../yedekleme.md) |
| [#160](https://github.com/Smart-Office-AOS/smart-office-aos/issues/160) H8-9 | Kullanılabilirlik testi (SUS) | **Materyal hazır, oturumlar yapılmadı** | [kullanilabilirlik.md](kullanilabilirlik.md) |
| [#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161) H8-10 | Başka bilgisayarda kurulum provası | **Şablon hazır, prova yapılmadı** | [kurulum-provasi.md](kurulum-provasi.md) |
| [#162](https://github.com/Smart-Office-AOS/smart-office-aos/issues/162) H8-11 | Bu rapor | Tamam | Bu belge |

H8-9 ve H8-10 açık kalır. İkisi de insan katılımı gerektiriyor: 15–20 gönüllü ve bir ekip üyesinin kendi bilgisayarı. Yapılmazlarsa gerekçesiyle Hafta 9'a taşınmalıdır.

## 2. Otomatik testler

Son çalıştırma: 12 Aralık 2026, `8596d71` (yerel). Aynı commit'te CI'daki dört iş de (backend birim, backend entegrasyon, frontend, e2e) başarılı. PostgreSQL 16.15, Node.js 22.23.5.

| Tür | Araç | Dosya | Test | Sonuç | Hafta 7 sonu |
|---|---|---:|---:|---|---|
| Backend birim | Jest | 30 | 407 | 407 geçti | 398 |
| Backend entegrasyon | Jest + Supertest, gerçek PostgreSQL | 27 | 220 | 220 geçti | 193 |
| Frontend birim | Vitest + Testing Library | 20 | 132 | 132 geçti | 123 |
| Frontend statik | ESLint, `npm run build` | — | — | temiz, derleme başarılı | aynı |
| Uçtan uca | Playwright: `masaustu` (1280 px) ve `telefon` (iPhone 13) | 9 | 62 (31 × 2 görünüm) | 59 geçti, 3 bilerek atlandı | yoktu |

Atlanan üç test telefon görünümündedir: kiosk yalnızca masaüstü/tablet için tasarlandığından iki kiosk testi, bir de devam testinin uzun bekleme adımı (telefon görünümü giriş testinde sınanıyor). Son tam E2E çalıştırmasından önceki çalıştırmada `auth.spec.js` içindeki doğrulama testi telefon görünümünde iki kez düştü: sayfa geçişi sırasında giriş alanı yerine önceki sayfanın kartı bulunuyordu. Bulucu `getByRole('textbox', …)` olarak değiştirildi; `auth` ve `smoke` testleri 3 tekrarda 84/84, ardından tam paket 59/59 geçti.

Komutlar `docs/kurulum.md` §5 ve [guvenlik-testleri.md](guvenlik-testleri.md) girişinde. CI'da dört iş var (backend birim, backend entegrasyon, frontend, e2e); dalın son CI sonucu PR'da görülür.

### 2.1 Uçtan uca kapsam

| Dosya | Akışlar |
|---|---|
| `smoke.spec.js` | Dört rolle giriş ve ana sayfa, oturumsuz yönlendirme, yenilemede oturumun geri kurulması, kiosk açılışı, yeni hesabın doğrulanıp giriş yapması |
| `auth.spec.js` | Hatalı parola, 5 denemede kilit, yetkisiz sayfa, çıkıştan sonra geri tuşu, e-posta doğrulama, parola sıfırlama ve diğer oturumların kapanması |
| `visitors.spec.js` | Davet, QR ile giriş ve çıkış (QR Mailpit'teki e-postadan çözülür), tekrar kullanım ve iptal reddi, ev sahibi bildirimi |
| `kiosk-walkin.spec.js` | Kiosk davet sorgusu, davetsiz kayıt, resepsiyonda "Kaydet ve giriş yap" |
| `parcels-reservations.spec.js` | Kargo kaydı, bildirim, teslim; rezervasyon çakışması, iptal, kullanım onayı |
| `attendance.spec.js` | Konumlu giriş, tekrar koruması, çıkış; konumsuz kaydın resepsiyon onayı |
| `emergency.spec.js` | Başlatma, ikinci başlatmanın reddi, iki rolün işaretlemesi, sonlandırma, PDF |
| `privacy.spec.js` | KVKK erişim, düzeltme ve silme talepleri; ziyaretçinin anonimleşmesi |
| `approvals-reports.spec.js` | İzin ve devam düzeltmesi onayı/reddi, rapor kapsamı, Excel ve PDF |

Akışların sonunda ilgili audit log kaydı da ekranda doğrulanır.

## 3. Güvenlik, yük ve yedekleme

### 3.1 Güvenlik ve IDOR (H8-6)

Ayrıntı: [guvenlik-testleri.md](guvenlik-testleri.md).

- Eşzamanlılık: aynı QR'nin iki okutması, iptal ile okutma yarışı, e-posta doğrulama bağlantısının beş eşzamanlı kullanımı, düzeltme talebine eşzamanlı kararlar. Her birinde tek işlem başarılı oluyor ve tek audit kaydı yazılıyor.
- Belirteç: süresi dolmuş, imzası değiştirilmiş, başka anahtarla imzalanmış ve `alg: none` belirteçler 401 alıyor. Çıkıştan sonra yenileme çalışmıyor. Yanlış `Origin` ile yenileme ve çıkış 403 alıyor.
- Girdi: sayfalama sınırları, uzun alanlar, 200 KB gövde ve bozuk QR çeşitleri reddediliyor.
- Hız sınırı: giriş ve hesap bağlantısı uçları 429 ve `Retry-After` döndürüyor.
- IDOR: bütün sahiplik kontrollerinin hangi testle doğrulandığı tabloda (guvenlik-testleri §5). Rota erişim testi (`routeAccess.int.test.js`) bütün uç noktaları oturumsuz ve dört rolle deniyor.
- Her yeni testin hatayı gerçekten yakaladığı, kod geçici olarak bozularak gösterildi (testin kırmızıya döndüğü görüldü, sonra kod geri alındı).
- **Claude Security taraması yapılamadı.** Tarama aracı bu oturumda gerekli iş akışı aracını bulamadı. Tarama, iş akışları açık bir oturumda yeniden denenmeli (Hafta 9 girdisi).

### 3.2 Yük testi (H8-7)

Ayrıntı: [yuk-testi.md](yuk-testi.md). Hedef değer yok (SRS açık madde 7); ölçüldü ve raporlandı.

| Koşu | Kullanıcı | İstek | İstek/sn | Hata % | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| vu30-1 | 30 | 21 272 | 70,3 | 0,00 | 4,2 | 22,1 |
| vu30-2 | 30 | 21 325 | 70,4 | 0,00 | 4,3 | 26,0 |
| vu40-1 | 40 | 28 046 | 92,6 | 0,00 | 4,4 | 27,1 |
| vu40-2 | 40 | 28 010 | 92,4 | 0,00 | 4,4 | 29,6 |

Ortam: 4 vCPU, 16 GB; k6, arka uç ve PostgreSQL aynı kapsayıcıda. Bulut ortamındaki yanıt sürelerini göstermez.

### 3.3 Yedekleme ve geri yükleme (H8-8)

Ayrıntı: [../yedekleme.md](../yedekleme.md) §5.

- Docker Compose biçimi (kapsayıcı içinde `pg_dump` ve `pg_restore`) de denendi; fark çıkmadı.
- `backup-db.sh` iki kez başarılı, bir kez (olmayan veritabanı) hatalı çalıştı; üçü de yedekleme kaydına yazıldı. Saklama sayısı (`KEEP`) denendi.
- Yedek boş bir veritabanına 0,8 sn'de geri yüklendi. Dolu veritabanına geri yükleme reddedildi.
- 28 tablonun satır sayıları ve içerik özetleri kaynakla aynı (0 fark). Karşılaştırma betiğinin farkı yakaladığı ayrıca denendi.
- Geri yüklenen veritabanında göç durumu güncel. Uygulamaya giriş yapıldı, listeler kaynakla aynı.

## 4. Bulunan ve düzeltilen hatalar

| # | Nerede bulundu | Hata | Düzeltme |
|---|---|---|---|
| 1 | H8-2 (Hafta 7 kontrolü) | ADMIN menüsünde "Acil durum" bağlantısı iki kez görünüyordu; resepsiyonun "KVKK talebi" adı ADMIN'in "KVKK talepleri" ile karışıyordu | Tekrar kaldırıldı; menü adı "Ziyaretçi KVKK talebi" oldu |
| 2 | H8-2 | Telefonda resepsiyonun bugünkü ziyaretler tablosu yatay kayıyordu | 640 px altında kart görünümü |
| 3 | H8-3 | Telefonda hesap menüsü düğmesinin erişilebilir adı yoktu | `aria-label` eklendi |
| 4 | H8-4 | Davetsiz ziyaretçinin QR'ı olmadığı için bugünkü ziyaretler sayfasında Giriş/Çıkış düğmesi işe yaramıyordu | Düğme doğrudan manuel işlem penceresini açıyor; birim testi eklendi |
| 5 | H8-6 (B1) | Pasife alınan ya da silinen kullanıcının erişim belirteci 15 dakikaya kadar çalışmaya devam ediyordu (AUTH-10) | Her istekte hesap durumu kontrol ediliyor |
| 6 | H8-6 (B2) | Davet iptali ile QR okutması aynı anda olunca PostgreSQL deadlock'ı oluşuyor, istek 500 alıyordu | Kilit sırası eşitlendi; yarışı kaybeden 409 alıyor |
| 7 | H8-8 | Yedekleme kaydı satırlarının sonunda fazladan boşluk vardı | Betik düzeltildi |
| 8 | H8-11 (E2E günlüğündeki React uyarısı) | Kullanıcı listesi yalnızca ad-soyada göre sıralanıyordu. Aynı adı taşıyan kullanıcılarda sayfalar örtüşüyordu: bir kullanıcı iki sayfada görünüyor, bir başkası hiç görünmüyordu. Audit log ekranındaki kişi seçicisinde aynı kişi iki kez çıkıyordu | Sıralamaya `id` eklendi; KVKK talepleri ve acil durum geçmişi listelerine de. `users.int.test.js`: 41 aynı adlı kullanıcı 7'şerli sayfalarla dolaşılır, her biri tam bir kez gelmeli (düzeltmeden önce kırmızı: 40 farklı kullanıcı) |
| 9 | H8-7 (Y1, [#163](https://github.com/Smart-Office-AOS/smart-office-aos/issues/163)) | Parola doğrulaması (`bcryptjs`) olay döngüsünde çalışıyordu: eşzamanlı girişler sırayla işleniyor, aradaki bütün istekler bekliyordu. 10 giriş sırasında `GET /api/health` 2,1–2,3 sn sürdü | Parola işlemleri `worker_threads` havuzunda (`passwordHasher.js`); `bcryptjs` ve maliyet 12 değişmedi, yeni bağımlılık yok. Aynı ölçümde `health` 0,001–0,005 sn; 30 kullanıcının girişi en çok 4,4 sn (önce 8,1). `passwordHasher.test.js` (7 test). Ayrıntı: [yuk-testi.md](yuk-testi.md) §5.2 |

Ayrıca bağımlılıklarda: kullanılmayan `socket.io` kaldırıldı; Prisma CLI'nın `effect` bağımlılığı güncellendi (H8-2).

## 5. Kabul kriterleri

| Kriter | Önce | Şimdi | Kanıt |
|---|---|---|---|
| Audit log, bildirim ve yedek geri yükleme test edilmiştir (README) | ☐ | ☑ | `notifications.int.test.js`, audit kaydını okuyup doğrulayan 16 entegrasyon test dosyası, E2E akışlarında audit log doğrulaması, [yedekleme provası](../yedekleme.md) |
| Bildirim, audit log, veri saklama ve yedekleme akışları test edilmiş (SRS, NTF, AUD, REL-03) | ☐ | ☑ | Aynı, ayrıca `retention.int.test.js` |
| 30–40 eşzamanlı kullanıcı senaryosu çalıştırılmış ve raporlanmış (SRS, PERF-01) | ☐ | ☑ | [yuk-testi.md](yuk-testi.md) |
| Yetkisiz kullanıcı API üzerinden başka rolün/kullanıcının verisine erişemiyor (SRS, SEC-01) | ☐ (README'de ☑) | ☑ | `routeAccess.int.test.js`, [guvenlik-testleri.md](guvenlik-testleri.md) §5. README ile SRS arasındaki uyumsuzluk giderildi |
| Kurulum ve demo başka bir bilgisayarda tekrarlanabilir (README, SRS MNT-01) | ☐ | ☐ | H8-10 provası yapılmadı |

SRS açık madde 7 (performans hedefleri) için hedef konmadı. Ölçümler raporlandı; hedef kararı danışmanla verilecek.

## 6. Hafta 9 girdileri

**Teslim işleri**
- Bulut ortamına kurulum (deploy). Kurulumdan sonra:
  - yük testinin aynı senaryoyla yeniden çalıştırılması,
  - günlük yedek zamanlamasının sunucuda kurulması ([yedekleme.md](../yedekleme.md) §2),
  - sunucu dışı yedek kopyasının şifreleme kararı.
- Kullanıcı kılavuzu: rol başına kısa anlatım. Kullanılabilirlik görev senaryoları ([kullanilabilirlik.md](kullanilabilirlik.md) §A3) iskelet olarak kullanılabilir.
- OpenAPI: `docs/api/api-sozlesmesi.md` ve rota erişim testindeki uç listesi kaynak alınabilir.
- Sunum: Hafta 3–7 demoları ve bu rapor.

**Açık kalan Hafta 8 işleri**
- H8-9 (#160): 15–20 gönüllüyle SUS oturumları ve rapor.
- H8-10 (#161): bir ekip üyesinin kendi bilgisayarında kurulum provası.

**Bulgular ve iyileştirmeler**
- Sayfalamasız sabit sınırlı listeler (izin, rezervasyon, devam, kargo, KVKK talepleri): sınırı aşan kayıtlar görünmüyor ([yuk-testi.md](yuk-testi.md) §6).
- Rapor özetinde ziyaret sayımı uygulamada yapılıyor; veri büyürse sayım veritabanına (`groupBy`) taşınmalı.
- Rol değişikliği erişim belirtecine en çok 15 dakika geç yansıyor ([guvenlik-testleri.md](guvenlik-testleri.md) §6).
- Claude Security taraması iş akışları açık bir oturumda çalıştırılmalı.
- Ekip onayı bekleyen kararlar (K8, K10, K14, K16–K24; SRS §9).
