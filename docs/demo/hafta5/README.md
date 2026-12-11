# Hafta 5 uçtan uca demo ve kabul (#127)

**Tarih:** 11 Aralık 2026, 18:00–18:10 (İstanbul)  
**Ortam:** Yerel geliştirme (`docs/kurulum.md`): PostgreSQL 16, `node src/index.js` ile API, `npm run dev` ile arayüz, seed kullanıcıları ve seed oda/masaları. Tarayıcı 1280×800; 7. adım iPhone 13 görünümünde.  
**Kod:** `claude/relaxed-mayer-nvlott` dalı (#117–#126)  
**Veri:** Sentetik (seed kullanıcıları, "Demo Kargo" gönderisi, `TR…` biçiminde uydurma takip numarası)

## Sonuç

5 kabul adımı ve admin adımları tarayıcıda beklendiği gibi çalıştı. Açık hata kalmadı. K12–K15 kararları hâlâ ekip onayı bekliyor.

| # | Adım | Sonuç |
|---|---|---|
| 1 | Resepsiyon kargo kaydeder; alıcı çalışana bildirim düşer, Kargolarım'da **Bekliyor** görünür | ✅ |
| 2 | Resepsiyon kargoyu teslim eder; çalışanda **Teslim edildi** görünür | ✅ |
| 3 | Admin yeni oda ekler, bir odayı bakıma alır | ✅ |
| 4 | Çalışan oda ayırır; yönetici aynı saat için çakışma mesajı alır, başkasının rezervasyonunun başlığını göremez | ✅ |
| 5 | Kullanım onayı verilmeyen rezervasyon 15 dk sonra otomatik iptal edilir; çalışana bildirim gider | ✅ (iş elle tetiklendi, aşağıya bakın) |
| 6 | Admin audit log'da bu işlemleri görür | ✅ |
| 7 | Takvim telefonda okunur | ✅ |

## Hazırlık

- `smart_office` veritabanında `prisma migrate deploy` ve `npm run db:seed` çalıştırıldı. Seed iki toplantı odası ve iki masa ekler.
- SMTP ayarlanmadı (`SMTP_HOST` boş). Kargo e-postası bu yüzden gönderilmedi. E-posta içeriği ve 3 deneme davranışı `tests/mailService.test.js`'te test ediliyor.
- 5. adım için `calisan` adına Masa A-1'de başlangıcı 20 dk önce olan bir rezervasyon doğrudan veritabanına yazıldı. Ardından `cancelNoShows()` elle çağrıldı (normalde 5 dakikada bir çalışır). İlk çağrı `{ cancelled: 1 }`, ikinci çağrı `{ cancelled: 0 }` döndü; iş aynı kaydı iki kez iptal etmiyor.
- Eşzamanlılık denemesi: Toplantı Odası 1 için 13 Aralık 14:00–15:00 aralığına üç istek aynı anda gönderildi. Sonuç `[409, 201, 409]`: yalnızca biri kaydedildi, diğerleri `RESERVATION_CONFLICT` aldı (veritabanındaki `reservations_no_overlap` kısıtı).
- `.ics` dosyası indirildi ve içeriği kontrol edildi: `DTSTART:20261212T070000Z`, `SUMMARY:Sprint planlama (Toplantı Odası 3)`, `LOCATION:Toplantı Odası 3\, 3. kat`.

## Adımlar

### 1. Kargo kaydı ve bildirim
`resepsiyon` → **Kargo** → **Yeni kargo**. Alıcı adla arandı (yalnızca ad ve departman görünür), firma ve takip numarası girildi.

![Yeni kargo](1a-resepsiyon-yeni-kargo.jpg)

Kargo **Bekleyen** listesinde.

![Bekleyen kargolar](1b-resepsiyon-bekleyen-kargolar.jpg)

`calisan` hesabında "Kargonuz resepsiyonda" bildirimi; bağlantı Kargolarım'a gidiyor.

![Kargo bildirimi](1c-calisan-kargo-bildirimi.jpg)

**Kargolarım**: kargo **Bekliyor**. Resepsiyonun iç notu ve kaydı yapan kişi alıcıya gösterilmiyor.

![Kargolarım, bekliyor](1d-kargolarim-bekliyor.jpg)

### 2. Teslim
Resepsiyon **Teslim et** ile teslim alan kişiyi girdi.

![Teslim](2a-resepsiyon-teslim.jpg)

Kargo **Teslim edildi** filtresinde, teslim zamanıyla.

![Teslim edilenler](2b-resepsiyon-teslim-edilenler.jpg)

Çalışanın listesinde de **Teslim edildi**.

![Kargolarım, teslim edildi](2c-kargolarim-teslim-edildi.jpg)

### 3. Admin: oda ve masalar
`admin` → **Oda ve masalar** → **Yeni oda / masa**: Toplantı Odası 3 (10 kişi, 3. kat, projeksiyon ve video konferans).

![Yeni oda](3a-admin-yeni-oda.jpg)

Toplantı Odası 2 **Bakımda** durumuna alındı. Bakımdaki odaya yeni rezervasyon yapılamıyor; mevcut rezervasyonlar iptal edilmiyor (K15). Durum değişince ekran, etkilenen yaklaşan rezervasyon sayısını gösteriyor.

![Oda listesi](3b-admin-oda-listesi.jpg)

### 4. Rezervasyon ve çakışma
`calisan` → **Rezervasyon** → Toplantı Odası 3'te 12 Aralık 10:00–11:00 için "Sprint planlama".

![Rezervasyon formu](4a-calisan-rezervasyon-formu.jpg)

`yonetici` takvimde bu saati koyu (dolu) görüyor; başlık ve kişi gösterilmiyor. Bakımdaki odada **Rezerve et** düğmesi yok.

![Başkasının rezervasyonu](4b-takvim-baskasinin-rezervasyonu.jpg)

`yonetici` aynı odaya 10:30–11:30 için deneyince "Seçtiğiniz saat aralığında bu oda/masa dolu. Başka bir saat ya da kaynak seçin." mesajı çıktı ve takvim yenilendi.

![Çakışma mesajı](4c-yonetici-cakisma-mesaji.jpg)

`calisan` → **Rezervasyonlarım**: yaklaşan rezervasyon, **.ics** ve **İptal et** düğmeleriyle. **Kullanım onayı** düğmesi başlangıçtan 15 dk önce açılıyor.

![Rezervasyonlarım](4d-rezervasyonlarim.jpg)

### 5. Otomatik iptal
Masa A-1 rezervasyonu **Geçmiş ve iptal** sekmesinde **Otomatik iptal** rozeti ve gerekçesiyle görünüyor.

![Otomatik iptal](5a-otomatik-iptal.jpg)

Çalışana "Rezervasyonunuz iptal edildi" bildirimi gitti.

![Otomatik iptal bildirimi](5b-otomatik-iptal-bildirimi.jpg)

### 6. Audit log
`admin` → **Audit log**: `Kargo kaydedildi`, `Kargo teslim edildi`, `Oda/masa eklendi`, `Oda/masa güncellendi` ve aktörü "Sistem" olan `Rezervasyon otomatik iptal edildi`.

![Audit log](6-audit-log.jpg)

### 7. Telefonda takvim
`calisan`, iPhone 13 görünümü. Sekmeler, gün seçici ve filtreler alt alta diziliyor; alt menüde **Rezervasyon** var.

![Telefonda takvim](7-telefonda-takvim.jpg)

## Bu demoda kontrol edilmeyenler

- Gerçek SMTP ile kargo e-postası (birim testlerinde var).
- Zamanlayıcının kendiliğinden tetiklenmesi; iş elle çağrıldı. Zamanlayıcı `src/index.js`'te başlatılıyor.

Küçük görsel notlar: resepsiyon tablosunda uzun takip numarası iki satıra kırılıyor. Tarih-saat alanları headless Chromium'da ABD biçiminde görünüyor; bu tarayıcının yerel ayarından geliyor, uygulamadan değil.
