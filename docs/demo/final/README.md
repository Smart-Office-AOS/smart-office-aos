# Final demo senaryosu (H9-10)

Bu belge [#174](https://github.com/Smart-Office-AOS/smart-office-aos/issues/174) kapsamındaki 10–15 dakikalık canlı demonun akışını, verisini, sıfırlama adımını ve yedek planını verir. Akış Hafta 3–7 demolarından derlendi ([Hafta 3](../hafta3/README.md), [4](../hafta4/README.md), [5](../hafta5/README.md), [6](../hafta6/README.md), [7](../hafta7/README.md)).

> **Durum: taslak.** Prova yapılmadı. Süreler tahmindir; prova sonrasında ölçülen sürelerle değiştirilecek (§6). Bulut ortamı (H9-2) henüz kurulmadı.

## 1. Kurulum ve cihazlar

| Cihaz | Ne açık | Kim kullanır |
|---|---|---|
| Sunum bilgisayarı, pencere 1 | Admin oturumu | Sunucu |
| Sunum bilgisayarı, pencere 2 (ayrı tarayıcı profili ya da gizli pencere) | Resepsiyon oturumu | Sunucu |
| Telefon ya da telefon görünümü | Çalışan ve departman yöneticisi oturumları | Ekip üyesi |
| Tablet ya da ayrı pencere | Kiosk (`/kiosk`) ve girişteki devam QR ekranı (`/kiosk/devam`) | Ekip üyesi |
| İkinci telefon | Davet e-postasındaki giriş QR'ını göstermek için | Ekip üyesi |

Aynı tarayıcıda iki rol açılmaz: yenileme çerezi tarayıcı başınadır, ikinci giriş ilkini değiştirir.

## 2. Demo verisi (yalnızca sentetik)

Üretim imajında geliştirme seed'i yoktur ([Kurulum rehberi](../../kurulum.md), üretim bölümü). Bulut ortamında veri ilk yöneticiyle arayüzden hazırlanır. Bütün adlar ve adresler uydurmadır; gerçek kişi, telefon ya da e-posta kullanılmaz. E-posta alan adı olarak `ornek.test` gibi gerçek olmayan bir alan adı kullanılır; SMTP ayarlıysa e-postalar ekibin test posta kutusuna gitmelidir (H9-3).

> **Açık soru (ekip):** Bulut ortamında e-posta doğrulaması ve davet QR e-postası gerçekten teslim edilmelidir. `ornek.test` adresleri teslim edilemez. Ekip, demo hesapları için ya test posta kutusuna yönlenen bir SMTP (ör. sandbox servis) ya da ekibe ait test adresleri seçmelidir. Karar verilene kadar bu adımlar yalnızca yerel kurulumda (Mailpit ile) denenebilir.

**Hazırlık listesi (demodan bir gün önce):**

1. İlk yönetici `scripts/bootstrap.js` ile açılır ve kiosk bilgilendirme metinleri yüklenir.
2. **Departmanlar:** "Bilgi Teknolojileri", "Muhasebe".
3. **Kullanıcılar:** bir resepsiyon görevlisi, bir departman yöneticisi (Bilgi Teknolojileri) ve iki çalışan. Her hesabın e-postası doğrulanır ve parolası belirlenir. Yönetici departmana **Yönetici ve üyeler** ile atanır.
4. **Oda ve masalar:** iki toplantı odası ve iki masa.
5. **Kiosk cihazı:** `scripts/createKioskDevice.js "Lobi tableti"`; anahtar kiosk tabletine bir kez girilir.
6. **Ofis konumu:** `.env.production` içinde `OFFICE_LAT`, `OFFICE_LNG` ve `OFFICE_RADIUS_M` demo salonunu kapsayacak şekilde ayarlanır. Ayarlanmazsa devam kayıtları resepsiyon incelemesine düşer (bu da gösterilebilir, bkz. adım 4).
7. **Geçmiş veri:** raporlar ve genel bakış boş görünmesin diye demodan önceki günlerde birkaç davet, giriş-çıkış, izin, kargo ve rezervasyon arayüzden oluşturulur.
8. **Demo günü, başlamadan 20 dakika önce:** başlangıcı 10 dakika sonra olan bir davet oluşturulur. Giriş QR'ı başlangıçtan 30 dakika önce açılır; adım 3'te bu davetin QR'ı kullanılır.
9. Açık acil durum olmadığı, bekleyen eski taleplerin kapandığı kontrol edilir.

**Sıfırlama:** demo yalnızca demo için ayrılmış bir kurulumda yapılır. O kurulumda sıfırlama, veritabanını boş bir veritabanıyla değiştirip göçleri ve `bootstrap.js`'i yeniden çalıştırmak, sonra hazırlık listesini tekrarlamaktır. **Gerçek veri bulunan bir kurulumda sıfırlama yapılmaz.** Sıfırlama komutları demo sunucusu kurulunca ekip tarafından bu bölüme yazılacak; sıfırlamadan önce [yedek](../../yedekleme.md) alınır.

## 3. Akış (yaklaşık 13 dakika)

| # | Süre (tahmin) | Rol ve ekran | Gösterilen | Kaynak demo |
|---|---|---|---|---|
| 0 | 0:30 | Giriş ekranı, dört rol | Rol tabanlı menü: her rol yalnızca kendi bölümünü görür | Hafta 3 |
| 1 | 1:30 | Çalışan → **Davetlerim** → **Yeni davet** | Davet **Planlandı**; ziyaretçiye QR'lı e-posta | Hafta 3 |
| 2 | 1:30 | Kiosk → **Davetim yok** | Ad, amaç, ev sahibi arama (yalnızca ad ve departman); aydınlatma ve İSG metni onayı; "Kaydınız alındı"; ev sahibine bildirim | Hafta 4 |
| 3 | 1:00 | Resepsiyon → **QR tarama** | Hazırlıkta oluşturulan davetin giriş QR'ı → **İçeride**; aynı QR ikinci kez → "daha önce kullanılmış"; **Bugünkü ziyaretler** doluluk kartı | Hafta 3, 6 |
| 4 | 1:00 | Çalışan → **Devamım** → **Giriş için QR tara** | Girişteki devam QR'ı ve konumla giriş. Konum yoksa kayıt resepsiyon incelemesine düşer; resepsiyon **Devam incelemesi**'nde onaylar | Hafta 4 |
| 5 | 1:30 | Çalışan → **İzin taleplerim**; yönetici → **Onay bekleyenler** | Talep **Bekliyor** → yönetici notla onaylar → çalışana bildirim | Hafta 4 |
| 6 | 1:00 | Resepsiyon → **Kargo** → **Yeni kargo**; çalışan → **Kargolarım** | Alıcıya bildirim; resepsiyon **Teslim et** | Hafta 5 |
| 7 | 1:00 | Çalışan → **Rezervasyon** | Oda ayırma; aynı saat ikinci kez → çakışma mesajı; **Rezervasyonlarım**'da **.ics** ve **Kullanım onayı** | Hafta 5 |
| 8 | 1:00 | Admin → **Genel bakış**, **Raporlar** | Binada kim var; son 7 gün grafikleri; **Excel** indirme | Hafta 6 |
| 9 | 2:00 | Admin → **Acil durum** → **Acil durum başlat**; resepsiyon kişi listesi | Kişi listesi; **Tahliye edildi** / **Kontrol edildi**; **Olayı sonlandır**; **PDF** olay raporu | Hafta 7 |
| 10 | 1:00 | Çalışan → **KVKK taleplerim** → **Erişim**; admin → **KVKK talepleri** → **Karar ver** | Onay → veri dökümü indirme (parola özeti ve belirteç yok) | Hafta 7 |
| 11 | 0:30 | Admin → **Audit log** | Demodaki işlemlerin hepsi Türkçe adlarıyla | Hafta 3–7 |

Süre sıkışırsa önce adım 7, sonra adım 6 kısaltılır. Adım 9 (acil durum) ve adım 3 (QR) çıkarılmaz.

**Söylenecek sınırlar** (adım 9 ve 4'te): acil durum modülü yangın alarmına ya da turnikeye bağlı değildir; konum tek başına kanıt değildir ([Kullanıcı kılavuzu §8](../../kullanici-kilavuzu.md#8-sınırlar)).

## 4. Yedek plan

| Sorun | Ne yapılır |
|---|---|
| Bulut ortamına ulaşılamıyor | Sunum bilgisayarında yerel kurulum ([Kurulum rehberi](../../kurulum.md) Bölüm 2) önceden çalışır hâlde bekletilir; geliştirme seed'i aynı rollerle gelir. Kiosk anahtarı ve ofis konumu yerel `.env`'de ayarlı olmalıdır |
| Yerel kurulum da açılmıyor | Prova sırasında kaydedilen ekran videosu oynatılır. Video depoya konmaz; bağlantısı §6'ya yazılır |
| Kamera QR okumuyor | QR tarama ekranında kod elle yazılabilir (kod okuyucu gibi); olmazsa **Manuel işlem** gerekçeyle gösterilir |
| Konum izni alınamıyor | Kayıt resepsiyon incelemesine düşer; adım 4 inceleme akışıyla gösterilir |
| E-posta gelmiyor | Ziyaretçinin girişi resepsiyonun **Bugünkü ziyaretler** ekranından **Manuel işlem** ile gerekçeli yapılır; e-posta sorunu H9-3 kapsamında not edilir |
| Hız sınırı (çok sayıda giriş denemesi) | 15 dakika beklenir ya da diğer pencereden devam edilir; provada parolalar not alınır |

## 5. Sunum taslağı

Sunum taslağı hazırlandı (11 slayt): [Smart Office final sunumu (taslak)](https://claude.ai/artifact/4oyZPXq3o51nZAAtQ6ksUb). Aşağıdaki bölümleri izler ve yalnızca depodaki ölçülmüş değerleri kullanır. Problem anlatımı, ekip adları, danışman, tarih ve canlı demo adresi köşeli parantez içinde yer tutucudur; ekip doldurur. Taslak şu an yalnızca sahibine açıktır; ekiple paylaşılması ve prova sonrası son hâlinin verilmesi ekibin işidir. Bölümler ve kaynakları:

| Bölüm | İçerik | Kaynak |
|---|---|---|
| Problem | Ziyaretçi, çalışan devamı, kargo ve oda rezervasyonunun tek platformda yönetilmesi; merkezde imzalı, süreli ve tek kullanımlık QR. Problem anlatımı ekip tarafından yazılacak | README giriş paragrafı, [SRS](../../srs/srs.md) §1.2 |
| Kapsam | Roller ve modüller; kapsam dışı kalanlar | SRS §1.2–1.3, [Rol-yetki matrisi](../../rol-yetki-matrisi.md) |
| Mimari | React + Vite arayüz, Express API, PostgreSQL, Docker ile üretim kurulumu | [Sistem mimarisi ve UML](../../uml/sistem-mimarisi-ve-uml.md), [ER diyagramı](../../er/er-diagram.md) |
| Güvenlik ve KVKK | Belirteçler, rol kontrolü, hız sınırları, saklama ve anonimleştirme, KVKK talepleri, bilinen sınırlar | [Güvenlik ve gizlilik](../../guvenlik-ve-gizlilik.md) |
| Test sonuçları | Birim, entegrasyon, uçtan uca, güvenlik ve yük testi; ölçülen değerler | [Hafta 8 test raporu](../../test/hafta8-test-raporu.md), [Hafta 9 iyileştirmeleri](../../test/hafta9-iyilestirmeler.md), [Yük testi](../../test/yuk-testi.md) |
| Canlı demo | §3 | Bu belge |
| Sınırlar ve sonraki adımlar | Fiziksel alarm bağlantısı yok; ekip onayı bekleyen kararlar; teslim sonrasına bırakılanlar | README "Sınırlar", [Güvenlik ve gizlilik §14](../../guvenlik-ve-gizlilik.md#14-bilinen-sınırlar) |

Sunumda yalnızca ölçülmüş değerler kullanılır. Kullanılabilirlik (SUS) sonuçları oturumlar yapılmadıkça sunuma konmaz.

## 6. Prova (ekip yapar)

En az bir prova süre tutularak yapılır; sonuç bu tabloya yazılır.

| Tarih | Ortam | Toplam süre | Adım başına süre | Sorunlar ve çözüm |
|---|---|---|---|---|
| — | — | — | — | — |
