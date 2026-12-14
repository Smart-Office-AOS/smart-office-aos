# Güvenlik testleri (Hafta 8, H8-6)

Bu belge [#157](https://github.com/Smart-Office-AOS/smart-office-aos/issues/157) kapsamında eklenen güvenlik testlerini, sahiplik (IDOR) kapsamının tamamını ve bulunup düzeltilen açıkları toplar. Var olan testler tekrar yazılmadı; tabloda var olan test dosyası gösterilir.

Testler yerelde `DATABASE_URL=…/smart_office_test npx jest -c jest.integration.config.js --runInBand` ile çalışır (PostgreSQL 16). Sonuç (H8-6 sonunda): birim 400/400, entegrasyon 219/219 (Hafta 8 öncesi 193). Hafta 8 sonundaki sayılar [Hafta 8 test raporunda](hafta8-test-raporu.md).

## 1. Bulunan ve düzeltilen açıklar

| # | Açık | Etki | Düzeltme | Test |
|---|---|---|---|---|
| B1 | Pasife alınan ya da silinen kullanıcının erişim belirteci süresi dolana kadar (en çok 15 dk) çalışıyordu. Yalnızca yenileme oturumları kapatılıyordu. AUTH-10'a aykırı. | Pasife alınan çalışan 15 dakika boyunca API'yi kullanabilir. | `authenticateToken` artık belirtecin sahibinin hesabını her istekte birincil anahtarla okuyor (`src/services/accountStatus.js`); aktif değilse `401`. | `securityEdges.int.test.js` (pasif ve silinmiş kullanıcı), `authMiddleware.test.js` (pasif, veritabanı hatası) |
| B2 | Ev sahibinin daveti iptal etmesiyle resepsiyonun aynı anda QR okutması PostgreSQL deadlock'ına (40P01) düşüyordu; istek `500 Sunucu hatası` alıyordu. İptal önce ziyareti sonra QR tokenlarını, giriş önce tokeni sonra ziyareti kilitliyordu. Veri tutarlı kalıyordu, yanıt yanlıştı. | Kullanıcı nedeni belirsiz bir sunucu hatası görür; istemci yeniden denemez. | `visitService.cancelVisit` tokenları ziyaretten önce güncelliyor: kilit sırası girişle aynı. Yarışı kaybeden istek artık `409` alıyor. | `reception.int.test.js` › iptal ile okutmanın yarışı (20 deneme) |

## 2. Eşzamanlılık

| Vaka | Durum | Test | Kırmızı kanıtı (geçici bozma → sonuç) |
|---|---|---|---|
| Aynı e-posta doğrulama bağlantısının eşzamanlı 5 kullanımı | Eklendi | `emailVerification.int.test.js` | Koşullu `updateMany` yerine "oku, sonra güncelle" → 5 isteğin 5'i de 200 |
| Mesai düzeltme talebine eşzamanlı onay, ret, onay | Eklendi | `attendance.int.test.js` | `updateMany` koşulundan `status: 'PENDING'` kaldırıldı → 3 isteğin 3'ü de 200 (3 çalıştırmada 3'ünde) |
| Kargonun eşzamanlı üç teslimi | Vardı | `parcels.int.test.js` › eşzamanlı iki teslimden yalnızca biri başarılı olur | Tekrar yazılmadı |
| Aynı davetin eşzamanlı iptali ve okutulması | Eklendi, açık bulundu (B2) | `reception.int.test.js` | Düzeltmeden önce ilk denemede `500` (deadlock); düzeltmeden sonra 3 çalıştırmada 60 denemenin hepsi tutarlı |

## 3. Belirteç, istek kaynağı ve hız sınırı

| Vaka | Test | Kırmızı kanıtı |
|---|---|---|
| Süresi dolmuş JWT → 401 | `securityEdges.int.test.js` | `jwt.verify` yerine `jwt.decode` → 200 |
| İmzası bozulmuş JWT → 401 | aynı | aynı bozma → 200 |
| Gövdesi değiştirilmiş (rol ADMIN yapılmış) JWT → 401 | aynı | aynı bozma → 200 |
| Başka anahtarla imzalanmış JWT → 401 | aynı | aynı bozma → 200 |
| İmzasız (`alg: none`) JWT → 401 | aynı | aynı bozma → 200 |
| Pasife alınan kullanıcının geçerli belirteci → 401 | aynı | Düzeltmeden önce 200 (B1) |
| Silinmiş kullanıcının belirteci → 401 | aynı | Düzeltmeden önce 200 (B1) |
| Çıkıştan sonra aynı yenileme çerezi → 401 | aynı | Çıkışta oturum kapatılmadı → 200 |
| Listede olmayan `Origin` ile yenileme → 403, çerez tüketilmez | aynı | `csrfProtection` kaldırıldı → 200 |
| Listede olmayan `Origin` ile çıkış → 403, oturum açık kalır | aynı | aynı bozma → 200 |
| Giriş: 3 başarısız denemeden sonra 429 (sınır testte 3) | `rateLimits.int.test.js` | Giriş ucundan limiter kaldırıldı → 200 |
| Doğrulama/sıfırlama bağlantısı ucu: ortak sınır aşılınca 429 + `Retry-After` | aynı | Sıfırlama ucundan limiter kaldırıldı → 400 |
| Parola sıfırlama isteği 429 | `passwordReset.int.test.js` (vardı) | — |
| Kiosk cihaz başına 429 | `kioskDevice.int.test.js` (vardı) | — |
| Origin yokken yenileme 403, yanlış Origin ile çıkış 403 (mock'lu) | `allowedOrigins.test.js` (vardı) | — |

## 4. Girdi

| Vaka | Test | Kırmızı kanıtı |
|---|---|---|
| 6 liste ucunda `page=0`, `page=-1`, `limit=0`, `limit=-5`, `limit=100000`, `page=abc`, `limit=1.5` → 400; `page=2^53-1` → 500 değil | `securityEdges.int.test.js` | `/api/users` şemasında sınırlar kaldırıldı → 200 |
| Aşırı uzun alanlar (20 000 karakter) 400/401/413; 200 KB gövde 413 | aynı | Departman adı şemasında sınır kaldırıldı → 201 |
| QR belirtecinde değiştirilmiş, kısaltılmış, uzatılmış, büyük harfli, NUL ve Türkçe karakterli varyantlar 4xx; ziyaret değişmez, asıl kod hâlâ kullanılabilir | aynı | Gizli değer karşılaştırması her zaman "eşit" yapıldı → 200 |

## 5. Sahiplik (IDOR) kapsamı

Rol düzeyindeki erişim (oturumsuz 401, yanlış rol 403) bütün uç noktalar için `routeAccess.int.test.js` ile doğrulanır. Aşağıdaki tablo kimlikle (`/:id`) erişilen ve rol yanında **kayıt sahipliği ya da departman kapsamı** gerektiren uç noktaları listeler. Beklenen yanıt varlık sızdırmayan `404`'tür (SEC-02).

| Modül | Uç nokta | Kural | Test dosyası › test |
|---|---|---|---|
| Ziyaret | `GET /api/visits/:id` | Ev sahibi, departman yöneticisi (kendi departmanı), resepsiyon, ADMIN | `visitAccess.int.test.js` › Çalışan başka çalışanın davetini okuyamamalı, iptal edememeli, yeniden gönderememeli |
| Ziyaret | `POST /api/visits/:id/cancel` | aynı | aynı test |
| Ziyaret | `POST /api/visits/:id/resend` | aynı | aynı test |
| Ziyaret | Liste ve arama | Departman yöneticisinin araması kapsamı aşmaz | `visitAccess.int.test.js` › EMPLOYEE rolü de olan yönetici departmanının ziyaretlerini görür |
| Devam | `POST /api/attendance/:id/corrections` | Yalnızca kaydın sahibi | `attendance.int.test.js` › başkasının kaydı için talep 404 |
| Devam | `POST /api/attendance/corrections/:id/decision` | Talep sahibinin departman yöneticisi; yöneticinin talebi yalnızca ADMIN | `attendance.int.test.js` › başka departmanın talebi yönetici için 404; yönetici kendi talebini onaylayamaz |
| Devam | `GET /api/attendance/me`, departman listesi | Kendi kaydı; yönetici kendi departmanı | `attendance.int.test.js` › çalışan yalnızca kendi kayıtlarını görür; yönetici yalnızca kendi departmanını görür |
| İzin | `POST /api/leave-requests/:id/decision` | Departman yöneticisi; kendi talebi değil | `leave.int.test.js` › yönetici başka departmanın talebini göremez ve karar veremez (404); LEA-03 |
| İzin | `POST /api/leave-requests/:id/cancel` | Yalnızca talep sahibi | `leave.int.test.js` › başkasının talebini iptal edemez |
| Bildirim | `POST /api/notifications/:id/read` | Yalnızca alıcı | `notifications.int.test.js` › okundu işaretleme; başkasının bildirimi 404 |
| Rezervasyon | `POST /api/reservations/:id/cancel` | Sahibi ya da ADMIN | `reservations.int.test.js` › iptal: başkası 404 (IDOR) |
| Rezervasyon | `POST /api/reservations/:id/check-in` | Yalnızca sahibi | `reservations.int.test.js` › check-in (başkasının isteği reddedilir) |
| Rezervasyon | `GET /api/reservations/:id/ics` | Yalnızca sahibi | `reservations.int.test.js` › RES-05: .ics dosyası sahibine iner, başkasına 404 |
| Kargo | Liste | Çalışan yalnızca kendi kargoları | `parcels.int.test.js` › PRC-05 |
| KVKK | `GET /api/data-requests/:id` | Talep sahibi ya da talebi açan; ADMIN | `dataRequests.int.test.js` › Çalışan kendisi için erişim talebi açmalı (başkası 404) |
| KVKK | `GET /api/data-requests/:id/export` | Talep sahibi; ADMIN | aynı test (başkası 404) |
| Rapor | `GET /api/reports/summary?departmentId=` | Yönetici yalnızca kendi departmanı | `reports.int.test.js` › ADMIN departman filtresi (yöneticinin başka departmanı 404) |
| Rapor | `GET /api/reports/:type/export?departmentId=` | aynı | `reports.int.test.js` › yönetici başka departman için dışa aktarma isteyemez (**H8-6'da eklendi**; kapsam kontrolü kaldırılınca 200) |
| Departman | `GET /api/departments/:id` | ADMIN; departman yöneticisi yalnızca yönettiği departman | `departmentService.test.js` › DEPT_MANAGER yönettiği departmanı görebilmeli; başka departman 404 (servis düzeyinde, rol kapsamı `routeAccess.int.test.js`) |
| Acil durum | `PATCH /api/emergencies/:id/people/:personId` | Kişi o olayın listesinde olmalı | `emergency.int.test.js` › başka (kapanmış) olaydaki kişinin kimliği açık olayda kullanılamaz (**H8-6'da eklendi**; olay şartı kaldırılınca 200) |

Yalnızca rol gerektiren (sahiplik kavramı olmayan) kimlikli uçlar: `users/:id*` ve `departments/:id` değiştirme uçları (ADMIN), `resources/:id` değiştirme (ADMIN), `parcels/:id/*` ve `attendance/:id/review` (resepsiyon, ADMIN), `emergencies/:id`, `/end`, `/report` (rol tablosuna göre), `data-requests/:id/decide` (ADMIN). Bunların rol kapsamı `routeAccess.int.test.js` ile doğrulanır.

## 6. Bilinen sınırlar

- **Rol değişikliği:** Hafta 8'de roller erişim belirtecinden okunuyordu; kaldırılan rol en çok 15 dakika çalışıyordu. Hafta 9'da (H9-8, [#172](https://github.com/Smart-Office-AOS/smart-office-aos/issues/172)) roller de hesap durumuyla aynı sorguda her istekte veritabanından okunur hâle geldi; değişiklik hemen etkilidir (`securityEdges.int.test.js`: rol kaldırma, rol ekleme, belirteçte olup veritabanında olmayan rol).
- **Her istekte bir sorgu:** B1 düzeltmesi korumalı her istekte kullanıcı tablosuna birincil anahtarla bir sorgu ekler. [Yük testi](yuk-testi.md) sonuçları bu sorguyu içerir. H9-8'de sorgu, rolleri de getiren tek bir birleştirme (JOIN) sorgusuna dönüştü (`user_roles` ve `roles` birincil anahtarları üzerinden); yük testi bu sürümle yeniden çalıştırılmadı.
- **Claude Security taraması:** taramanın bu oturumda çalışması için gereken Workflow aracı yoktu; otomatik tarama yapılmadı. Bu belgedeki bulgular el ile yazılan testlerden çıktı. Tarama sonradan çalıştırıldı; sonuçları [Güvenlik ve gizlilik §13](../guvenlik-ve-gizlilik.md#13-otomatik-güvenlik-taraması) bölümündedir.
