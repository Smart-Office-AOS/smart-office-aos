# Kullanılabilirlik testi (USA-05)

**Issue:** [#160](https://github.com/Smart-Office-AOS/smart-office-aos/issues/160) · **SRS:** USA-05 · **Durum:** Materyal ve hesaplama betiği hazır, uzman incelemesi yapıldı (Bölüm C), gönüllü oturumları yapılmadı.

> Bu belgedeki sonuç bölümleri boştur. Oturumlar 15–20 gönüllüyle ekip tarafından yapılacak; puanlar, süreler ve sorunlar yalnızca gerçek oturumlardan yazılır. Tahmini ya da örnek sonuç eklenmez.

Belge üç bölümdür:
- **A. Materyal:** yöntem, onam metni, görev senaryoları, SUS formu, gözlem formu, kâğıt süreç karşılaştırması, sonuçların hesaplanması.
- **B. Rapor:** oturumlardan sonra doldurulacak iskelet.
- **C. Uzman incelemesi:** oturumlardan önce yapılan otomatik tarayıcı turu ve bulguları. Kullanıcı testi değildir.

---

## A. Materyal

### A1. Yöntem

| Konu | Karar |
|---|---|
| Katılımcı sayısı | 15–20 (kabul ölçütü: en az 15) |
| Katılımcı profili | Sistemi daha önce kullanmamış kişiler. Her rolden en az 3 kişi: çalışan, yönetici, resepsiyon, admin. Ziyaretçi görevi (kiosk) için ayrıca en az 3 kişi |
| Oturum süresi | Kişi başı 20–30 dakika |
| Ortam | Yerel kurulum (`docs/kurulum.md`) ya da Hafta 9 bulut kurulumu; tüm oturumlarda aynı ortam ve aynı sentetik veri. Masaüstü tarayıcı; resepsiyon görevlerinden biri telefonda |
| Veri | Yalnızca sentetik: seed hesapları ve `@ornek.test` uzantılı uydurma ziyaretçiler. Katılımcı kendi adını ya da gerçek bir kişinin bilgisini girmez |
| Moderatör | Görevi okur, yardım etmez. Katılımcı takılırsa 2 dakika sonra görev "başarısız" sayılır ve sonraki göreve geçilir |
| Düşünerek konuşma | Katılımcıdan ne düşündüğünü sesli söylemesi istenir. Ses ya da ekran kaydı **alınmaz**; moderatör not tutar |
| Ölçülenler | Görev başarısı (başarılı / yardımla / başarısız), süre (saniye, kronometre), hata sayısı, SUS puanı, açık uçlu yanıtlar |
| Sıra | Görevler rol içinde sabit sırayla verilir. Kâğıt/sistem karşılaştırmasında sıra katılımcıdan katılımcıya değiştirilir (tek numaralılar önce kâğıt, çift numaralılar önce sistem) |

**Hata tanımı:** Görevi ilerletmeyen her eylem bir hata sayılır. Örnekler: yanlış menüye girip geri dönmek, yanlış alanı doldurmak, doğrulama hatası almak.

### A2. Onam metni (katılımcıya okunur ve imzalatılır)

> Smart Office (AOS) bir ders projesidir. Bu oturumda sistemin kullanımının ne kadar kolay olduğunu ölçüyoruz; sizi değil, sistemi değerlendiriyoruz.
>
> - Oturum yaklaşık 25 dakika sürer. Size birkaç görev vereceğiz ve sonra 10 soruluk kısa bir anket dolduracaksınız.
> - Ses, görüntü ya da ekran kaydı alınmaz. Moderatör yalnızca görev süresini, başarıyı ve yorumlarınızı not alır.
> - Adınız hiçbir belgeye yazılmaz. Size K01, K02 gibi bir kod verilir. Yalnızca rolünüz ve yaş aralığınız kaydedilir.
> - Sisteme kendi bilgilerinizi girmeyeceksiniz; tüm veriler uydurmadır.
> - Katılım gönüllüdür. İstediğiniz an bırakabilirsiniz; o ana kadarki notlarınız silinir.
> - Sonuçlar yalnızca proje raporunda toplu olarak kullanılır.
>
> Katılımcı kodu: ____ Tarih: ____ İmza: ____

İmzalı onam formları katılımcı koduyla birlikte ayrı bir zarfta tutulur ve rapora eklenmez. Kod ile ad arasında eşleşme listesi tutulmaz.

### A3. Görev senaryoları

Hesaplar seed'den gelir (`docs/kurulum.md` §2.5). Her görevin başlangıç ekranı ve başarı koşulu tanımlıdır; moderatör yalnızca "Görev" sütununu okur.

| # | Rol | Görev (katılımcıya okunur) | Başlangıç | Başarı koşulu | Gereksinim |
|---|---|---|---|---|---|
| G1 | Çalışan | "Yarın saat 14:00'te Deniz Örnek adlı bir ziyaretçiniz gelecek. Onu sisteme davet edin." | Panel | Davet listede, durum "Planlandı" | VIS-01 |
| G2 | Ziyaretçi | "Bir şirkete randevusuz geldiniz. Tabletten kendinizi kaydedin ve Test Calisan'i görmek istediğinizi belirtin." | Kiosk açılış ekranı | Kayıt tamamlandı ekranı göründü | KSK-01, UI-03 |
| G3 | Resepsiyon | "Ziyaretçi telefonundaki QR kodu gösteriyor. Girişini yapın." (moderatör, hazırlıkta oluşturulan davetin QR kodunu ikinci cihazda gösterir) | Resepsiyon paneli | Ziyaret "İçeride" | QR-05 |
| G4 | Resepsiyon (telefon) | "Bugünkü ziyaretçilerden içeride olan birinin çıkışını yapın." | Telefonda bugünkü ziyaretler | Ziyaret "Ayrıldı" | QR-05, VIS-06 |
| G5 | Çalışan | "Gelecek hafta pazartesi için bir günlük yıllık izin talebi açın." | Panel | Talep "Bekliyor" | LEA-01 |
| G6 | Yönetici | "Ekibinizden gelen izin talebini onaylayın." | Panel | Talep "Onaylandı" | LEA-02 |
| G7 | Resepsiyon | "Test Calisan adına bir kargo geldi. Kaydını oluşturun." | Resepsiyon paneli | Kargo listede, durum "Bekliyor" | PRC-01 |
| G8 | Çalışan | "Kargonuz geldi bildirimi aldınız. Kargonuzu nerede göreceğinizi bulun." | Panel | Kargo sayfası açık, kargo görünüyor | PRC-02, PRC-05 |
| G9 | Çalışan | "Yarın [saat] arası için bir toplantı odası ayırın." (her katılımcıya hazırlık listesindeki farklı bir saat okunur) | Panel | Rezervasyon listede | RES-02 |
| G10 | Admin | "Binada acil durum başlatın, sonra sonlandırın." | Admin paneli | Olay geçmişinde bitiş saati görünüyor ("Sürüyor" etiketi kalktı) | EMG-01 |

**Oturum öncesi hazırlık (her katılımcı için, moderatör yapar):**

| Görev | Gereken durum | Nasıl hazırlanır |
|---|---|---|
| Tümü | Temiz başlangıç verisi | Oturumlardan önce yeni ve boş bir veritabanına göçler ve seed uygulanır (`docs/kurulum.md` §2.3). Önceki testlerden kalan kayıtlar (bildirim sayıları, rastgele adlı odalar, eski olaylar) ekranları kalabalıklaştırır ve süreyi etkiler |
| G2 | Kiosk açılış ekranında | Kiosk ilk açılışta "Kiosk kurulumu" ekranını gösterir ve cihaz anahtarı ister. Moderatör oturumlardan önce anahtarı girer (`docs/kurulum.md` §2.6) ve "Hoş geldiniz" ekranının göründüğünü kontrol eder; anahtar katılımcıya gösterilmez |
| G3 | Şu an geçerli bir davet ve QR'ı | Oturumdan hemen önce, başlangıcı 15 dakika sonra olan bir davet oluşturulur (giriş QR'ı başlangıçtan 30 dk önce geçerli olur, K2). QR kodu davet e-postasından alınır; yerel kurulumda e-posta Mailpit'e düşer: http://localhost:8025. G1'deki davet ertesi güne olduğu için G3'te kullanılamaz |
| G4 | İçeride bir ziyaretçi | G3 yapıldıysa o ziyaret; yapılmadıysa aynı yolla bir davet hazırlanıp moderatör tarafından içeri alınır |
| G6 | Yöneticinin ekibinden bekleyen bir izin talebi | Test Calisan hesabıyla (Bilgi Teknolojileri) bir izin talebi açılır |
| G8 | Çalışana gelmiş bir kargo | Resepsiyon hesabıyla Test Calisan adına kargo kaydı açılır (G7 yapıldıysa o kargo) |
| G9 | Boş bir oda saati | Her katılımcıya ayrı saat verilir (K01 09:00, K02 10:00 …); aynı saat ikinci kez seçilirse çakışma kuralı (RES-03) reddeder |
| G10 | Açık acil durum olmaması | Önceki katılımcının olayı sonlandırılmış olmalı |

Katılımcılar arasında: önceki katılımcının açık bıraktığı işlemler (taslak formlar, açık pencereler) kapatılır, tarayıcıdan çıkış yapılır, kiosk açılış ekranına döner. Katılımcının oluşturduğu kayıtlar silinmez; raporda yalnızca süre ve başarı kullanılır.

"Panel", girişten sonra açılan ilk ekrandır: çalışan ve departman yöneticisinde Davetlerim, resepsiyonda Bugünkü ziyaretler, adminde Genel bakış.

Gereksinim kodları `docs/srs/srs.md` ile, tırnak içindeki durum adları arayüzdeki etiketlerle aynıdır. Her katılımcıya kendi rolünün görevleri ve G2 verilir.

### A4. SUS anketi (Türkçe)

Aşağıdaki maddeler ekip çevirisidir. Oturumlardan önce yayımlanmış bir Türkçe SUS uyarlamasıyla karşılaştırılmalı; uyarlama kullanılırsa kaynağı rapora yazılır ve tüm katılımcılara aynı metin verilir.

Her maddede 1 = Kesinlikle katılmıyorum, 5 = Kesinlikle katılıyorum. Maddeler sırası değiştirilmeden verilir.

| # | İfade | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| 1 | Bu sistemi sık sık kullanmak isteyeceğimi düşünüyorum. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 2 | Sistemi gereksiz yere karmaşık buldum. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 3 | Sistemin kullanımının kolay olduğunu düşündüm. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 4 | Bu sistemi kullanabilmek için teknik bilgisi olan birinin desteğine ihtiyaç duyacağımı düşünüyorum. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 5 | Sistemdeki işlevlerin iyi bütünleştirildiğini düşündüm. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 6 | Sistemde çok fazla tutarsızlık olduğunu düşündüm. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 7 | Çoğu insanın bu sistemi kullanmayı çok çabuk öğreneceğini düşünüyorum. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 8 | Sistemi kullanmayı çok zahmetli buldum. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 9 | Sistemi kullanırken kendime güvendim. | ☐ | ☐ | ☐ | ☐ | ☐ |
| 10 | Bu sistemi kullanmaya başlamadan önce çok şey öğrenmem gerekti. | ☐ | ☐ | ☐ | ☐ | ☐ |

**Puanlama (Brooke, 1996):**
- Tek numaralı maddeler (1, 3, 5, 7, 9): puan − 1
- Çift numaralı maddeler (2, 4, 6, 8, 10): 5 − puan
- Toplam × 2,5 = SUS puanı (0–100)

Boş bırakılan madde varsa o katılımcının SUS puanı hesaplanmaz ve raporda ayrıca belirtilir.

**Açık uçlu sorular:**
1. Sistemde en kolay bulduğunuz şey neydi?
2. Sizi en çok zorlayan ya da şaşırtan şey neydi?
3. Bir şeyi değiştirebilseydiniz neyi değiştirirdiniz?

### A5. Gözlem formu (katılımcı başına bir sayfa)

```
Katılımcı: K__   Rol: __________   Yaş aralığı: 18–24 / 25–34 / 35–44 / 45+
Tarih: __.__.2026   Cihaz: masaüstü / telefon   Moderatör (rol kodu): __

| Görev | Başarı (B / Y / X) | Süre (sn) | Hata | Not |
|-------|--------------------|-----------|------|-----|
| G_    |                    |           |      |     |
| G_    |                    |           |      |     |
| G_    |                    |           |      |     |

B = yardımsız başarılı, Y = yardımla, X = başarısız (2 dk sınırı)

Kâğıt / sistem karşılaştırması (A6):  önce: kâğıt / sistem
  Kâğıt form süresi: ___ sn   Hata: ___
  Sistem (G2) süresi: ___ sn   Hata: ___

SUS puanı (hesaplanan): ___
Açık uçlu yanıtlar: ...
```

### A6. Kâğıt süreçle karşılaştırma

Aynı görev, davetsiz ziyaretçinin kaydı, iki yolla yapılır ve süresi ölçülür.

- **Kâğıt:** Resepsiyon defteri biçiminde basılı form. Alanlar kiosk formuyla aynıdır: ad soyad, telefon, e-posta, ziyaret edilen kişi, ziyaret nedeni, giriş saati, imza. Süre, katılımcı kalemi aldığında başlar ve formu teslim ettiğinde biter.
- **Sistem:** G2 görevi. Süre, katılımcı kiosk ekranına ilk dokunduğunda başlar ve "kayıt tamamlandı" ekranında biter.
- Her iki yolda aynı uydurma kişi bilgisi kartı verilir (ör. "Deniz Örnek, 0555 000 00 00, deniz@ornek.test").
- Öğrenme etkisini dengelemek için sıra değişir: tek numaralı katılımcılar önce kâğıt, çift numaralılar önce sistem.

Kâğıt formda resepsiyonun ev sahibine haber vermesi gibi sonraki adımlar süreye dahil değildir; raporda bu sınır belirtilir.

**Basılı form (A6 kâğıt yolu):** Aşağıdaki form katılımcı sayısı kadar basılır. Üstteki katılımcı kodu moderatör tarafından yazılır; form rapora eklenmez, yalnızca süre ve hata sayısı gözlem formuna geçirilir.

```
                    ZİYARETÇİ KAYIT DEFTERİ                Katılımcı: K__

Ad soyad            : ________________________________________________
Telefon             : ________________________________________________
E-posta             : ________________________________________________
Ziyaret edilen kişi : ________________________________________________
Ziyaret nedeni      : ________________________________________________
Giriş saati         : ____ : ____
İmza                : ____________________

[ ] KVKK aydınlatma metnini okudum.   [ ] İSG bilgilendirmesini okudum.
```

KVKK ve İSG kutuları kiosktaki onay adımının kâğıttaki karşılığıdır; metinler kâğıt yolunda da masada basılı durur ve okunması süreye dahildir.

### A7. Sonuçların girilmesi ve hesaplanması

Gözlem formları oturumdan sonra üç CSV dosyasına geçirilir. Boş şablonlar [`scripts/usability/sablon/`](../../scripts/usability/sablon/) klasöründedir; bir klasöre kopyalanıp doldurulur. Excel'de noktalı virgülle kaydetmek de olur.

| Dosya | Sütunlar | Değerler |
|---|---|---|
| `katilimcilar.csv` | `kod,rol,yas_araligi,sus1…sus10` | kod `K01` biçimi; rol `calisan`, `yonetici`, `resepsiyon`, `admin`, `ziyaretci`; yaş `18-24`, `25-34`, `35-44`, `45+`; SUS maddeleri 1–5, boş bırakılan madde boş hücre |
| `gorevler.csv` | `kod,gorev,basari,sure_sn,hata` | görev `G1`…`G10`; başarı `B`, `Y`, `X`; süre ve hata tam sayı |
| `kagit.csv` | `kod,once,kagit_sure_sn,kagit_hata,sistem_sure_sn,sistem_hata` | `once`: `kagit` ya da `sistem` |

```bash
node scripts/usability/sus-ozet.js <klasör>
```

Betik satırları denetler. Hatalı satır varsa dosya adı ve satır numarasıyla bildirir ve tablo yazmaz. Hata yoksa B2–B5 tablolarını Markdown olarak yazar; tablolar rapora olduğu gibi kopyalanır, elle sayı yazılmaz. SUS, A4'teki formülle hesaplanır. Standart sapma örneklem standart sapmasıdır (n − 1). Boş maddesi olan katılımcının SUS'u hesaplanmaz ve ayrıca listelenir. A6 sırasına uymayan satırlar ile 15'ten az katılımcı uyarı olarak gösterilir. Betiğin testleri: `node --test scripts/usability/sus-ozet.test.js`.

---

## B. Rapor (oturumlardan sonra doldurulacak)

### B1. Oturum bilgisi

| Alan | Değer |
|---|---|
| Tarih aralığı | — |
| Ortam ve sürüm (commit) | — |
| Moderatörler | — (rol kodu) |
| Katılımcı sayısı | — (hedef ≥ 15) |

### B2. Katılımcı özeti

| Rol | Kişi | Yaş aralıkları |
|---|---|---|
| Çalışan | — | — |
| Yönetici | — | — |
| Resepsiyon | — | — |
| Admin | — | — |
| Ziyaretçi (yalnızca kiosk) | — | — |

### B3. SUS puanı

| Ölçü | Değer |
|---|---|
| Geçerli yanıt sayısı | — |
| Ortalama | — |
| Ortanca | — |
| En düşük / en yüksek | — |
| Standart sapma | — |

Puan dağılımı (her katılımcı bir satır):

| Katılımcı | Rol | SUS |
|---|---|---|
| K01 | — | — |

### B4. Görev sonuçları

| Görev | Deneyen | Yardımsız başarı | Yardımla | Başarısız | Ortanca süre (sn) | Ortalama hata |
|---|---|---|---|---|---|---|
| G1 | — | — | — | — | — | — |

### B5. Kâğıt ve sistem süre karşılaştırması

| Ölçü | Kâğıt | Sistem |
|---|---|---|
| Katılımcı | — | — |
| Ortanca süre (sn) | — | — |
| En kısa / en uzun (sn) | — | — |
| Ortalama hata | — | — |

### B6. Bulunan sorunlar

Öncelik: **Y** görevi engelliyor, **O** yavaşlatıyor ya da hata yaptırıyor, **D** kozmetik.

| # | Sorun | Görev | Kaç katılımcı | Öncelik | Durum (düzeltildi / issue) |
|---|---|---|---|---|---|
| S1 | — | — | — | — | — |

Kabul ölçütü: her sorun ya bu dalda düzeltilir ya da önceliğiyle ayrı bir issue olarak açılır.

---

## C. Uzman incelemesi (kullanıcı testi değildir)

> Bu bölüm otomatik bir tarayıcı turuna dayanır; hiçbir gerçek katılımcı yoktur. Tur Claude Code tarafından Playwright ile yapıldı. SUS puanı, görev süresi ya da başarı oranı üretmez, 15 katılımcı ölçütüne sayılmaz ve B bölümüne veri vermez. Amacı, gönüllü oturumlarından önce bariz sorunları bulup düzeltmektir.

**Kapsam:**
- **Roller ve ekranlar:** Dört rolle giriş formundan oturum açıldı. G1, G3, G5–G10 görevlerinin başlangıç ekranlarına menüden gidildi. Davet, izin ve kargo formları açıldı; davet ve kargo formu boş gönderildi. Kioskun ilk açılış ekranına bakıldı.
- **Görünümler:** Masaüstü 1280×860 ve telefon (iPhone 13 ölçüsü, Chromium).
- **Kapsam dışı:** Hiçbir görev uçtan uca tamamlanmadı. Görevlerin işlevsel olarak çalıştığını E2E testleri gösterir: `visitors.spec.js` (G1, G3), `kiosk-walkin.spec.js` (G2), `approvals-reports.spec.js` (G5, G6), `parcels-reservations.spec.js` (G7–G9), `emergency.spec.js` (G10). G4'ün telefonda Bugünkü ziyaretler ekranından çıkış yolu ayrıca denenmedi.
- **Ortam:** Tur E2E veritabanında yapıldı. Ekranlardaki bildirim sayıları ve rastgele adlı oda, kişi ve olaylar önceki test çalıştırmalarından kalmıştır, bulgu sayılmadı. Tarih alanları tarayıcının yerleşik tarih seçicisini kullanır. Başsız Chromium'da `--lang=tr-TR` ve `tr-TR` yerel ayarıyla da `mm/dd/yyyy` göründü (12.12.2026 ölçümü). Türkçe işletim sistemindeki gerçek bir tarayıcıda hangi biçimin görüneceği ölçülmedi; bu yüzden bulgu sayılmadı. Gönüllü oturumlarında (A3) gözlenmelidir.

**Bulgular** (öncelik B6'daki gibi: Y engelliyor, O yavaşlatıyor ya da hata yaptırıyor, D kozmetik):

| # | Bulgu | Görev | Öncelik | Durum |
|---|---|---|---|---|
| U1 | Menüdeki dört sayfa yapılmamıştı ve "Bu ekran hazırlanıyor" gösteriyordu: Ana sayfa (`/portal`), Profil, Ekibim, Sistem ayarları. Ana sayfa çalışan ve yöneticinin girişten sonraki ilk ekranıydı, yani G1, G5, G6, G8 ve G9'un başlangıcı boş bir sayfaydı. | G1, G5, G6, G8, G9 | Y | Düzeltildi: dört sayfa menüden ve hesap menüsünden kaldırıldı. Çalışan ve yönetici girişten sonra Davetlerim'e gidiyor; eski `/portal` adresi oraya yönleniyor. Menüde yapılmamış ekrana bağlantı kalmadığını `navigation.test.js` denetliyor. Ekranların yapılıp yapılmayacağı ekip kararı: [#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176) |
| U2 | Kiosk ilk açılışta cihaz anahtarı istiyor. Hazırlık listesinde bu adım yoktu; moderatör hazırlamazsa G2 kurulum ekranında başlar. | G2 | O | Düzeltildi: A3 hazırlık tablosuna G2 satırı eklendi |
| U3 | Telefonda (iPhone 13 öykünmesi, 390 px) acil durum "Geçmiş olaylar" tablosu yatay kayıyor: içerik 735 px, görünür alan 356 px. "Doğrulanmayan" ve "Rapor" sütunları ilk bakışta görünmüyor, kaydırma ipucu yok. | G10 | D | [#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176) |
| U4 | Telefonda alt sekmeler bölümün ilk dört sayfasıdır. Adminde "Oda ve masalar" etiketi kısalıyor ve "Acil durum" Menü'den açılıyor. Yöneticinin "Onay bekleyenler" sayfası da yalnızca Menü'den açılıyor. | G6, G10 | D | [#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176) |

**Sorun görülmeyen noktalar:**
- Boş gönderilen davet ve kargo formlarında her zorunlu alanın altında Türkçe hata metni çıkıyor ve zorunlu alanlar `*` ile işaretli.
- Kargo formunda alıcı adla aranıyor; sonuçlar listede seçiliyor.
- Telefonda formlar tam genişlikte, düğmeler alt kenarda sabit.
- Durum etiketleri ("Planlandı", "İçeride", "Ayrıldı", "Bekliyor", "Onaylandı") A3'teki adlarla aynı.

