# Hafta 3 uçtan uca demo ve kabul (#68)

**Tarih:** 8 Aralık 2026, 10:12–10:23 (İstanbul)  
**Ortam:** Yerel geliştirme (`docs/kurulum.md`): Docker'da PostgreSQL 16 ve Mailpit, `npm run dev` ile API ve arayüz, seed kullanıcıları  
**Kod:** `main` + #82 (API sözleşmesi ve K2 QR pencereleri) + #83 (QR girişi/çıkışı audit'e yazma). #80 ve #81 o sırada `main`'deydi.  
**Veri:** Sentetik (`example.com` adresleri, seed kullanıcıları)

## Sonuç

8 adımın 7'si tarayıcıda beklendiği gibi çalıştı. 8. adım (audit log) API'de doğru, ama **admin ekranı henüz yok** (#84). Demo sırasında 1 hata bulundu (#85), birlikte 3 iyileştirme ve 1 soru açıldı (#86–#88).

| # | Adım | Sonuç |
|---|---|---|
| 1 | Çalışan davet oluşturur | ✅ |
| 2 | Test posta kutusuna e-posta düşer, iki QR görünür | ✅ |
| 3 | Resepsiyon giriş QR'ını tarar → **İçeride** | ✅ (başlangıçtan 10 dk önce, K2 sayesinde) |
| 4 | Aynı QR ikinci kez → **daha önce kullanılmış** | ✅ |
| 5 | Çıkış QR'ı → **Ayrıldı** | ✅ başlangıç saatinden sonra. Başlangıçtan önce reddedildi → #85 |
| 6 | İptal edilmiş davetin QR'ı → **iptal edilmiş** | ✅ |
| 7 | QR'sız ziyaretçi için gerekçeli **manuel giriş** | ✅ |
| 8 | Admin audit log'da bu işlemleri görür | ⚠️ Kayıtlar API'de doğru; ekran yok → #84 |

## Adımlar

### 1. Çalışan davet oluşturur
`calisan@smartoffice.test` ile giriş → **Davetlerim** → **Yeni davet**. Ziyaretçi: Mehmet Demo (Demo A.Ş.), 10:22–11:22. Davet listede **Planlandı** olarak göründü.

![Davet oluşturuldu](1-davet-olusturuldu.jpg)

### 2. E-posta ve iki QR
Mailpit'te (http://localhost:8025) "Ziyaret davetiniz: 8 Aralık 2026 Salı 10:22" konulu e-posta: zaman, ev sahibi, amaç ve **Giriş QR** / **Çıkış QR** görselleri.

![Davet e-postası](2-davet-epostasi.jpg)

### 3. Giriş QR'ı → İçeride
`resepsiyon@smartoffice.test` → **QR tarama** → Giriş. Kod okuyucu gibi alana yazıldı. Saat 10:12'ydi, yani başlangıçtan 10 dk önce. K2'ye göre giriş QR'ı başlangıçtan 30 dk önce açıldığı için kabul edildi. #82'deki düzeltmeden önce bu tarama `QR_NOT_YET_VALID` alıyordu.

![QR ile giriş](3-qr-giris.jpg)

### 4. Aynı QR ikinci kez
"QR kodu daha önce kullanılmış" uyarısı, ne yapılacağı ve **Manuel işlem** butonu.

![Kullanılmış QR](4-qr-tekrar-kullanilmis.jpg)

### 5. Çıkış QR'ı → Ayrıldı
İlk deneme 10:13'te, yani başlangıçtan önce yapıldı ve **reddedildi** ("QR kodu henüz geçerli değil"). K2'de çıkış QR'ı başlangıç saatinde açılıyor; erken gelip başlangıçtan önce ayrılan ziyaretçi QR ile çıkamıyor. Ekrandaki "başlangıç saatini bekleyin" önerisi de bu durumda yanlış. → **#85**

![Başlangıçtan önce çıkış](5a-erken-cikis-henuz-gecerli-degil.jpg)

10:22'de tekrar denendi: **Çıkış kaydedildi**.

![QR ile çıkış](5-qr-cikis.jpg)

### 6. İptal edilmiş davetin QR'ı
İkinci bir davet (Ayşe İptal) oluşturuldu ve ev sahibi tarafından iptal edildi. Giriş QR'ı okutulunca: "QR kodu iptal edilmiş".

![İptal edilmiş QR](6-iptal-edilmis-qr.jpg)

### 7. Gerekçeli manuel giriş
Üçüncü davet (Can Manuel): ziyaretçinin QR'ı yok. **Manuel işlem** → ziyaret seçildi, gerekçe yazıldı, "Kimlik kontrolü yapıldı" işaretlendi → **İçeride**.

![Manuel giriş](7-manuel-giris.jpg)

Bugünkü ziyaretler listesinin son hali: Mehmet Demo **Ayrıldı**, Ayşe İptal **İptal**, Can Manuel **İçeride**.

![Bugünkü ziyaretler](7b-bugunku-ziyaretler.jpg)

### 8. Audit log
`admin@smartoffice.test` → **Audit log** sayfası "Bu ekran hazırlanıyor" gösteriyor. → **#84**

![Audit log ekranı yok](8-audit-log-ekrani-yok.jpg)

Aynı kayıtlar `GET /api/audit-logs` ile (UTC saat):

| Saat | Eylem | İşlemi yapan | Ayrıntı |
|---|---|---|---|
| 07:12 | `VISIT_CREATED` | Test Calisan | Mehmet Demo daveti |
| 07:13 | `CHECK_IN` | Test Resepsiyon | QR ile giriş → `CHECKED_IN` |
| 07:13 | `VISIT_CREATED` | Test Calisan | Ayşe İptal daveti |
| 07:13 | `VISIT_CANCELLED` | Test Calisan | `PLANNED` → iptal |
| 07:13 | `VISIT_CREATED` | Test Calisan | Can Manuel daveti |
| 07:14 | `MANUAL_OVERRIDE` | Test Resepsiyon | "Ziyaretçinin telefonu kapalı, kimliği kontrol edildi." |
| 07:22 | `CHECK_OUT` | Test Resepsiyon | QR ile çıkış → `CHECKED_OUT` |

QR ile giriş ve çıkış kayıtları #83'e bağlı. Bu PR birleşmeden `main`'de QR girişi ve çıkışı audit'te görünmez.

## Açık hata listesi

| Issue | Konu | Öncelik |
|---|---|---|
| #84 | Admin audit log ekranı yok (demo adım 8) | P1 |
| #85 | Erken giren ziyaretçi başlangıçtan önce QR ile çıkamıyor; ekran metni K2'ye uymuyor | P1 |
| #86 | CSRF/CORS izinli adresleri koda gömülü; `127.0.0.1` ve üretim adresi çalışmıyor | P2 |
| #87 | `mailService` testleri yük altında zaman aşımına uğruyor | P2 |
| #88 | Doğrudan giriş seçilmeyen davetsiz kayıt 30 dk sonra `EXPIRED` oluyor (karar gerekiyor) | P2 |

## Kabul ölçütleri

- [ ] **Senaryo başka bir bilgisayarda temiz kurulumla tekrarlanabiliyor:** henüz yapılmadı. Bu demo, geliştirme veritabanı dolu olan tek bir bilgisayarda yapıldı. Bir ekip üyesinin `docs/kurulum.md`'yi sıfırdan izleyip aynı adımları denemesi gerekiyor.
- [x] **Ekran görüntüleri `docs/` altına eklendi:** bu klasör.
- [x] **Açık hata listesi issue olarak açıldı:** #84–#88.

## Tekrarlama notları

- QR değerleri e-postadaki görsellerde. Demoda görsel okuyucu yerine, davet oluşturma yanıtında bir kez dönen `qrCodes` değerleri tarama alanına yazıldı. Gerçek kullanımda USB/kamera okuyucu bu değeri alana kendisi yazar.
- Uygulamayı `http://localhost:5173` adresinden açın; `127.0.0.1` ile oturum yenileme çalışmaz (#86).
- 3. adımın erken giriş kısmını göstermek için davetin başlangıcını 10–30 dk sonraya koyun. Çıkışı göstermek için başlangıç saatinin geçmesini bekleyin (#85 çözülene kadar).
