# Test planı

**Issue:** [#175](https://github.com/Smart-Office-AOS/smart-office-aos/issues/175) · **Durum:** Hafta 9 sonunda yazıldı

Bu belge projede uygulanan test yaklaşımını tek yerde toplar. Proje boyunca ayrı bir test planı belgesi tutulmadı; testler her issue'nun kabul ölçütleriyle birlikte yazıldı. Bu plan sonradan, uygulanan düzeyleri, araçları ve komutları anlatır. Sonuçlar bu belgede değil, aşağıda bağlantısı verilen raporlardadır.

## 1. Amaç ve kapsam

- SRS'teki işlevsel gereksinimlerin ve kabul ölçütlerinin otomatik testlerle sınanması.
- Yetki, sahiplik (IDOR), eşzamanlılık ve hız sınırı gibi güvenlik kurallarının sınanması.
- 30–40 eşzamanlı kullanıcıyla yük ölçümü (SRS PERF-01 ölçüp raporlamayı ister, hedef değer vermez).
- Yedekten geri yüklemenin prova edilmesi.
- Kullanılabilirliğin görev senaryoları ve SUS anketiyle ölçülmesi.

Kapsam dışı: fiziksel güvenlik donanımı (alarm, turnike) ile bütünleşme ve gerçek kullanıcı verisi. Bütün test verisi sentetiktir.

## 2. Test düzeyleri

| Düzey | Araç | Yer | Ne sınanır |
|---|---|---|---|
| Backend birim | Jest | `backend/tests/` | Servis kuralları (Prisma taklit edilir), doğrulama şemaları, yardımcılar; OpenAPI ve veri sözlüğünün kodla uyumu (`openapi.test.js`, `dataDictionary.test.js`) |
| Backend entegrasyon | Jest + Supertest, gerçek PostgreSQL | `backend/tests/integration/` | Uç noktalar, veritabanı kısıtları, durum makineleri, eşzamanlı istekler, rol ve sahiplik erişimi |
| Frontend birim | Vitest + Testing Library | `frontend/src/**/*.test.jsx` | Sayfa ve bileşen davranışı, form doğrulaması, menü ve yetki görünümü |
| Frontend statik | ESLint, `vite build` | `frontend/` | Kod kuralları, derlemenin başarısı |
| Uçtan uca | Playwright: `masaustu` (1280 px) ve `telefon` (iPhone 13) | `e2e/tests/` | Rol başına ana akışlar tarayıcıda, gerçek backend ve e-posta (Mailpit) ile |
| Güvenlik | Jest entegrasyon testleri, `npm audit`, otomatik kod taraması | [Güvenlik testleri](guvenlik-testleri.md), [Güvenlik ve gizlilik §13](../guvenlik-ve-gizlilik.md#13-otomatik-güvenlik-taraması) | Belirteç, istek kaynağı, hız sınırı, girdi, IDOR, bağımlılık uyarıları |
| Yük | k6 | `loadtest/` | 30 ve 40 eşzamanlı kullanıcıda hata oranı ve yanıt süreleri |
| Yedekleme | `scripts/backup/backup-db.sh`, geri yükleme provası | [Yedekleme §5](../yedekleme.md#5-geri-yükleme-provası) | Yedeğin alınması ve boş veritabanına geri yüklenmesi |
| Üretim imajı | Docker Compose, CI işi `production-images` | `.github/workflows/ci.yml` | İmajların temiz makinede derlenip başlaması, imajda geliştirme sırrı olmaması |
| Kullanılabilirlik | Görev senaryoları, SUS | [Kullanılabilirlik](kullanilabilirlik.md) | Gerçek katılımcılarla görev başarısı ve SUS puanı |
| Kurulum provası | Kontrol listesi | [Kurulum provası](kurulum-provasi.md) | Kurulumun başka bir bilgisayarda belgeden tekrarlanabilmesi |

## 3. Ortam ve komutlar

Yerel ortam [Kurulum rehberi §2](../kurulum.md#2-kurulum) ile kurulur. Entegrasyon testleri ayrı bir test veritabanı kullanır.

```bash
cd backend && npm test
```

```bash
cd backend && npm run test:integration
```

```bash
cd frontend && npm run lint && npm test && npm run build
```

```bash
cd e2e && npx playwright test
```

Uçtan uca testlerin ön koşulları (Mailpit, test veritabanı) [Kurulum rehberi §5](../kurulum.md#5-uçtan-uca-testler-playwright) bölümündedir. Yük testi `loadtest/run.sh` ile çalışır; ortam ve senaryo [Yük testi](yuk-testi.md) belgesindedir.

## 4. Sürekli bütünleştirme

Her pull request'te CI beş işi çalıştırır: backend birim (OpenAPI belgesinin Redocly denetimi dahil), backend entegrasyon, frontend (lint, test, derleme), uçtan uca ve üretim imajları. `main` dalına birleştirme için bir onaylayan inceleme gerekir; beş işin yeşil olması beklenir.

## 5. Giriş ve çıkış ölçütleri

- **Giriş:** issue'nun kabul ölçütleri yazılmış; gerekiyorsa API sözleşmesi ve şema güncellenmiş.
- **Çıkış:** yeni ya da değişen davranış için test var; hata düzeltmesinde test düzeltmeden önce kırmızı, sonra yeşil; CI'daki beş iş yeşil; ölçülmemiş bir değer rapora yazılmamış.
- Test atlamak ya da kapatmak CI'ı yeşile çevirmek için kullanılmaz. Bilerek atlanan testler gerekçesiyle raporda yazılıdır (örneğin kiosk testlerinin telefon görünümü).

## 6. Sorumluluklar

| İş | Kim |
|---|---|
| Otomatik testlerin yazılması ve CI | Geliştirme sırasında, her issue ile |
| Kullanılabilirlik oturumları ve SUS ([#160](https://github.com/Smart-Office-AOS/smart-office-aos/issues/160)) | Ekip yapar; gönüllü katılımcı gerekir |
| Başka bilgisayarda kurulum provası ([#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161)) | Ekip yapar |
| Bulutta doğrulama ve yük testinin bulutta tekrarı ([#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167)) | Ekip yapar; bulut kurulumuna bağlı |

## 7. Sonuçlar

- [Hafta 8 test raporu](hafta8-test-raporu.md)
- [Hafta 9 iyileştirmeleri](hafta9-iyilestirmeler.md)
- [Final raporu §4](../final-raporu.md#4-test-sonuçları)
- [Güvenlik testleri](guvenlik-testleri.md) · [Yük testi](yuk-testi.md) · [Kullanılabilirlik](kullanilabilirlik.md)
