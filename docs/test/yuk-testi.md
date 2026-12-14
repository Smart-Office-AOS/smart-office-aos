# Yük testi (PERF-01, PERF-02)

**Issue:** [#158](https://github.com/Smart-Office-AOS/smart-office-aos/issues/158) · **SRS:** PERF-01, PERF-02 · **Tarih:** 12 Aralık 2026, 11:55–12:17 UTC

PERF-01, 30–40 eşzamanlı kullanıcıyla yanıt süresi, hata oranı ve kaynak kullanımının **ölçülüp raporlanmasını** ister; bir hedef değer vermez. Bu belgede hedef ya da "yeterli/yetersiz" yargısı yoktur. Ölçülen değerler, ortam ve tekrar komutlarıyla birlikte verilir. Yapılan dört koşunun hepsi aşağıdadır.

## 1. Özet

- 30 ve 40 sanal kullanıcıyla ikişer koşu yapıldı; her koşu 5 dakika sürdü. Toplam 98 653 istek gönderildi, hiçbiri hata vermedi (HTTP 4xx/5xx ya da bağlantı hatası %0).
- Giriş dışındaki uç noktalarda ortanca (p50) süre 2–66 ms, p95 süre 5–88 ms arasında kaldı.
- **Bulgu Y1: Eşzamanlı girişler sunucuyu kilitliyordu (düzeltildi, §5.2).** Parola özeti `bcryptjs` ile Node'un tek iş parçacığında hesaplanıyor. Bir giriş tek başına 0,28–0,30 sn sürüyor; N giriş aynı anda gelince hepsi yaklaşık N × 0,28 sn sonra bitiyor (30 girişte 8,1 sn, 40 girişte 10,7–11,0 sn). Bu sürede diğer istekler de bekliyor: 10 eşzamanlı giriş sırasında `GET /api/health` 2,1–2,3 sn sürdü (tek başına 1 ms). Parola işlemi `worker_threads` havuzuna alındı ([#163](https://github.com/Smart-Office-AOS/smart-office-aos/issues/163)). 10 giriş sırasında `GET /api/health` artık 0,001–0,005 sn; 30 kullanıcının girişi 8,1 sn yerine en çok 4,4 sn sürüyor (§5.2).
- Rapor özeti (`GET /reports/summary`) çalıştırma sırasıyla yavaşladı (p50 26 → 66 ms). Olası neden koşuların test haftasına veri eklemesi. Sorgu planı incelendi; indeks bu sorguya yardım etmez (§6). Hafta 9'da ziyaret sayımı veritabanına alındı; aynı senaryonun yeniden koşusunda p50 9 → 13 ms (§8).

## 2. Ortam

| Alan | Değer |
|---|---|
| Makine | Bulut geliştirme kapsayıcısı: Intel Xeon @ 2,30 GHz, 4 vCPU, 16 GB RAM |
| İşletim sistemi | Ubuntu 24.04.5, çekirdek 6.18 |
| Yazılım | Node.js 22.23.5, PostgreSQL 16.15, Prisma 6.19.3, Express 5.3.0, k6 1.4.2 |
| Uygulama kodu | Ölçüm `cde62e0` koduyla yapıldı. Sonraki tek kod değişikliği (`8596d71`, sayfalı listelerde `id` ile sıralama) kullanıcı listesi, KVKK talepleri ve acil durum geçmişi uçlarını etkiler; bunların hiçbiri senaryoda yok |
| Arka uç | `NODE_ENV=production`, tek Node süreci, Prisma bağlantı havuzu varsayılan (9 bağlantı, `num_cpus × 2 + 1`) |
| E-posta | Davet e-postaları yerel Mailpit'e (SMTP 1025) gitti; dışarı posta gönderilmedi |
| Hız sınırı | `LOGIN_RATE_LIMIT=100000`. Bütün sanal kullanıcılar aynı IP'den (127.0.0.1) geldiği için yükseltildi; giriş sınırı zaten yalnızca başarısız denemeleri sayar. Senaryodaki diğer uçlarda hız sınırı yok |

**Önemli sınır:** Yük üreten k6, arka uç ve PostgreSQL aynı kapsayıcıda, aynı 4 çekirdeği paylaşarak çalıştı. İstekler yerel ağ üzerinden (loopback) gitti; TLS, ters vekil sunucu ve gerçek ağ gecikmesi yok. Sonuçlar bulut kurulumundaki gerçek yanıt sürelerini göstermez. Aynı senaryonun bulut ortamında çalıştırılması H9-3 ([#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167)) kapsamındadır ve henüz yapılmadı; Hafta 9'daki yeniden koşu da yereldir (§8).

## 3. Senaryo ve veri

### 3.1 Kullanıcı akışı (`loadtest/scenario.js`)

Sanal kullanıcıların yaklaşık %10'u resepsiyon, kalanı karma akıştır (30 kullanıcıda 27 + 3, 40 kullanıcıda 36 + 4). Karma akıştaki her 10. kullanıcı ADMIN, diğerleri çalışandır. Her sanal kullanıcı:

1. Koşu başında bir kez giriş yapar (`POST /api/auth/login`). Oturum 10 dakikada bir yenilenir; 5 dakikalık koşuda yenileme olmaz.
2. Her yinelemede sırayla şunları çağırır, sonra 1–3 sn bekler:
   - **Çalışan:** `GET /users/me`, `GET /notifications/unread-count`, `GET /visits?page=1&limit=20`, %30 olasılıkla `POST /visits` (davet; e-posta gönderimi dahil), `GET /reservations/me?scope=upcoming`, `GET /notifications?page=1&limit=20`.
   - **ADMIN:** `GET /users/me`, `GET /notifications/unread-count`, `GET /reports/summary` (son 7 gün), `GET /reports/occupancy`, ziyaret ve bildirim listeleri.
   - **Resepsiyon:** `POST /reception/scan` ile bir davetin QR kodunu okutur (giriş). Her okutma farklı, kullanılmamış bir QR kullanır.

**Senaryonun sınırı:** Bütün girişler koşunun ilk saniyelerinde, diğer trafikten önce olur. Bu yüzden uç nokta tabloları "giriş yokken" ölçülmüş sürelerdir. Giriş tablosundaki süreler ise 30–40 kişinin aynı anda giriş yaptığı bir anı gösterir (Y1). Koşu özetindeki "Maks" sütunu da bu girişlerden gelir.

### 3.2 Veri (`loadtest/prepare.js`)

Ayrı bir veritabanı kullanıldı (`smart_office_load`). Betik yalnızca adında `load` geçen veritabanında çalışır ve hiçbir kaydı silmez. Bütün veri sentetiktir: adlar ve adresler uydurmadır, ziyaretçi adresleri `example.com` alan adındadır.

- 48 kullanıcı: 40 çalışan, 4 ADMIN, 4 resepsiyon (`yuk-<rol>-NN@smartoffice.test`), parola özeti uygulamadaki gibi bcrypt maliyet 12. Seed hesaplarıyla birlikte 52 kullanıcı.
- 60 günlük geçmiş: devam kayıtları, ziyaretler, bildirimler ve rezervasyonlar.
- Her koşudan önce resepsiyon için 1500 yeni ziyaret ve tek kullanımlık QR kodu.

Veri her koşuda büyüdü: hazırlık 1500 ziyaret ekledi, davet oluşturma da 1028–1377 ziyaret ekledi. İlk koşu başında yaklaşık 4 100 ziyaret vardı. Son koşu bittiğinde satır sayıları şöyleydi: ziyaret 13 364, QR kodu 24 968, audit log 6 888, bildirim 2 654, devam kaydı 1 760, rezervasyon 360.

## 4. Sonuçlar

Koşular şu sırayla, aralarında 20 sn bekleyerek çalıştırıldı: vu30-1, vu40-1, vu30-2, vu40-2. Tablolarda aynı kullanıcı sayısındaki koşular yan yanadır.

Süreler k6'nın ölçtüğü istek süreleridir (`http_req_duration`, milisaniye). "Hata %", 2xx dışı yanıt ya da bağlantı hatası oranıdır. Kaynak örnekleri 2 saniyede bir `/proc` üzerinden alındı (`loadtest/sample.js`); CPU yüzdesi çekirdek cinsindendir (100 = bir çekirdeğin tamamı, 4 çekirdek = 400).

### 4.1 Koşu özeti

| Koşu | Sanal kullanıcı (karma + resepsiyon) | Süre | İstek | İstek/sn | Hata % | p50 ms | p95 ms | Maks ms |
|---|---|---|---:|---:|---:|---:|---:|---:|
| vu30-1 | 30 (27 + 3) | 5m | 21272 | 70.3 | 0.00 | 4.2 | 22.1 | 8149.4 |
| vu30-2 | 30 (27 + 3) | 5m | 21325 | 70.4 | 0.00 | 4.3 | 26.0 | 8143.5 |
| vu40-1 | 40 (36 + 4) | 5m | 28046 | 92.6 | 0.00 | 4.4 | 27.1 | 10694.9 |
| vu40-2 | 40 (36 + 4) | 5m | 28010 | 92.4 | 0.00 | 4.4 | 29.6 | 10977.1 |

### 4.2 Sunucu kaynakları (2 sn aralıklı örnek; CPU % = çekirdek yüzdesi, 4 çekirdek = 400)

| Koşu | Node CPU ort. | Node CPU maks. | Node RSS maks. MB | PostgreSQL CPU ort. | PostgreSQL CPU maks. | PostgreSQL RSS maks. MB | DB bağlantısı maks. | Örnek |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| vu30-1 | 39.8 | 100.4 | 244 | 5.2 | 10.0 | 470 | 9 | 155 |
| vu30-2 | 44.9 | 113.4 | 209 | 6.2 | 12.0 | 626 | 9 | 155 |
| vu40-1 | 55.8 | 102.4 | 266 | 7.7 | 11.5 | 548 | 9 | 155 |
| vu40-2 | 61.1 | 117.5 | 286 | 8.2 | 16.0 | 686 | 9 | 155 |

### 4.3 Uç noktalar: vu30-1

| Uç nokta | İstek | Hata % | p50 ms | p95 ms | Maks ms |
|---|---:|---:|---:|---:|---:|
| Giriş (POST /auth/login) | 30 | 0.00 | 8146.8 | 8149.1 | 8149.4 |
| GET /users/me | 3872 | 0.00 | 4.2 | 12.9 | 48.8 |
| GET /notifications/unread-count | 3872 | 0.00 | 2.4 | 5.0 | 51.1 |
| Genel bakış: GET /reports/summary (ADMIN) | 424 | 0.00 | 25.6 | 37.3 | 146.2 |
| Genel bakış: GET /reports/occupancy (ADMIN) | 424 | 0.00 | 7.9 | 17.2 | 89.4 |
| GET /visits (ziyaret listesi) | 3872 | 0.00 | 6.0 | 11.8 | 169.0 |
| POST /visits (davet oluşturma) | 1028 | 0.00 | 10.6 | 20.1 | 230.3 |
| GET /reservations/me | 3448 | 0.00 | 3.1 | 27.0 | 173.0 |
| GET /notifications | 3872 | 0.00 | 3.6 | 7.8 | 109.0 |
| POST /reception/scan (QR okutma) | 430 | 0.00 | 12.2 | 28.7 | 168.5 |

### 4.4 Uç noktalar: vu30-2

| Uç nokta | İstek | Hata % | p50 ms | p95 ms | Maks ms |
|---|---:|---:|---:|---:|---:|
| Giriş (POST /auth/login) | 30 | 0.00 | 4994.6 | 8103.8 | 8143.5 |
| GET /users/me | 3881 | 0.00 | 4.1 | 15.5 | 824.8 |
| GET /notifications/unread-count | 3881 | 0.00 | 2.4 | 4.9 | 825.8 |
| Genel bakış: GET /reports/summary (ADMIN) | 419 | 0.00 | 49.3 | 66.7 | 821.7 |
| Genel bakış: GET /reports/occupancy (ADMIN) | 419 | 0.00 | 17.2 | 34.8 | 994.9 |
| GET /visits (ziyaret listesi) | 3881 | 0.00 | 6.4 | 16.7 | 934.6 |
| POST /visits (davet oluşturma) | 1036 | 0.00 | 10.7 | 28.5 | 2692.7 |
| GET /reservations/me | 3462 | 0.00 | 3.0 | 28.2 | 823.8 |
| GET /notifications | 3881 | 0.00 | 3.8 | 8.7 | 835.5 |
| POST /reception/scan (QR okutma) | 435 | 0.00 | 11.7 | 27.9 | 2818.4 |

### 4.5 Uç noktalar: vu40-1

| Uç nokta | İstek | Hata % | p50 ms | p95 ms | Maks ms |
|---|---:|---:|---:|---:|---:|
| Giriş (POST /auth/login) | 40 | 0.00 | 9984.2 | 10677.2 | 10694.9 |
| GET /users/me | 5107 | 0.00 | 4.2 | 17.3 | 809.0 |
| GET /notifications/unread-count | 5107 | 0.00 | 2.4 | 5.6 | 289.6 |
| Genel bakış: GET /reports/summary (ADMIN) | 559 | 0.00 | 40.5 | 56.2 | 152.2 |
| Genel bakış: GET /reports/occupancy (ADMIN) | 559 | 0.00 | 13.5 | 29.5 | 276.8 |
| GET /visits (ziyaret listesi) | 5107 | 0.00 | 6.6 | 16.6 | 240.2 |
| POST /visits (davet oluşturma) | 1343 | 0.00 | 11.1 | 29.9 | 391.1 |
| GET /reservations/me | 4548 | 0.00 | 3.2 | 29.0 | 238.9 |
| GET /notifications | 5107 | 0.00 | 3.8 | 9.4 | 238.5 |
| POST /reception/scan (QR okutma) | 569 | 0.00 | 12.3 | 31.3 | 1127.6 |

### 4.6 Uç noktalar: vu40-2

| Uç nokta | İstek | Hata % | p50 ms | p95 ms | Maks ms |
|---|---:|---:|---:|---:|---:|
| Giriş (POST /auth/login) | 40 | 0.00 | 10962.3 | 10976.7 | 10977.1 |
| GET /users/me | 5096 | 0.00 | 4.1 | 20.2 | 67.7 |
| GET /notifications/unread-count | 5096 | 0.00 | 2.4 | 6.0 | 117.5 |
| Genel bakış: GET /reports/summary (ADMIN) | 544 | 0.00 | 65.8 | 87.3 | 221.5 |
| Genel bakış: GET /reports/occupancy (ADMIN) | 544 | 0.00 | 25.1 | 44.8 | 226.8 |
| GET /visits (ziyaret listesi) | 5096 | 0.00 | 6.5 | 21.7 | 222.6 |
| POST /visits (davet oluşturma) | 1377 | 0.00 | 10.8 | 33.5 | 305.4 |
| GET /reservations/me | 4552 | 0.00 | 3.2 | 29.9 | 220.5 |
| GET /notifications | 5096 | 0.00 | 3.8 | 11.1 | 125.2 |
| POST /reception/scan (QR okutma) | 569 | 0.00 | 11.8 | 33.5 | 361.3 |

### 4.7 Gözlemler

- Dört koşunun hepsinde hata oranı %0. Aynı kullanıcı sayısındaki iki koşunun istek sayıları birbirine çok yakın (30'da 21 272 / 21 325, 40'ta 28 046 / 28 010).
- 30'dan 40 kullanıcıya geçişte istek hızı %32 arttı (70 → 92 istek/sn). Giriş dışı uçların p50 değerleri neredeyse değişmedi; p95 değerleri biraz yükseldi.
- Node ortalama CPU'su 40–61 (bir çekirdeğin %40–61'i). En yüksek değerler (100–118) dört koşuda da örneklemenin ilk 12 saniyesinde, yani koşu başındaki giriş anında ölçüldü (`results/raw/*.csv`). PostgreSQL ortalama CPU'su 5–8 kaldı. Veritabanı bağlantısı en çok 9'du; Prisma havuzunun tamamı kullanıldı.
- vu30-2'de birçok uçta en yüksek süre 800 ms ile 2,8 sn arasında. Bu koşuda giriş ortancası daha düşük (5,0 sn): olası açıklama, girişini erken bitiren kullanıcılar trafiğe başlarken diğerlerinin girişinin sürmesidir. k6 istek başına zaman kaydı tutulmadığı için bu doğrudan gösterilemedi; §4.8'deki ölçüm (giriş sürerken başka isteğin beklemesi) bu açıklamayla tutarlı.

### 4.8 Giriş ölçümü (koşulardan sonra, aynı arka uç)

| Ölçüm | Sonuç |
|---|---|
| Tek giriş (3 deneme) | 0,302 / 0,280 / 0,280 sn |
| 4 eşzamanlı giriş | hepsi 1,115–1,117 sn |
| 10 eşzamanlı giriş | hepsi 2,924–2,935 sn |
| `GET /api/health`, tek başına (2 deneme) | 0,001 sn |
| `GET /api/health`, 10 giriş sürerken (2 deneme) | 2,334 / 2,130 sn |

## 5. Bulgular

### 5.1 Y1: Eşzamanlı girişler bütün istekleri bekletiyordu

- **Neden:** `backend` parola doğrulamasında `bcryptjs` kullanıyor (`authService.js`, `bcrypt.compare`). Bu kütüphane saf JavaScript'tir ve Node'un tek olay döngüsünde çalışır. Maliyet 12'de bir doğrulama ~0,28 sn işlemci zamanı alır. Eşzamanlı doğrulamalar parça parça sırayla işlenir, aralarına giren diğer istekler de bekler.
- **Etki:** N kişi aynı anda giriş yaparsa her biri yaklaşık N × 0,28 sn bekler. O sürede sistemin geri kalanı da yavaşlar. Sabah giriş saatinde birkaç kişinin aynı anda giriş yapması bu duruma yol açabilir. Hata oluşmadı; yalnızca bekleme oluştu.
- **Seçenekler:** yerel `bcrypt` paketi (yerel derleme gerektirir; başka bilgisayarda kurulum provası öncesinde riskli), Node'un yerleşik `crypto.scrypt` işlevine geçiş (mevcut özetler için kademeli geçiş gerekir) ve `bcryptjs`'yi koruyup işi `worker_threads` havuzuna almak. Sonuncusu seçildi: yeni bağımlılık yok, mevcut özetler aynen geçerli, maliyet 12 değişmedi. Takip: [#163](https://github.com/Smart-Office-AOS/smart-office-aos/issues/163).

### 5.2 Düzeltme ve yeniden ölçüm

**Değişiklik:** `backend/src/services/passwordHasher.js` sabit boyutlu bir iş parçacığı havuzu açar (varsayılan: çekirdek sayısı − 1, en çok 4; bu makinede 3; `PASSWORD_HASH_WORKERS` ile değişir). Giriş, kullanıcı oluşturma ve parola sıfırlama parola işlemlerini bu havuzdan yapar. Kayıtlı olmayan e-postalar için kullanılan sahte özet de aynı yoldan karşılaştırılır; yanıt süresi hesabın varlığını ele vermez. İş parçacığı hata verir ya da kapanırsa bekleyen iş reddedilir (istek 500 alır); hiçbir durumda "eşleşti" sonucu üretilmez. Testler: `tests/passwordHasher.test.js` (7 test; hata kapalı kuralı bozulunca 2 test kırmızıya döndü).

**Giriş ölçümü** (§4.8 ile aynı komutlar, aynı makine):

| Ölçüm | Önce | Sonra |
|---|---|---|
| Tek giriş (3 deneme) | 0,302 / 0,280 / 0,280 sn | 0,467 / 0,373 / 0,379 sn |
| 4 eşzamanlı giriş | hepsi 1,115–1,117 sn | 0,379–0,741 sn (ortanca 0,427) |
| 10 eşzamanlı giriş | hepsi 2,924–2,935 sn | 0,401–1,454 sn (ortanca 0,752) |
| `GET /api/health`, 10 giriş sürerken (2 deneme) | 2,334 / 2,130 sn | 0,005 / 0,001 sn |

Tek giriş 0,1 sn kadar uzadı. İş parçacığına mesaj gönderme payı küçüktür; farkın nedeni ayrıca ölçülmedi.

**Aynı veride eski ve yeni kod (A/B):** Veritabanı her koşuda büyüdüğü için önceki koşularla doğrudan karşılaştırma adil değildir. Bu yüzden aynı veritabanında 30 kullanıcıyla dört kısa (90 sn) koşu yapıldı. Sıra eski, yeni, yeni, eski idi; böylece veri büyümesinin etkisi iki tarafa eşit dağıldı.

| Koşu | Kod | İstek | İstek/sn | Hata % | Giriş p50 / maks. ms | Giriş dışı uçların en yüksek süreleri (en küçüğü–en büyüğü) | Node CPU ort. / maks. |
|---|---|---:|---:|---:|---|---|---|
| ab-eski-1 | önce | 5 809 | 63,0 | 0,00 | 6 821 / 10 892 | 1 107–3 853 ms | 59 / 113 |
| ab-yeni-1 | sonra | 6 490 | 70,2 | 0,00 | 2 178 / 4 027 | 93–210 ms | 73 / 325 |
| ab-yeni-2 | sonra | 6 390 | 68,9 | 0,00 | 2 281 / 4 373 | 66–240 ms | 70 / 340 |
| ab-eski-2 | önce | 5 735 | 61,8 | 0,00 | 7 160 / 11 372 | 1 070–4 098 ms | 69 / 130 |

- Eski kodda giriş dışındaki her uçta en yüksek süre 1,1 sn'nin üzerinde (en çok 4,1 sn): giriş anında bütün istekler bekliyor. Yeni kodda giriş dışı uçların en yüksek süresi 66–240 ms.
- Yeni kod aynı sürede %10–13 daha fazla istek işledi. Girişler daha erken bittiği için kullanıcılar trafiğe daha erken başladı.
- Node CPU'su artık 100'ü aşıyor (en çok 340): parola işi birden çok çekirdeğe yayılıyor.
- Rapor özeti p50 değeri koşu sırasıyla arttı (106 → 131 → 140 → 171 ms); bu artış koddan değil veri büyümesinden geliyor (§6).

**5 dakikalık koşular (yeni kod):** Ölçüm bu değişikliği içeren kodla yapıldı. Veritabanı önceki koşulardan büyük olduğu için (vu30-3 başında yaklaşık 16 500, sonunda 18 790 ziyaret) rapor uçları önceki tablolarla karşılaştırılmamalıdır. Giriş satırı karşılaştırılabilir.

| Koşu | İstek | İstek/sn | Hata % | p50 ms | p95 ms | Giriş p50 / maks. ms | Rapor özeti p50 ms | Node CPU ort. / maks. |
|---|---:|---:|---:|---:|---:|---|---:|---|
| vu30-1 (önce) | 21 272 | 70,3 | 0,00 | 4,2 | 22,1 | 8 147 / 8 149 | 25,6 | 40 / 100 |
| vu30-3 (sonra) | 21 271 | 70,3 | 0,00 | 6,0 | 42,7 | 2 344 / 4 446 | 116,2 | 68 / 331 |
| vu40-2 (önce) | 28 010 | 92,4 | 0,00 | 4,4 | 29,6 | 10 962 / 10 977 | 65,8 | 61 / 118 |
| vu40-3 (sonra) | 28 764 | 95,0 | 0,00 | 5,0 | 38,5 | 2 826 / 5 744 | 100,4 | 76 / 336 |

Genel p95 ve Node ortalama CPU'su vu30-3 ve vu40-3'te daha yüksek. Bunlar A/B koşularında da veri büyümesiyle birlikte arttı; hangi kısmının veriden, hangi kısmının koddan geldiği bu koşularla ayrılamaz. A/B koşularında aynı veride yeni kod daha hızlıydı.

## 6. PERF-02: sayfalama ve indeksler

**Sayfalama:** Liste uç noktaları `page` ve `limit` alır; geçersiz değerler 400 döner (`securityEdges.int.test.js`, altı liste rotası). Senaryodaki listeler (`/visits`, `/notifications`) sayfalı çağrıldı.

**Sayfalamasız sabit sınırlar (gözlem):** Bazı listeler sayfalama yerine sabit bir üst sınırla döner: `leaveService` (200 ve 500), `reservationService` (200 ve 500), `attendanceService` (100 ve 200), `parcelService` (200), `dataRequestService` (100). Bu sınırlar yanıt boyutunu kısıtlar, ama sınırı aşan kayıtlar listede görünmez. Hafta 8 dondurması nedeniyle değiştirilmedi; Hafta 9 girdisi olarak not edildi.

**İndeksler:** Senaryodaki sorguların süzdüğü alanlarda bileşik indeksler var:

| Tablo | İndeks | Kullanan uç |
|---|---|---|
| `visits` | `(hostId, scheduledStart)`, `(status, scheduledStart)` | ziyaret listesi, süre dolumu |
| `notifications` | `(userId, readAt, createdAt)` | bildirim listesi ve okunmamış sayısı |
| `reservations` | `(userId, startAt)`, `(resourceId, startAt)` | rezervasyonlarım, çakışma kontrolü |
| `attendance_records` | `(userId, workDate)`, `(workDate)` | devam, doluluk |
| `qr_tokens` | `(visitId, type)`, `(status, validUntil)`; özet alanı tekil | QR okutma |
| `audit_logs` | `(actorId, createdAt)`, `(entityType, entityId)`, `(createdAt)` | audit log |

**Rapor özetindeki yavaşlama:** `GET /reports/summary` p50 süresi çalıştırma sırasıyla arttı: vu30-1 25,6, vu40-1 40,5, vu30-2 49,3, vu40-2 65,8 ms. Özet birkaç sorgudan oluşur; yalnızca ziyaret bölümünün sorgusu, son koşudan sonra `EXPLAIN (ANALYZE, BUFFERS)` ile incelendi. Tarih aralığı elle yazıldı (`now()` − 7 gün … + 1 gün); uygulama İstanbul gününe göre son 7 günü kullanır, aralık bundan birkaç saat farklıdır:

```
Seq Scan on visits  (actual time=0.022..6.195 rows=10097 loops=1)
  Filter: (("scheduledStart" >= (now() - '7 days'::interval)) AND ("scheduledStart" < (now() + '1 day'::interval)))
  Rows Removed by Filter: 3267
Execution Time: 6.646 ms
```

Son 7 günde 13 364 ziyaretin 10 097'si (%76) var, çünkü koşuların eklediği ziyaretler bu haftaya düşüyor. Satırların çoğunu döndüren bir sorguda sıralı tarama doğru plandır; `scheduledStart` üzerine indeks eklemek yardım etmez. Bu sorgu 7 ms'de bitiyor. Uç noktanın kalan süresinin diğer bölümlerden (devam, kargo, rezervasyon) ve 10 000 satırın uygulamaya taşınıp JavaScript'te sayılmasından geldiği tahmin ediliyor; bölüm bölüm süre ölçülmedi. Gerçek kullanımda bir haftadaki ziyaret sayısı bundan çok daha az olacağı için indeks ya da kod değişikliği yapılmadı. Ziyaret sayısı büyürse sayımın veritabanında (`groupBy`) yapılması Hafta 9 girdisi olarak not edildi.

> **Hafta 9 notu:** Bu paragraf eski uygulamayı anlatır. Hafta 9'da ziyaret bölümü tek tek satır taşımak yerine veritabanında sayıyor ([Hafta 9 iyileştirmeleri §3](hafta9-iyilestirmeler.md#3-rapor-özetinde-ziyaret-sayımı-düzeltildi)). Yeniden koşunun sonuçları §8'dedir.

## 7. Tekrar etme

Depo kökünden, PostgreSQL çalışırken:

```bash
createdb -h localhost -U aos -O aos smart_office_load
```

```bash
cd backend && DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load npx prisma migrate deploy && DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load npm run db:seed && cd ..
```

```bash
DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load node loadtest/prepare.js --qr 1500
```

Arka ucu ayrı bir terminalde başlatın (port 3200). Davet e-postaları için Mailpit açık olmalıdır (`docker compose up -d mailpit`):

```bash
bash loadtest/start-backend.sh
```

k6'yı kurun ([kurulum belgesi](https://grafana.com/docs/k6/latest/set-up/install-k6/)) ya da GitHub sürüm sayfasından tek dosya olarak indirin:

```bash
curl -sL https://github.com/grafana/k6/releases/download/v1.4.2/k6-v1.4.2-linux-amd64.tar.gz | tar xz
```

Koşular (her biri 5 dakika, bu sırayla; `run.sh` her koşudan önce yeni QR kodları üretir):

```bash
K6=./k6-v1.4.2-linux-amd64/k6 bash loadtest/run.sh 30 vu30-1 5m
```

```bash
K6=./k6-v1.4.2-linux-amd64/k6 bash loadtest/run.sh 40 vu40-1 5m
```

```bash
K6=./k6-v1.4.2-linux-amd64/k6 bash loadtest/run.sh 30 vu30-2 5m
```

```bash
K6=./k6-v1.4.2-linux-amd64/k6 bash loadtest/run.sh 40 vu40-2 5m
```

Tablolar:

```bash
node loadtest/summarize.js vu30-1 vu30-2 vu40-1 vu40-2
```

Özet dosyaları `loadtest/results/*.json` depoda tutulur. Ham kaynak örnekleri (`results/raw/`) ve hazırlık çıktıları (`data/`) depoya girmez.

`run.sh` arka uç sürecini `pgrep -f 'node src/index.js'` ile bulur. Aynı makinede başka bir arka uç çalışıyorsa önce onu kapatın.

## 8. Hafta 9 yeniden koşu (yerel)

**Tarih:** 13 Aralık 2026, 16:08–16:30 UTC · **Kod:** `c567f65` (rol sorgusu, sınırlı liste uyarısı ve rapor özetindeki ziyaret sayımının veritabanına alınması dahil)

Hafta 9'daki kod değişikliklerinden sonra aynı senaryo aynı makinede, §2'deki ortamla yeniden koşturuldu. §2'deki sınır aynen geçerlidir: k6, arka uç ve PostgreSQL aynı kapsayıcıda, loopback üzerinden çalıştı. Bu sonuçlar bulut kurulumunun yanıt sürelerini göstermez.

**Veri:** Yeni ve boş bir veritabanı (`smart_office_load_h9`) §7'deki adımlarla hazırlandı. İlk koşu başında 3 860 ziyaret vardı; son koşu bittiğinde ziyaret 13 303, QR kodu 24 886, audit log 7 012, bildirim 2 669. Bu, Hafta 8'deki dört koşunun veri büyümesine yakındır (başta yaklaşık 4 100, sonda 13 364 ziyaret). Koşu sırası da aynıdır: h9-vu30-1, h9-vu40-1, h9-vu30-2, h9-vu40-2, aralarında 20 sn.

**Ölçülmeyen değer:** Kaynak örnekleyicisi bağlantı sayısını varsayılan veritabanı adıyla (`smart_office_load`) saydığı için "DB bağlantısı" sütunu bu koşularda 0 çıktı; bu değer ölçülmedi. `loadtest/run.sh` artık veritabanı adını bağlantı adresinden alıp örnekleyiciye veriyor.

### 8.1 Koşu özeti

| Koşu | Sanal kullanıcı (karma + resepsiyon) | Süre | İstek | İstek/sn | Hata % | p50 ms | p95 ms | Maks ms |
|---|---|---|---:|---:|---:|---:|---:|---:|
| h9-vu30-1 | 30 (27 + 3) | 5m | 21576 | 71.3 | 0.00 | 5.0 | 21.6 | 3602.7 |
| h9-vu30-2 | 30 (27 + 3) | 5m | 21733 | 71.8 | 0.00 | 4.8 | 22.6 | 3361.2 |
| h9-vu40-1 | 40 (36 + 4) | 5m | 28819 | 95.2 | 0.00 | 5.1 | 24.9 | 4485.0 |
| h9-vu40-2 | 40 (36 + 4) | 5m | 28848 | 95.4 | 0.00 | 5.2 | 30.2 | 4910.2 |

### 8.2 Sunucu kaynakları (2 sn aralıklı örnek; CPU % = çekirdek yüzdesi, 4 çekirdek = 400)

| Koşu | Node CPU ort. | Node CPU maks. | Node RSS maks. MB | PostgreSQL CPU ort. | PostgreSQL CPU maks. | PostgreSQL RSS maks. MB | Örnek |
|---|---:|---:|---:|---:|---:|---:|---:|
| h9-vu30-1 | 42.4 | 316.7 | 192 | 7.6 | 12.5 | 474 | 155 |
| h9-vu30-2 | 43.2 | 309.7 | 208 | 9.2 | 13.5 | 655 | 155 |
| h9-vu40-1 | 57.3 | 324.0 | 205 | 10.9 | 15.5 | 622 | 155 |
| h9-vu40-2 | 60.8 | 323.0 | 214 | 13.0 | 19.0 | 777 | 155 |

Node CPU'sunun 120'yi aştığı örneklerin hepsi koşuların ilk 6 saniyesinde, girişler sırasında alındı (`results/raw/h9-*.csv`); parola işi iş parçacığı havuzunda birden çok çekirdeğe yayılıyor (§5.2).

### 8.3 Uç noktalar (p50 / p95 / maks. ms)

| Uç nokta | h9-vu30-1 | h9-vu40-1 | h9-vu30-2 | h9-vu40-2 |
|---|---|---|---|---|
| Giriş (POST /auth/login) | 2022.1 / 3541.5 / 3602.7 | 2415.0 / 4251.7 / 4485.0 | 1897.5 / 3307.4 / 3361.2 | 2574.7 / 4575.8 / 4910.2 |
| GET /users/me | 4.9 / 15.9 / 62.2 | 4.7 / 20.2 / 70.9 | 4.6 / 16.2 / 50.1 | 4.7 / 23.4 / 67.6 |
| GET /notifications/unread-count | 2.6 / 5.4 / 58.5 | 2.7 / 6.4 / 50.5 | 2.6 / 4.8 / 52.1 | 2.7 / 6.3 / 47.7 |
| GET /reports/summary (ADMIN) | 8.6 / 15.2 / 45.7 | 10.1 / 16.7 / 50.3 | 11.0 / 18.9 / 39.7 | 13.1 / 25.7 / 55.2 |
| GET /reports/occupancy (ADMIN) | 7.7 / 12.9 / 36.4 | 13.6 / 27.4 / 54.8 | 18.5 / 35.5 / 64.9 | 26.9 / 50.3 / 80.1 |
| GET /visits (ziyaret listesi) | 7.6 / 13.8 / 50.4 | 8.1 / 17.3 / 52.7 | 7.9 / 17.8 / 56.2 | 8.0 / 22.5 / 78.4 |
| POST /visits (davet oluşturma) | 13.9 / 30.0 / 95.3 | 14.3 / 35.3 / 102.9 | 13.6 / 29.2 / 171.8 | 14.3 / 35.9 / 101.6 |
| GET /reservations/me | 3.5 / 32.5 / 91.0 | 3.5 / 33.7 / 157.0 | 3.3 / 32.5 / 61.6 | 3.6 / 34.4 / 82.7 |
| GET /notifications | 4.4 / 9.1 / 44.2 | 4.5 / 10.7 / 159.1 | 4.4 / 8.3 / 52.2 | 4.8 / 11.3 / 63.4 |
| POST /reception/scan (QR okutma) | 14.8 / 32.9 / 106.4 | 15.2 / 40.8 / 75.0 | 14.5 / 32.1 / 53.5 | 14.7 / 43.1 / 88.2 |

İstek sayıları `loadtest/results/h9-*.json` dosyalarındadır (`node loadtest/summarize.js h9-vu30-1 h9-vu30-2 h9-vu40-1 h9-vu40-2`).

### 8.4 Gözlemler

- Dört koşuda da hata oranı %0.
- Giriş dışı uçlarda en yüksek süre 36–172 ms arasında. Giriş p50 değeri 30 kullanıcıda 1,9–2,0 sn, 40 kullanıcıda 2,4–2,6 sn; Node CPU en çok 310–324. Bu değerler Y1 düzeltmesinden sonraki vu30-3 ve vu40-3 koşularıyla aynı düzeydedir (giriş p50 2 344 ve 2 826 ms, Node CPU en çok 331 ve 336; §5.2). Hafta 8'in ilk dört koşusuyla aradaki büyük fark (giriş p50 5,0–8,1 sn ve 10,0–11,0 sn) Hafta 9'dan değil, Y1 düzeltmesinden gelir.
- `GET /reports/summary` p50 değeri koşu sırasıyla 8,6 → 10,1 → 11,0 → 13,1 ms; Hafta 8'de benzer veri büyümesinde 25,6 → 40,5 → 49,3 → 65,8 ms idi. İki ölçüm arasında birden çok kod değişikliği var (§5.2 ve Hafta 9); ziyaret bölümünün tek başına etkisi [Hafta 9 iyileştirmeleri §3](hafta9-iyilestirmeler.md#3-rapor-özetinde-ziyaret-sayımı-düzeltildi)'teki aynı veride önce/sonra ölçümündedir.
- `GET /reports/occupancy` p50 değeri koşu sırasıyla 7,7 → 26,9 ms arttı. Hafta 8'de de benzer artış vardı (7,9 → 25,1 ms). Bu ucun kendi sorgusu Hafta 9'da değişmedi (Hafta 9'da her istekte rollerin okunması bütün uçlar için ortaktır); artışın nedeni ayrıca incelenmedi.

**Tekrar:** §7'deki adımlar, veritabanı adı için `LOAD_DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_load_h9` ve etiketler için `h9-` önekiyle. Hafta 8 etiketleri (`vu30-1` vb.) kullanılırsa depodaki Hafta 8 sonuç dosyalarının üzerine yazılır.
