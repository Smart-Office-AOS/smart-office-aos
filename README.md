# Smart Office (AOS)

Bulut tabanlı ziyaretçi, çalışan devam, kargo ve ofis rezervasyon yönetim platformu. Merkezinde imzalı, süreli ve **tek kullanımlık QR** ile çalışan ziyaretçi yönetimi bulunur.

> Bitirme projesi · Süre: **9 hafta** · Akademik danışman: Dr. Öğr. Üyesi Abbas Uğuren

## Ekip

| Üye | Rol | Ana sorumluluk |
|---|---|---|
| Ömer Saydamoğlu | Backend ve mimari lideri | REST API, auth/RBAC, ziyaretçi daveti, QR doğrulama, devam API'leri, acil durum iş kuralları, KVKK yaşam döngüsü |
| Nazlım Aynacı | Frontend ve UI/UX lideri | Figma, React arayüzleri (admin, resepsiyon, kiosk, çalışan portalı), bildirim arayüzü, kullanılabilirlik testi |
| Talha Soydaş | Veritabanı, entegrasyon ve DevOps lideri | PostgreSQL/Prisma, ER tasarımı, kargo/rezervasyon verisi, bildirim entegrasyonu, rapor dışa aktarma, test otomasyonu, Docker, CI/CD, yedekleme |

## Teknoloji

React (Vite) · Node.js / Express · PostgreSQL · Prisma · SMTP · Jest · Supertest · Playwright · k6 · Docker · GitHub Actions

> Bildirimler arayüzde 60 saniyelik sorguyla gelir (K11). Socket.IO ve Firebase Cloud Messaging bağlanmadı; Hafta 7 sonunda özellik geliştirme durduğu için bağlanmayacak. Kullanılmayan `socket.io` paketi Hafta 8'de kaldırıldı (#153): kurulu ama bağlı olmayan paket, bağımlılık güvenlik uyarılarının da kaynağıydı. Uçtan uca testler Playwright ile (`e2e/`), yük testi k6 ile yapılır (`loadtest/`).

Mimari: **modüler monolit** (tek backend, tek veritabanı). Mobil için PWA/responsive web; native uygulama yok.

## Klasör Yapısı

```
smart-office-aos/
├── backend/            # Express + Prisma
├── frontend/           # React
├── e2e/                # Uçtan uca testler (Playwright), bkz. docs/kurulum.md §5
├── loadtest/           # Yük testi (k6) senaryosu ve veri hazırlığı, bkz. docs/test/yuk-testi.md
├── docs/               # SRS, UML, ER, API dokümanları
├── .github/workflows/  # CI/CD
├── docker-compose.yml
└── README.md
```

## Kurulum

Gereksinimler: Node.js 22.12 veya üzeri (ya da en az 20.19), Docker, Git.

```bash
git clone https://github.com/Smart-Office-AOS/smart-office-aos.git
cd smart-office-aos

# Veritabanı
docker compose up -d

# Backend
cd backend
cp .env.example .env
npm install
npx prisma migrate dev
npm run db:seed   # test kullanıcıları, departmanlar, kiosk, oda/masalar
npm run dev

# Frontend (yeni terminal)
cd frontend
npm install
npm run dev
```

`.env` dosyaları **asla** commit edilmez; yalnızca `.env.example` paylaşılır.

## Çalışma Kuralları

- `main` korumalıdır: doğrudan push yok, **Pull Request + en az 1 onay** zorunlu.
- Her iş bir issue'ya bağlıdır; her iş ayrı branch'te yapılır: `feature/...`, `fix/...`, `docs/...`
- Kritik kod (auth, QR, yetki) mutlaka başka bir ekip üyesince incelenir.
- Commit formatı: `feat:`, `fix:`, `docs:`, `chore:`, `test:`
- API sözleşmesi ve şema değişiklikleri ekibe önceden bildirilir; frontend, backend hazır olana kadar mock veri kullanır.
- Test ve demo verileri **sentetik** olmalıdır, gerçek kişisel veri kullanılmaz.
- Etiketler: `P0`, `P1`, `P2`, `backend`, `frontend`, `db`

## Öncelikler (9 haftaya göre)

| Öncelik | Kapsam |
|---|---|
| **P0 – Zorunlu** | Auth + RBAC, ziyaretçi daveti ve QR giriş/çıkış, resepsiyon ekranı, kiosk (temel), çalışan devamı (temel), temel kargo, temel rezervasyon, temel dashboard, audit log, KVKK temel kontroller, otomatik test, canlı demo |
| **P1 – Yüksek değer** | Departman yönetimi, bildirim merkezi (uygulama içi + e-posta), acil durum/tahliye (sade), Excel/PDF rapor, şifre sıfırlama, e-posta doğrulama, yedekleme/geri yükleme testi |
| **P2 – Zaman kalırsa** | 2FA, gelişmiş bildirim tercihleri, tam çoklu dil, gelişmiş rezervasyon analitiği, görsel iyileştirmeler |

**Kapsam daraltma sırası:** P2 → rezervasyon ileri takvim/analitik → kargo ek durumları → FCM push (e-posta + Socket.IO kalır).
**Asla ertelenmeyecekler:** QR güvenliği, RBAC, temel ziyaretçi akışı, veri koruma, testler.

## 9 Haftalık Plan

| Hafta | Hedef | Çıktı | Sorumlu ağırlığı |
|---|---|---|---|
| **1** | Analiz, tasarım, altyapı | Repo, Docker, CI, SRS (sade), kullanıcı hikâyeleri, mimari, UML, ER taslağı, Figma ana ekranlar, proje iskeleti | Hepsi |
| **2** | Hesap güvenliği ve organizasyon | Login, parola hash, JWT/refresh, RBAC, kullanıcı/rol/departman CRUD, giriş denemesi sınırlama | Ömer (API), Nazlım (ekranlar), Talha (şema/seed) |
| **3** | Ziyaretçi çekirdek akışı | Davet oluşturma, QR token (atomik tek kullanım), e-posta gönderimi, resepsiyon tarama, giriş/çıkış durum makinesi | Ömer, Nazlım, Talha |
| **4** | Kiosk, bildirim, çalışan devamı | Kiosk akışı, KVKK/İSG kayıtları, Socket.IO + uygulama içi bildirim, devam giriş/çıkış, izin talebi | Hepsi |
| **5** | Kargo ve rezervasyon | Kargo kabul/teslim + bildirim, oda/masa tanımı, çakışma kontrolü, iptal, otomatik iptal | Talha (veri), Nazlım (ekran), Ömer (kurallar) |
| **6** | Dashboard ve raporlama | Anlık doluluk, KPI kartları, filtreler, Excel/PDF dışa aktarma, audit log ekranı | Talha, Nazlım, Ömer |
| **7** | Acil durum ve gizlilik | Acil durum olayı + tahliye işaretleme + rapor, KVKK veri talepleri, saklama/anonimleştirme, şifre sıfırlama, e-posta doğrulama | Ömer, Nazlım, Talha |
| **8** | Güvenlik ve test | E2E (Playwright), eşzamanlılık (aynı QR 2 kez), IDOR/yetki testleri, k6 yük testi (30–40 kullanıcı), yedek geri yükleme, kullanılabilirlik testi (SUS) | Hepsi |
| **9** | Teslim ve sunum | Cloud deploy, canlı demo senaryosu, son düzeltmeler, kullanıcı kılavuzu, Swagger/OpenAPI, final raporu, sunum | Hepsi |

### Haftalık ritim

- **Pazartesi:** Sprint planlama (30 dk), issue'lar dağıtılır
- **Çarşamba:** Kısa durum toplantısı, engeller konuşulur
- **Cuma:** PR'lar birleştirilir, entegrasyon kontrolü, demo
- **Her hafta sonu:** `main` çalışır durumda olmalı

### Kritik kontrol noktaları

- **Hafta 3 sonu:** Ziyaretçi daveti → QR → giriş/çıkış uçtan uca çalışmalı. Çalışmıyorsa P1 işleri durdurulur.
- **Hafta 6 sonu:** Tüm P0 modüller çalışır olmalı.
- **Hafta 7 sonu:** Yeni özellik geliştirme **durur**; Hafta 8–9 yalnızca test, düzeltme ve teslim.

## Kabul Kriterleri

- [x] Davet oluşturulur, QR gönderilir, geçerli QR ile giriş/çıkış yapılır ([E2E ziyaretçi akışı](e2e/tests/visitors.spec.js), [ziyaret testleri](backend/tests/integration/visits.int.test.js), [Hafta 3 demosu](docs/demo/hafta3/README.md))
- [x] Tekrar kullanılan, süresi dolmuş, iptal edilmiş, değiştirilmiş QR reddedilir ([resepsiyon testleri](backend/tests/integration/reception.int.test.js), [geçerlilik pencereleri](backend/tests/integration/qrWindows.int.test.js))
- [x] Aynı QR'nin eşzamanlı iki taramasında yalnızca biri başarılı olur ([resepsiyon testleri](backend/tests/integration/reception.int.test.js): 20 denemede her seferinde tek başarılı tarama)
- [x] Yetkisiz kullanıcı başka rolün/kullanıcının verisine API'den erişemez ([rota erişim testi](backend/tests/integration/routeAccess.int.test.js) ve modül IDOR testleri, Hafta 7 genel kontrol)
- [x] Devam, kargo ve rezervasyon akışları uçtan uca çalışır ([E2E devam](e2e/tests/attendance.spec.js), [E2E kargo ve rezervasyon](e2e/tests/parcels-reservations.spec.js), [Hafta 4](docs/demo/hafta4/README.md) ve [Hafta 5](docs/demo/hafta5/README.md) demoları)
- [x] Rezervasyon çakışması veritabanı/iş mantığı seviyesinde engellenir ([rezervasyon testleri](backend/tests/integration/reservations.int.test.js), [şema testi](backend/tests/integration/schemaHafta5.int.test.js))
- [x] Dashboard verileri veritabanıyla tutarlıdır ([rapor testleri](backend/tests/integration/reports.int.test.js), [Hafta 6 demosu](docs/demo/hafta6/README.md))
- [x] Acil durum ekranı içerideki kişileri listeler ve tahliye durumunu kaydeder ([Hafta 7 demosu](docs/demo/hafta7/README.md))
- [x] Audit log, bildirim ve yedek geri yükleme test edilmiştir (entegrasyon testleri, E2E akışlarında audit log doğrulaması, [yedekten geri yükleme provası](docs/yedekleme.md); [Hafta 8 test raporu](docs/test/hafta8-test-raporu.md))
- [ ] Kurulum ve demo başka bir bilgisayarda tekrarlanabilir

## Sınırlar ve Uyarılar

- Sistem idari kayıt platformudur; fiziksel güvenlik ekipmanı veya resmi acil durum sistemlerinin yerine geçmez.
- Acil durum modülü yangın alarmı, sensör veya turnikeye bağlı değildir; gerçek zamanlı fiziksel konum garantisi vermez.
- Biyometrik veri / yüz tanıma kullanılmaz; çalışanlar giriş-çıkış dışında izlenmez.
- GPS konumu tek başına kesin kanıt değildir; QR + konum + gerektiğinde resepsiyon incelemesi birlikte değerlendirilir.
- Bu doküman teknik gereksinimdir, hukuki görüş değildir. KVKK metinleri ve saklama süreleri yetkili danışmanca doğrulanmalıdır.
- Performans için ölçülmemiş değerler başarı iddiası olarak yazılmaz.

## Teslim Paketi

Kaynak kod · Jira/GitHub Projects kayıtları · SRS, UML, ER · Swagger/OpenAPI ve veri sözlüğü · Test planı ve çıktıları · Güvenlik/gizlilik belgesi · Kullanıcı kılavuzu ve kurulum rehberi · Canlı demo, sunum ve final raporu

Depoda hazır olanlar:

- Proje kayıtları: [Haftalık kilometre taşları](https://github.com/Smart-Office-AOS/smart-office-aos/milestones?state=all) (Hafta 2–9) · [Issue'lar](https://github.com/Smart-Office-AOS/smart-office-aos/issues?q=is%3Aissue) · [Pull request'ler](https://github.com/Smart-Office-AOS/smart-office-aos/pulls?q=is%3Apr)
- Gereksinimler ve tasarım: [SRS](docs/srs/srs.md) · [Sistem mimarisi ve UML](docs/uml/sistem-mimarisi-ve-uml.md) · [ER diyagramı](docs/er/er-diagram.md) · [Veri sözlüğü](docs/er/veri-sozlugu.md) · [Rol-yetki matrisi](docs/rol-yetki-matrisi.md)
- API: [API sözleşmesi](docs/api/api-sozlesmesi.md) · [OpenAPI 3.1 belgesi](docs/api/openapi.yaml) (Swagger Editor ya da Swagger UI ile açılır)
- Kullanım: [Kullanıcı kılavuzu](docs/kullanici-kilavuzu.md) (rol başına sık işler, sentetik veriyle 17 ekran görüntüsü, hata mesajları, sınırlar)
- Kurulum ve işletim: [Kurulum rehberi](docs/kurulum.md) (üretim kurulumu §6) · [Yedekleme](docs/yedekleme.md)
- Güvenlik ve gizlilik: [Güvenlik ve gizlilik](docs/guvenlik-ve-gizlilik.md) (kişisel veri, saklama, KVKK talepleri, OWASP gözden geçirmesi, `npm audit`)
- Teslim: [Final demo senaryosu](docs/demo/final/README.md) (taslak, prova bekliyor) · [Final sunumu](https://claude.ai/artifact/4oyZPXq3o51nZAAtQ6ksUb) (taslak, ekip dolduracak) · [Final raporu](docs/final-raporu.md) (taslak) · [Ekip onayı bekleyen kararlar için öneriler](docs/karar-onerileri.md)
- Test: [Test planı](docs/test/test-plani.md) · [Hafta 8 test raporu](docs/test/hafta8-test-raporu.md) · [Güvenlik testleri](docs/test/guvenlik-testleri.md) · [Hafta 9 iyileştirmeleri](docs/test/hafta9-iyilestirmeler.md) · [Yük testi](docs/test/yuk-testi.md) · [Kullanılabilirlik](docs/test/kullanilabilirlik.md)

## Tasarım ve UI/UX

### Google Stitch Tasarımları

- Mobil (Çalışan Portalı): https://stitch.withgoogle.com/projects/16392963363715010478
- Web (Resepsiyon, Kiosk, Admin): https://stitch.withgoogle.com/projects/5439068229676821256

### Ekran İçerik Listesi

- [Ekran İçerik Listesi](docs/ui/ekran-icerik-listesi.md)

> Not: Figma aktarımında teknik hata yaşandığı için tasarım referansları Google Stitch üzerinden paylaşılmaktadır.

Ayrıntılı kurulum ve sorun giderme rehberi: [docs/kurulum.md][kurulum-rehberi]

[kurulum-rehberi]: docs/kurulum.md
