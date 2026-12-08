# Hafta 4 uçtan uca demo ve kabul (#109)

**Tarih:** 8 Aralık 2026, 14:38–14:44 (İstanbul)  
**Ortam:** Yerel geliştirme (`docs/kurulum.md`): Docker'da PostgreSQL 16, `npm run dev` ile API ve arayüz, seed kullanıcıları ve seed kiosku. Tarayıcı 1280×800 (yatay tablet).  
**Kod:** Hafta 4 dal zinciri (`feature/h4-sema` → `feature/h4-kiosk-anahtar` → `feature/h4-bildirim` → `feature/h4-kiosk-api` → `feature/h4-devam` → `feature/h4-izin` → `feature/h4-frontend`)  
**Veri:** Sentetik (`example.com` adresi, "Demo" adlı ziyaretçiler, seed kullanıcıları)

## Sonuç

6 adımın hepsi tarayıcıda beklendiği gibi çalıştı. Demo sırasında 3 küçük arayüz kusuru bulundu ve aynı dalda düzeltildi (aşağıda). Açık hata kalmadı; K8–K11 kararları hâlâ ekip onayı bekliyor.

| # | Adım | Sonuç |
|---|---|---|
| 1 | Kiosk'ta davetsiz ziyaretçi KVKK ve İSG onayıyla kayıt olur, ev sahibine bildirim düşer | ✅ |
| 2 | Davetli ziyaretçi kiosk'ta QR'ını sorgular; aynı QR resepsiyonda girişte kullanılır | ✅ |
| 3 | Çalışan devam QR'ını konumla tarar → giriş; konumsuz tarama → resepsiyon incelemesi | ✅ (konum taklit edildi, aşağıya bakın) |
| 4 | Çalışan düzeltme ve izin talebi açar; yönetici izni onaylar, düzeltmeyi reddeder; çalışana bildirim gider | ✅ |
| 5 | Yönetici kendi izin talebini onaylayamaz; admin onaylar | ✅ |
| 6 | Admin audit log'da bu işlemleri görür | ✅ |

## Hazırlık

- `backend/.env` içine `.env.example`'daki örnek ofis koordinatı eklendi (`OFFICE_LAT=41.0370`, `OFFICE_LNG=28.9850`, `OFFICE_RADIUS_M=150`) ve backend yeniden başlatıldı.
- Kiosk ekranına seed kiosk anahtarı girildi (`docs/kurulum.md` 2.6).
- 2. adım için davet API'den oluşturuldu (`calisan` hesabıyla `POST /api/visits`, başlangıç 10 dk sonra). Davet ekranı Hafta 3 demosunda gösterildi.
- 5. adım için yöneticinin kendi izin talebi API'den açıldı (`yonetici` hesabıyla `POST /api/leave-requests`).
- Devam QR'ı kiosk ekranındaki kodla aynı uç noktadan (`GET /api/attendance/display-qr`) alındı ve Devamım'daki "kodu yapıştırın" alanına yazıldı; tarayıcı panelinde kamera yok.

## Adımlar

### 1. Kiosk: davetsiz kayıt
`/kiosk` → **Davetim yok**. Ad, firma ve amaç girildi; ev sahibi aramasında "Test Cal" yazınca yalnızca ad ve departman göründü (e-posta/telefon yok).

![Kiosk karşılama](1a-kiosk-karsilama.jpg)

KVKK ve İSG metinleri sürümleriyle (2026-12) ayrı ayrı onaylandı; ikisi de işaretlenmeden **Devam** kapalı.

![KVKK ve İSG onayları](1b-kiosk-kvkk-isg-onaylari.jpg)

Kayıt tamamlandı; ekranda ev sahibinin kısaltılmış adı var ("Test C.").

![Kayıt alındı](1c-kiosk-kayit-alindi.jpg)

`calisan` hesabında zilde rozet ve **Bildirimler**'de "Davetsiz ziyaretçiniz var" (2. adımdaki "Ziyaretçiniz geldi" de burada).

![Ev sahibi bildirimleri](1d-ev-sahibi-bildirimleri.jpg)

### 2. Kiosk: davet sorgusu, sonra resepsiyonda giriş
Kiosk'ta **Davetim var** → davetin giriş QR'ı. Kısaltılmış adlar ve saat aralığı gösterildi, ziyaretçi resepsiyona yönlendirildi. QR tüketilmedi.

![Kiosk davet sorgusu](2a-kiosk-davet-sorgusu.jpg)

Aynı QR resepsiyonun **QR tarama** ekranında kabul edildi → **Giriş kaydedildi**.

![Aynı QR resepsiyonda](2b-ayni-qr-resepsiyonda-giris.jpg)

### 3. Çalışan devamı
`calisan` → **Devamım** → **Giriş için QR tara**. Tarayıcı panelinde GPS olmadığı için `navigator.geolocation` sayfada ofis koordinatına (18 m kesinlik) ayarlandı. Giriş inceleme gerekmeden kaydedildi; saat 09:15'ten sonra olduğu için **Geç** rozeti var.

![Konumla giriş](3a-devam-konumla-giris.jpg)

`yonetici` aynı işlemi konum izni reddedilmiş halde yaptı: kayıt açıldı ama "resepsiyon incelemesine gönderildi" uyarısı çıktı.

![Konumsuz tarama](3b-devam-konumsuz-inceleme.jpg)

**Resepsiyon › Devam incelemesi**'nde kayıt göründü ve onaylandı. Admin'in kendi kaydında düğmeler kapalı (kimse kendi kaydını inceleyemez).

![Devam incelemesi](3c-resepsiyon-devam-incelemesi.jpg)

### 4. Düzeltme ve izin talepleri
`calisan` giriş saatini 08:55 olarak düzeltmek istedi (gerekçe ≥ 10 karakter).

![Düzeltme talebi](4a-duzeltme-talebi.jpg)

21–23 Aralık için yıllık izin talebi açtı; talep **Bekliyor**.

![İzin talebi](4b-izin-talebi.jpg)

`yonetici` → **Onay bekleyenler**: izni notla onayladı, düzeltmeyi gerekçeyle reddetti.

![Yönetici izni onaylar](4c-yonetici-izni-onaylar.jpg)
![Yönetici düzeltmeyi reddeder](4d-yonetici-duzeltmeyi-reddeder.jpg)

Çalışana `LEAVE_DECIDED` ("İzin talebiniz onaylandı") ve `CORRECTION_DECIDED` ("Düzeltme talebiniz reddedildi") bildirimleri gitti (API ile doğrulandı).

### 5. Yöneticinin kendi talebi
`yonetici`'nin kendi mazeret izni listede görünüyor ama **Onayla/Reddet** kapalı.

![Kendi talebi](5a-yonetici-kendi-talebini-onaylayamaz.jpg)

`admin` → **Yönetim › Onay bekleyenler**: talebi onayladı.

![Admin onaylar](5b-admin-yonetici-iznini-onaylar.jpg)

### 6. Audit log
`admin` → **Audit log**: `Devam kaydı incelendi`, `İzin talebi karara bağlandı` (×2), `Devam düzeltmesi karara bağlandı` (ret gerekçesiyle), `QR ile giriş` ve aktörü "Sistem" olan `Kiosk kaydı` (cihaz: Gelistirme kiosku).

![Audit log](6-audit-log.jpg)

## Demo sırasında bulunup düzeltilenler

| Bulgu | Düzeltme |
|---|---|
| Admin'in **Onay bekleyenler** ekranında "Departmanınızdaki…" yazıyordu | Admin için "Tüm departmanların…" açıklaması |
| Düzeltme satırı "14:40 – — → İstenen: 08:55 – —" biçimindeydi; ret notu görünmüyordu | "14:40 giriş, çıkış yok → İstenen: 08:55 giriş, çıkış yok" ve "Not: …" satırı ([7](7-duzeltme-gecmisi-admin.jpg)) |
| Kiosk'ta ad ve ev sahibi arama alanına önce dokunmak gerekiyordu | Alanlar adım açılınca odaklanıyor |

Bu demoda kontrol edilmeyenler: gerçek cihazda kamera ile QR okuma (BarcodeDetector) ve gerçek GPS. 60 sn boşta kalınca başa dönme elle denenmedi; `Kiosk.test.jsx`'te saat taklidiyle test ediliyor.
