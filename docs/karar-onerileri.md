# Ekip onayı bekleyen kararlar: öneriler (H9-9)

**Issue:** [#173](https://github.com/Smart-Office-AOS/smart-office-aos/issues/173) · **Durum:** öneriler PR #181 ile ekip incelemesine sunuldu; PR'ın onaylanması bu önerilerin ve §4'teki kural değişikliklerinin kabulü sayılır. K23, K24 ve KVKK/İSG metinlerinin hukuki uygunluğu danışman görüşü bekliyor

Bu belge öneri verir; kararı PR #181'i inceleyen ekip verir. [API sözleşmesi §23](api/api-sozlesmesi.md#23-kararlar) içinde daha önce "ekip onayı bekliyor" olan K8–K24 kararları için uygulamadaki hâli, bunu gösteren testi, bir öneriyi ve kararın değişmesi durumunda gereken işi bir arada verir. Öneriler [SRS §9](srs/srs.md#9-açık-maddeler) ve API sözleşmesi §23'e "PR #181 incelemesiyle kabul edildi" olarak işlendi; PR'ı inceleyen ekip bir öneriye katılmıyorsa PR'da belirtir ve o satır değiştirilir. Değişen her karar için ayrı bir issue açılması #173'ün kapsamındadır.

"Değişiklik maliyeti" sütunu üç düzey kullanır:

- **Ayar:** yalnızca `.env` değişkeni; kod değişmez. Değişkenler `backend/.env.example` ve `.env.production.example` dosyalarındadır.
- **Kod:** sabit ya da kural değişir; ilgili testler güncellenir, göç gerekmez.
- **Kod ve şema:** veritabanı göçü de gerekir.

Özellik dondurması sürüyor. §4'teki "Kod" düzeyindeki güvenlik düzeltmeleri PR #181'de dondurmaya istisna olarak yapıldı; PR'ın onayı bu istisnanın da kabulüdür. "Kod ve şema" düzeyindeki değişiklikler (F3, F6 seçenek c) teslimden sonraya kaldı.

## 1. Kararlar

| No | Uygulanan | Test | Öneri | Değişiklik maliyeti |
|---|---|---|---|---|
| K8 | Kiosk cihaz anahtarı `X-Kiosk-Key` başlığında; veritabanında yalnızca SHA-256 özeti; cihaz başına dakikada 30 istek (`KIOSK_RATE_LIMIT_PER_MINUTE`) | `kioskDevice.int.test.js`, `kioskApi.int.test.js` | Onaylanması. Anahtar düz metin saklanmıyor, cihaz tek tek iptal edilebiliyor | Sınır: ayar. Yöntem değişirse (örneğin istemci sertifikası): kod ve şema |
| K9 | Devam QR'ı 30 sn ömürlü (`ATTENDANCE_QR_TTL_S`), HMAC imzalı, veritabanına yazılmıyor | `attendance.int.test.js` | Onaylanması. Ekran görüntüsüyle paylaşılan kodun ömrü kısa kalıyor | Süre: ayar. Kodun veritabanına yazılması: kod ve şema |
| K10 | Ofis yarıçapı 150 m (`OFFICE_RADIUS_M`); kesinlik 100 m'den kötüyse (`LOCATION_MAX_ACCURACY_M`) kayıt resepsiyon incelemesine düşer; koordinat saklanmıyor | `attendance.test.js` (yarıçap, kesinlik, konum yok), `attendance.int.test.js` | Yarıçapın gerçek ofiste, binanın içinden birkaç telefonla denenip ayarlanması. Koordinatın saklanmaması KVKK açısından korunmalı | Ayar. `OFFICE_LAT` ve `OFFICE_LNG` kurulumda girilir |
| K11 | Yalnızca uygulama içi bildirim; arayüz 60 sn'de bir sorgular | `notifications.int.test.js` | Teslim için onaylanması. Anlık bildirim (Socket.IO, FCM) teslimden sonraya | Anlık bildirim yeni özelliktir: kod |
| K12 | Rezervasyon aralığı yarı açık `[başlangıç, bitiş)`; çakışma `btree_gist` `EXCLUDE` kısıtıyla yalnızca `ACTIVE` kayıtlar arasında yasak | `reservations.int.test.js`, `schemaHafta5.int.test.js` | Onaylanması. Aynı anda gelen iki istekte de çakışmayı veritabanı engelliyor | Kod ve şema |
| K13 | Kargo `WAITING` → `DELIVERED`, `RETURNED` ya da `CANCELLED`; teslimde zaman ve teslim alan zorunlu | `parcels.int.test.js` | Onaylanması | Yeni durum eklenirse: kod ve şema |
| K14 | Başlangıçtan 15 dk sonra kullanım onayı yoksa `AUTO_CANCELLED` ve sahibine bildirim (`RESERVATION_NO_SHOW_MINUTES`) | `reservationNoShow.int.test.js` | Onaylanması; süre ofisin alışkanlığına göre ayarlanabilir | Ayar |
| K15 | Bakımdaki ya da kullanım dışı kaynağa yeni rezervasyon alınmıyor; mevcut rezervasyonlar otomatik iptal edilmiyor | `reservations.int.test.js`, `resources.int.test.js` | Onaylanması. Mevcut rezervasyonların iptali sahibine sorulmadan yapılmamalı; ADMIN gerekirse elle iptal eder | Otomatik iptal istenirse: kod |
| K16 | Rapor kapsamı role göre: ADMIN hepsi; departman yöneticisi yalnızca kendi departmanı; resepsiyon ziyaret, kargo, doluluk; çalışan rapor görmüyor | `reports.int.test.js`, `reportVisitsSummary.int.test.js`, `routeAccess.int.test.js` | Onaylanması. En az yetki ilkesine uygun | Kod |
| K17 | Raporlarda yalnızca ad ve departman; en çok 92 gün ve 5000 satır; her dışa aktarma audit'e yazılıyor | `reports.int.test.js`, `reportExportLimit.test.js` | Onaylanması. Sınırlar dışa aktarılan kişisel veriyi sınırlıyor | Sınırlar kod sabiti (`backend/src/config/reports.js`): kod |
| K18 | "İçeride" bugün açılmış kayıtlarla sayılıyor; oda kullanımı iş günleri 08:00–18:00 | `reports.int.test.js` | Onaylanması; çalışma saatleri farklıysa değiştirilmeli | Kod sabiti: kod |
| K19 | Excel `fflate` üstünde kendi yazıcımızla, PDF `pdfkit` ve DejaVu Sans ile | `reports.int.test.js` (Türkçe karakterli xlsx ve pdf) | Onaylanması. Ek ağır bağımlılık yok, Türkçe karakterler doğru | Kütüphane değişirse: kod |
| K20 | Acil durumu yalnızca ADMIN başlatır ve bitirir; aynı anda tek açık olay; liste başlatma anının anlık görüntüsü; ADMIN ve RECEPTION işaretler; sorumluluk reddi her zaman görünür | `emergency.int.test.js`, `e2e/tests/emergency.spec.js` | Onaylanması. Resepsiyonun da başlatabilmesi istenirse ayrıca konuşulmalı; sistem resmi alarmın yerine geçmez | Yetki değişikliği: kod |
| K21 | Parola sıfırlama bağlantısı 30 dk, tek kullanımlık, yalnızca SHA-256 özeti saklanıyor; her e-posta için aynı yanıt; IP ve hesap başına sınır; sıfırlamada bütün oturumlar kapanıyor | `passwordReset.int.test.js` | Onaylanması | Süre: kod |
| K22 | E-posta doğrulama bağlantısı 24 saat; doğrulanmamış hesap giriş yapamıyor (`403 EMAIL_NOT_VERIFIED`); ADMIN yeniden gönderebiliyor; eski ve seed hesapları doğrulanmış sayılıyor | `emailVerification.int.test.js` | Onaylanması | Süre: kod |
| K23 | Ziyaretçinin adı, e-postası ve telefonu son ziyaretten 365 gün sonra anonimleşiyor; giriş denemeleri 90, okunmuş bildirimler 180, kapanmış oturumlar 30 gün sonra siliniyor; denetim kaydı silinmiyor (`RETENTION_*_DAYS`) | `retention.int.test.js`, `retentionJob.test.js` | **Teknik olarak** çalışıyor; sürelerin hukuken yeterli olup olmadığı bu belgenin konusu değildir. Süreler, KVKK aydınlatma metni ve İSG bilgilendirmesiyle birlikte yetkili danışmana onaylatılmalı | Ayar |
| K24 | Çalışan kendisi için, resepsiyon ve ADMIN ziyaretçi adına KVKK talebi açıyor; ADMIN 30 gün içinde karar veriyor; erişim talebine JSON döküm; silme anonimleştirme olarak uygulanıyor, denetim izi kalıyor | `dataRequests.int.test.js`, `e2e/tests/privacy.spec.js` | Akışın onaylanması. 30 günlük sürenin ve silmenin anonimleştirme olarak yapılmasının uygunluğu K23 ile birlikte danışmana sorulmalı | Süre ve akış: kod |

Testlerin yeri: `backend/tests/` ve `backend/tests/integration/`. E2E testleri `e2e/tests/` altındadır. Testlerin Hafta 9 sonu sonuçları [final raporu §4.1](final-raporu.md#41-otomatik-testler) bölümündedir.

## 2. KVKK ve İSG metinleri

Kiosktaki KVKK aydınlatma metni ve İSG bilgilendirmesi şu an geliştirme amaçlı örnek metinlerdir. Üretim kurulumunda onaylı metin `scripts/bootstrap.js --notices` ile yeni sürüm olarak eklenir ([kurulum rehberi](kurulum.md) Bölüm 6). Metinlerin içeriği hukuki görüş gerektirir; bu belgede öneri yoktur. Yetkili danışmana metinlerle birlikte K23 ve K24 de götürülmelidir.

## 3. Performans hedefleri (SRS §9 madde 7)

SRS PERF-01 ölçüp raporlamayı ister, hedef değer vermez. Ölçülen değerler yereldir: k6, arka uç ve PostgreSQL aynı kapsayıcıda çalıştı ([yük testi §2](test/yuk-testi.md#2-ortam)). Bulut ölçümü yapılmadı ([#167](https://github.com/Smart-Office-AOS/smart-office-aos/issues/167)).

Hafta 9 kodunun yerel ölçümü ([yük testi §8](test/yuk-testi.md#8-hafta-9-yeniden-koşu-yerel)), girdi olarak:

| Ölçüm | 30 kullanıcı | 40 kullanıcı |
|---|---|---|
| Hata oranı | %0 | %0 |
| Genel p95 (bütün istekler) | 21,6–22,6 ms | 24,9–30,2 ms |
| Giriş dışı uçlarda en yüksek süre | 36–172 ms (iki kullanıcı sayısında birlikte) | |
| Giriş p50 (bütün kullanıcıların aynı anda girdiği an) | 1,9–2,0 sn | 2,4–2,6 sn |

Bulut ölçümü teslimden önce yapılamazsa SRS §9 madde 7 için ekibin kabul edebileceği bir ifade taslağı:

> Performans hedefi konmadı. PERF-01 ölçüp raporlamayı ister; 30 ve 40 eşzamanlı kullanıcıyla yerel ortamda ölçüm yapıldı ve raporlandı. Bulut ortamında ölçüm teslim tarihine kadar yapılamadığı için gerçek ağ ve sunucu koşullarında bir hedef koymak dayanaksız olurdu. Hedef, bulut ölçümünden sonra danışmanla belirlenecek.

Bu ifade ekip onaylarsa SRS §9'a yazılır.

## 4. Güvenlik taraması bulguları

Otomatik güvenlik taramasının ilk turu ([Güvenlik ve gizlilik §13](guvenlik-ve-gizlilik.md#13-otomatik-güvenlik-taraması)) 7 bulguyu doğruladı. F4 (SMTP) düzeltildi, F7 (rapor dışa aktarma) kullanıcı başına sınırla daraltıldı; ikisi de iş kuralını değiştirmez. Kalan beşi bir kuralı ya da şemayı değiştirdiği için ekip kararına bırakıldı:

| No | Bulgu | Seçenekler | Öneri | Değişiklik maliyeti |
|---|---|---|---|---|
| F1 (orta) | Hesap kilidi yalnızca e-postaya bağlı (#36: "aynı e-postaya 15 dakikada 5 hatalı giriş"). E-postayı bilen herkes hesabı sürekli kilitli tutabilir; sıfırlama kilidi kaldırmaz | (a) Kilidi e-posta ve IP çiftine bağlamak; (b) sert kilit yerine artan bekleme; (c) başarılı parola sıfırlamanın sayacı sıfırlaması | (a) ve (c) birlikte. (c) tek başına yetmez: saldırgan sıfırlamadan sonra hesabı yeniden kilitleyebilir. Hesap başına toplam deneme ayrıca daha yüksek bir eşikle sınırlanabilir. **Uygulandı** (PR #181): (a) ve (c); hesap başına toplam eşik 50, ayarlanabilir. Kalan risk: en az 10 IP'den deneyen biri hesabı yine kilitleyebilir ([güvenlik §14](guvenlik-ve-gizlilik.md#14-bilinen-sınırlar)) | Kod. (c) için sıfırlama anı denetim kaydındaki `PASSWORD_RESET` satırından okunabilir, şema gerekmez |
| F2 (düşük) | Kilit kontrolü ile başarısız denemenin yazılması arasında yarış: aynı anda gelen denemeler kilidi aşar | Denemeyi parola karşılaştırmasından önce kaydetmek ya da sayacı veritabanında kilitleyerek artırmak | F1 ile birlikte yapılması. **Uygulandı** (PR #181): deneme parola karşılaştırmasından önce kaydediliyor; sınırı aşan deneme silinir, parolası denenmez | Kod |
| F3 (düşük) | Parola sıfırlamada verilmiş erişim belirteçleri 15 dakika daha geçerli | Kullanıcıya `passwordChangedAt` (ya da belirteç sürümü) eklenip daha eski belirteçlerin reddedilmesi | Uygulanması; ayrıca arayüzdeki "tüm oturumlarınız kapatıldı" iletisi şimdilik "15 dakika içinde" diye düzeltilebilir. **İleti düzeltildi** (PR #181); belirteç reddi şema değişikliği gerektirdiği için özellik dondurma nedeniyle ertelendi | Kod ve şema |
| F5 (düşük) | Ziyaret penceresinin üst sınırı yok; pasife alınan çalışanın oluşturduğu ziyaretin QR'ı geçerli kalır | (a) Ziyaret başlangıcı en fazla N gün ileri, süresi en fazla 24 saat; (b) çalışan pasife alınınca planlı ziyaretlerinin iptali ve QR'ların geçersiz kılınması | İkisi birlikte; N için rezervasyondaki 30 gün örnek alınabilir. **Uygulandı** (PR #181): N = 30 gün, süre 24 saat, ikisi de ayarlanabilir | Kod |
| F6 (düşük) | Devam kaydında konum istemciden gelir ve kiosk kodu kişiye bağlı değildir; konum "uygun" ise kayıt incelemeye düşmez | (a) Konumu yalnızca zayıf işaret saymak, şüpheli kayıtları incelemeye göndermek; (b) kiosk kodunun ekranda metin olarak gösterilmemesi ve yapıştırmanın kapatılması; (c) kişiye özel tek kullanımlık kod | (b) hemen yapılabilir; (a) ve (c) devam modelini değiştirir, K9 ile birlikte konuşulmalı. **(b) yapılmadı:** QR okuyucu tarayıcının `BarcodeDetector` özelliğine dayanıyor; iPhone Safari'de bu yok, kodu yazma ve yapıştırma kapatılırsa iPhone kullanıcıları yoklama veremez. Önce bir QR kitaplığı gerekir (#66, ekip kararı). (c) şema gerektirdiği için ertelendi | (b): kod; (c): kod ve şema |

Kalan dört bileşenin `medium` taraması 9 bulgu daha doğruladı (M1–M9, hepsi düşük). M7 (eşzamanlı KVKK talebi) ve M8 (yedekleme betiğinde parola) düzeltildi, M5 (davet gönderimi) kullanıcı başına sınırla daraltıldı. M1, F6 ile aynı konudur; F6 kararı onu da kapsar. Kalanlar:

| No | Bulgu | Seçenekler | Öneri | Değişiklik maliyeti |
|---|---|---|---|---|
| M2, M3, M4, M9 (düşük) | KVKK silme onayı yalnızca seçilen kaydı anonimleştirir. Kalanlar: aynı ziyaretçinin diğer ziyaret kayıtları (M2), ziyaretçi adının ev sahibi bildirimlerinde ve ev sahibinin erişim dökümünde kalması (M3), çalışan adının ve izin türünün başkalarına giden bildirimlerde kalması (M4), çalışanın kendi kayıtlarındaki serbest metin alanları (M9) | (a) Silmede aynı e-posta ya da telefona sahip bütün ziyaretçi kayıtlarını anonimleştirmek ya da resepsiyona eşleşen kayıtları seçtirmek; (b) bildirim metinlerine ad yazmamak, kayda bağlantı vermek; ya da bildirime kişi referansı ekleyip silmede bu bildirimleri silmek; (c) erişim dökümünden bildirim metinlerini çıkarmak; (d) silmede serbest metin alanlarını boşaltmak ya da bunların bilerek kaldığını gerekçesiyle yazmak | Kapsam K24 ve danışman görüşüyle birlikte belirlenmeli. (a), (c) ve (d) kodla yapılabilir; (b) için bildirim metinlerinin değişmesi ya da şema gerekir | (a), (c), (d): kod; (b): kod ya da kod ve şema. **Uygulandı** (PR #181): (a) e-posta ya da telefonla; (b) bildirimlere ad ve izin türü yazılmıyor, şema değişmedi; (d) serbest metin alanları boşaltılıyor. (c) gerekmedi: yeni bildirimlerde başkasının adı yok. Kapsamın hukuken yeterliliği K24 ile danışmana |
| M5 (düşük, kalan kısım) | Davet gönderimi kullanıcı başına 15 dakikada 30 istekle sınırlandı; aynı davetin kaç kez yeniden gönderilebileceğine ve günlük toplama sınır yok | Davet başına yeniden gönderme üst sınırı (örneğin 5); kullanıcı başına günlük davet sınırı | İkisi de yapılabilir; değerler ekip kararı. **Uygulandı** (PR #181): yeniden gönderme 5, günlük 100; ikisi de ayarlanabilir | Kod |
| M6 (düşük) | Bir çalışanın açabileceği etkin rezervasyon sayısına üst sınır yok; tek kişi bütün odaları 30 gün kapatabilir | Kullanıcı başına etkin ya da gelecekteki rezervasyon sınırı (sayı ya da günlük saat) | Sınır konması; değer ekip kararı. **Uygulandı** (PR #181): 10 etkin rezervasyon, ayarlanabilir | Kod |

## 5. Ekibin yapacakları

- [ ] K8–K24 için karar: PR #181'in incelenip onaylanması (onay, önerilerin kabulüdür). Değişen her karar için ayrı issue
- [ ] K23, K24, KVKK aydınlatma metni ve İSG bilgilendirmesi için yetkili danışman görüşü (bekliyor; danışman gerekir)
- [x] Performans hedefi konmama gerekçesi SRS §9 madde 7'ye §3'teki taslakla yazıldı (PR #181)
- [x] Güvenlik taraması bulguları için öneriler uygulandı ya da gerekçesiyle ertelendi (§4; F3 belirteç reddi ve F6 şema/iPhone nedeniyle ertelendi)
- [x] SRS §9 ve API sözleşmesi §23'teki "ekip onayı bekliyor" ifadeleri güncellendi (PR #181)
