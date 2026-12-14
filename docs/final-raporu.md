# Smart Office (AOS) – Final raporu

> **Durum: taslak** ([#175](https://github.com/Smart-Office-AOS/smart-office-aos/issues/175)). Bulut kurulumu (H9-2), bulutta doğrulama (H9-3), kullanılabilirlik oturumları (H8-9), başka bilgisayarda kurulum provası (H8-10), ekip kararları (H9-9), demo provası ve sunum (H9-10) tamamlandıkça ilgili bölümler doldurulacak. Raporda yalnızca ölçülmüş değerler yer alır; ölçülmemiş bir değer için "ölçülmedi" yazılır.

## 1. Proje özeti

Smart Office (AOS), bir ofisin ziyaretçi, çalışan devamı, kargo, oda ve masa rezervasyonu, acil durum ve KVKK talebi kayıtlarını tek bir web uygulamasında toplar. Merkezde imzalı, süreli ve tek kullanımlık QR ile çalışan ziyaretçi yönetimi vardır. Proje 9 haftalık bir bitirme projesidir; roller ve ana sorumluluklar README'deki "Ekip" bölümündedir.

Roller: çalışan, departman yöneticisi, resepsiyon, sistem yöneticisi (admin); ziyaretçi kiosku kullanır. Ekranlar ve sık işler [Kullanıcı kılavuzunda](kullanici-kilavuzu.md).

## 2. Gereksinimlerin karşılanma durumu

Ayrıntılı gereksinimler [SRS](srs/srs.md) belgesindedir.

**SRS kabul kriterleri (§8):** 11 maddenin 10'u işaretli. Açık olan madde: "Kurulum, test ve canlı demo başka bir bilgisayarda tekrarlanabiliyor (MNT-01)". Bu madde H8-10 kurulum provası ([#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161)) ve canlı demo provasıyla kapanacak.

**README kabul kriterleri:** 10 maddenin 9'u işaretli; her işaretli maddenin yanında kanıt bağlantısı var. Açık olan madde aynıdır: kurulum ve demonun başka bir bilgisayarda tekrarlanması.

**Ekip onayı bekleyen kararlar:** K8, K10, K14 ve K16–K24 uygulandı, ekip onayı bekliyor ([SRS §9](srs/srs.md), [#173](https://github.com/Smart-Office-AOS/smart-office-aos/issues/173)). Her karar için uygulanan hâl, test, öneri ve değişiklik maliyeti: [Karar önerileri](karar-onerileri.md). Sonuç ekip tarafından yazılacak.

## 3. Mimari

- **Arayüz:** React 19 ve Vite; tek sayfa uygulaması, rol tabanlı menü.
- **API:** Node.js 22 ve Express 5; JWT erişim belirteci ve dönen yenileme çerezi, Zod ile girdi doğrulama.
- **Veritabanı:** PostgreSQL 16, Prisma ORM; 27 tablo, 23 enum, 4 göç.
- **Üretim kurulumu:** iki Docker imajı (nginx ile sunulan arayüz ve backend; göçler backend imajıyla ayrı bir serviste çalışır) ve `docker-compose.prod.yml`.

Belgeler: [Sistem mimarisi ve UML](uml/sistem-mimarisi-ve-uml.md), [ER diyagramı](er/er-diagram.md), [Veri sözlüğü](er/veri-sozlugu.md), [API sözleşmesi](api/api-sozlesmesi.md), [OpenAPI 3.1](api/openapi.yaml), [Kurulum rehberi](kurulum.md).

Veri sözlüğü ve OpenAPI belgesi birim testleriyle koda bağlıdır: şemada ya da rota listesinde belge güncellenmeden yapılan değişiklik testi kırar (`backend/tests/dataDictionary.test.js`, `backend/tests/openapi.test.js`).

## 4. Test sonuçları

### 4.1 Otomatik testler

| Tür | Hafta 8 sonu (12.12.2026, `31b071c`, CI dahil) | Hafta 9 sonu (13.12.2026, yerel) |
|---|---|---|
| Backend birim (Jest) | 407 geçti | 422 geçti (33 dosya); güvenlik düzeltmeleriyle 430 (34 dosya), ikinci düzeltmelerle 431 (35 dosya) |
| Backend entegrasyon (Jest + Supertest, PostgreSQL) | 220 geçti | 236 geçti (29 dosya); ikinci güvenlik düzeltmeleriyle 237 |
| Frontend birim (Vitest) | 132 geçti | 136 geçti (21 dosya) |
| Uçtan uca (Playwright, masaüstü ve telefon) | 59 geçti, 3 bilerek atlandı | 63 geçti, 7 bilerek atlandı |

Hafta 9 sütunu yerel çalıştırmadır: backend `1a24d6d`, frontend ve E2E `4337874` üzerinde. E2E'de yeni atlanan 4 test, alt sekme çubuğunu denetleyen ve yalnızca telefonda çalışan testlerin masaüstü kopyalarıdır. Hafta 9 PR'ında ([#177](https://github.com/Smart-Office-AOS/smart-office-aos/pull/177)) `c94c7e6` üzerinde CI'ın beş işi de yeşil: backend (Redocly dahil), backend-integration, frontend, e2e ve üretim imajlarını derleyip `docker-compose.prod.yml` ile başlatan `production-images` ([çalıştırma](https://github.com/Smart-Office-AOS/smart-office-aos/actions/runs/49061840912)). Hafta 9 sonrası PR'da ([#178](https://github.com/Smart-Office-AOS/smart-office-aos/pull/178)) `698d580` üzerinde de beş iş yeşil; bu çalıştırma rapor özetindeki SQL değişikliğini, Davetlerim düzeltmesini ve `deepmerge-ts` 8.0.2 ile üretim imajı derlemesini kapsar ([çalıştırma](https://github.com/Smart-Office-AOS/smart-office-aos/actions/runs/49135860866)). Kaynaklar: [Hafta 8 test raporu](test/hafta8-test-raporu.md), [Hafta 9 iyileştirmeleri](test/hafta9-iyilestirmeler.md).

### 4.2 Güvenlik testleri

Belirteç, istek kaynağı, hız sınırı, girdi ve sahiplik (IDOR) testleri ile bulunup düzeltilen iki açık (B1, B2): [Güvenlik testleri](test/guvenlik-testleri.md). Hafta 9'da rol değişikliğinin hemen etkili olması üç entegrasyon testiyle eklendi.

### 4.3 Yük testi

Yerel ortamda 30 ve 40 eşzamanlı kullanıcıyla dört koşu: [Yük testi](test/yuk-testi.md). PERF-01 ölçüp raporlamayı ister, hedef değer vermez. Eşzamanlı girişlerin sunucuyu kilitlemesi (Y1) bulundu ve düzeltildi. Hafta 9 kodu 13.12.2026'da aynı senaryoyla yerelde yeniden koşturuldu: dört koşuda hata %0, giriş dışı uçlarda en yüksek süre 36–172 ms ([Yük testi §8](test/yuk-testi.md#8-hafta-9-yeniden-koşu-yerel)). Bulutta tekrar: H9-3 ([#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167)), ekip yapar.

### 4.4 Yedekleme ve geri yükleme

Yedek betiği ve geri yükleme provası: [Yedekleme](yedekleme.md). Sunucuda günlük zamanlama H9-3'te kurulacak.

### 4.5 Kullanılabilirlik

Görev senaryoları ve SUS anketi hazır: [Kullanılabilirlik](test/kullanilabilirlik.md). Oturumlar yapılmadı ([#160](https://github.com/Smart-Office-AOS/smart-office-aos/issues/160)); SUS puanı yoktur. Uzman incelemesi ve ölçülen ekran bulguları aynı belgededir.

## 5. Güvenlik ve gizlilik

Kimlik doğrulama, yetki, belirteçler, hız sınırları, kişisel veri envanteri, saklama ve anonimleştirme, KVKK talepleri, log ve denetim kaydı, yedeklerin korunması, OWASP Top 10 (2021) gözden geçirmesi ve `npm audit` sonuçları: [Güvenlik ve gizlilik](guvenlik-ve-gizlilik.md).

- `npm audit`: frontend ve e2e 0 uyarı. Backend üretim bağımlılıklarında da 0: Prisma CLI zincirindeki tek yüksek uyarı (`deepmerge-ts`) `overrides` ile yamalı sürüme yükseltilerek kapatıldı. Geliştirme araçlarında 19 orta uyarı kalır, üretim imajına girmez.
- Claude Security otomatik taraması `34b5a1a` üzerinde çalıştırıldı ama eksik kaldı: kullanım kotası dolduğu için 16 bileşenden 12'si okundu. Okunmayan dört bileşen önce `low`, sonra `322a0da` üzerinde `medium` düzeyde tarandı; `medium` tarama 9 düşük bulgu daha doğruladı (M1–M9). Bunlardan ikisi düzeltildi (eşzamanlı KVKK talebi, yedekleme betiğinde parola), biri sınırlandı (davet gönderimine kullanıcı başına sınır). KVKK silmenin kapsamıyla ilgili dört bulgu (M2–M4, M9) ve rezervasyon üst sınırı (M6) ekip kararına bırakıldı. İlk taramada doğrulanan 7 bulgudan (1 orta, 6 düşük) biri düzeltildi (SMTP'de STARTTLS zorunluluğu), biri sınırlandı (rapor dışa aktarmaya kullanıcı başına sınır). Biri orta olmak üzere beşi bir kuralı ya da şemayı değiştirdiği için ekip kararına bırakıldı ([Karar önerileri §4](karar-onerileri.md#4-güvenlik-taraması-bulguları)). Taramaların kapsamı, sınırları ve bulgular: [Güvenlik ve gizlilik §13](guvenlik-ve-gizlilik.md#13-otomatik-güvenlik-taraması).
- KVKK metinleri ve saklama süreleri yetkili bir danışmanca doğrulanmalıdır; uygulama bu konuda bir uygunluk iddiası taşımaz.

## 6. Bilinen sınırlar

- Acil durum modülü yangın alarmına, sensöre ya da turnikeye bağlı değildir; kişi listesi uygulamadaki giriş kayıtlarından oluşur.
- Konum tek başına kanıt değildir; QR, konum ve resepsiyon incelemesi birlikte değerlendirilir.
- Yapılmamış ekranlar (kişisel ana sayfa, profil ve oturumlar, Ekibim, sistem ayarları) menüde gösterilmez ([#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176)).
- Sabit sınırlı listeler sayfalama yapmaz; sınır aşılınca uyarı gösterir.
- Güvenlikle ilgili sınırlar: [Güvenlik ve gizlilik §14](guvenlik-ve-gizlilik.md#14-bilinen-sınırlar).

## 7. Açık işlerin durumu

13.12.2026 itibarıyla açık issue'lar. Hafta 9 PR'ları ([#177](https://github.com/Smart-Office-AOS/smart-office-aos/pull/177), [#178](https://github.com/Smart-Office-AOS/smart-office-aos/pull/178)) birleşince teslim edilenler kapatılacak; kalanlar gerekçesiyle teslim sonrasına bırakılacak.

| Issue | Konu | Durum |
|---|---|---|
| [#160](https://github.com/Smart-Office-AOS/smart-office-aos/issues/160) | H8-9 Kullanılabilirlik testi (SUS) | Hazırlık tamam; oturumlar ekip yapar |
| [#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161) | H8-10 Başka bilgisayarda kurulum | Ekip yapar |
| [#165](https://github.com/Smart-Office-AOS/smart-office-aos/issues/165) | H9-1 Üretim imajları | Teslim edildi; imajlar CI'da temiz makinede derlenip başlatıldı ([PR #177](https://github.com/Smart-Office-AOS/smart-office-aos/pull/177)) |
| [#166](https://github.com/Smart-Office-AOS/smart-office-aos/issues/166) | H9-2 Bulut kurulumu | Ekip yapar |
| [#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167) | H9-3 Bulutta doğrulama | Ekip yapar (H9-2'ye bağlı). Yük testi Hafta 9 koduyla yerelde yeniden koşturuldu ([Yük testi §8](test/yuk-testi.md#8-hafta-9-yeniden-koşu-yerel)) |
| [#168](https://github.com/Smart-Office-AOS/smart-office-aos/issues/168) | H9-4 OpenAPI | Teslim edildi; CI yeşil ([PR #177](https://github.com/Smart-Office-AOS/smart-office-aos/pull/177)) |
| [#169](https://github.com/Smart-Office-AOS/smart-office-aos/issues/169) | H9-5 Veri sözlüğü | Teslim edildi |
| [#170](https://github.com/Smart-Office-AOS/smart-office-aos/issues/170) | H9-6 Kullanıcı kılavuzu | Teslim edildi; 17 ekran görüntüsü sentetik veriyle eklendi. Okuma denemesi ekipte |
| [#171](https://github.com/Smart-Office-AOS/smart-office-aos/issues/171) | H9-7 Güvenlik ve gizlilik | Belge teslim edildi, `deepmerge-ts` uyarısı kapatıldı; otomatik tarama 16 bileşenden 12'sini okudu, 1 bulgu düzeltildi, 1 bulgu sınırlandı, 5 bulgu ekip kararında; kalan 4 bileşen `medium` düzeyde tarandı: 9 düşük bulgu, 2'si düzeltildi, 1'i sınırlandı, kalanı ekip kararında ([#180](https://github.com/Smart-Office-AOS/smart-office-aos/issues/180)) |
| [#172](https://github.com/Smart-Office-AOS/smart-office-aos/issues/172) | H9-8 Hafta 8 bulguları | Tamamlandı. Üç madde düzeltildi; rapor özetindeki ziyaret sayımı veritabanına taşındı, önce/sonra ölçümü [Hafta 9 iyileştirmeleri §3](test/hafta9-iyilestirmeler.md#3-rapor-özetinde-ziyaret-sayımı-düzeltildi) |
| [#173](https://github.com/Smart-Office-AOS/smart-office-aos/issues/173) | H9-9 Ekip kararları | Karar başına öneri belgesi hazır ([Karar önerileri](karar-onerileri.md)); kararlar ve danışman görüşü ekipte |
| [#174](https://github.com/Smart-Office-AOS/smart-office-aos/issues/174) | H9-10 Demo ve sunum | Senaryo ve sunum taslağı hazır ([demo belgesi §5](demo/final/README.md#5-sunum-taslağı)); yer tutucuların doldurulması, prova ve sunum ekipte |
| [#175](https://github.com/Smart-Office-AOS/smart-office-aos/issues/175) | H9-11 Final raporu | Bu taslak |
| [#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176) | Yapılmamış ekranlar | Menüden kaldırıldı; ekranların yapılıp yapılmayacağı ekip kararı. Telefondaki iki görünüm bulgusu (acil durum geçmişi, kesilen sekme adları) düzeltildi |

## 8. Ekip katkıları

Ekip tarafından yazılacak.

## 9. Teslim paketi

Teslim paketi kontrol listesi ve bağlantıları README'deki "Teslim Paketi" bölümündedir. Eksik öğeler: bulut ortamı ve canlı demo adresi, sunumun son hâli (taslak hazır, yer tutucular ekipte) ve bu raporun ekip tarafından doldurulacak bölümleri.
