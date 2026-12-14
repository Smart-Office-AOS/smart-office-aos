# Smart Office (AOS) – API Sözleşmesi

**Sürüm:** 0.9 (Hafta 9, OpenAPI ile karşılaştırıldı)  
**Kapsam:** Kimlik doğrulama, parola sıfırlama ve e-posta doğrulama, kullanıcı, departman, audit log, ziyaret/davet, QR, resepsiyon, kiosk, devam, izin, bildirim, kargo, rezervasyon, dashboard ve raporlar, acil durum, KVKK talepleri ve saklama  
**İlgili belgeler:** [`docs/rol-yetki-matrisi.md`](../rol-yetki-matrisi.md), [`docs/kurulum.md`](../kurulum.md), [`docs/api/openapi.yaml`](openapi.yaml) (aynı uçların OpenAPI 3.1 karşılığı)

> Bu belge `backend/src/routes` ve `backend/src/services` altındaki **çalışan kodu** anlatır. Kod değişirse belge aynı PR'da güncellenir. Henüz yazılmamış uç noktalar en sondaki [24. bölümde](#24-henüz-uygulanmayanlar) ayrıca listelenmiştir; frontend bunları kullanmamalıdır.

---

## 1. Genel kurallar

### 1.1 Temel adres

| Ortam | Adres |
|---|---|
| Frontend içinden (Vite proxy) | `/api` (`frontend/src/api/config.js` → `API_BASE`) |
| Doğrudan backend | `http://localhost:3000/api` |

Vite, `/api` ile başlayan istekleri `http://localhost:3000`'e iletir (`frontend/vite.config.js`). Frontend her zaman `API_BASE` kullanır, adres yazmaz.

`GET /health` oturum gerektirmez ve `{ "status": "ok" }` döner; Docker sağlık kontrolü bunu kullanır.

Uçların makine tarafından okunabilir listesi, istek ve yanıt şemaları [`openapi.yaml`](openapi.yaml) dosyasındadır. `openapi.yaml` ilk kez test yanıtlarından üretildi, bundan sonra elle güncellenir. `backend/tests/openapi.test.js` o dosyadaki uç listesini uygulamanınkiyle, rolleri (`x-roles`) yetki taramasının beklenen tablosuyla karşılaştırır; yeni bir uç eklenince bu belge ve `openapi.yaml` aynı PR'da güncellenir.

### 1.2 İstek ve yanıt

- Gövdeler JSON: `Content-Type: application/json`.
- Tarihler ISO 8601. Sunucu UTC saklar ve döner; arayüz `Europe/Istanbul` saatine çevirir.
- Kimlikler UUID string'dir. **UUID biçiminde olmayan bir `:id` her zaman `404` döner** (kaydın varlığı tahmin edilemesin diye).
- Çoğu gövde şeması **strict**'tir: bilinmeyen bir alan gönderilirse `400`.
- İstemcinin gönderdiği rol, sahiplik ya da `hostId` yetki kanıtı sayılmaz. Örnek: davet oluştururken ev sahibi her zaman giriş yapan kullanıcıdır.

### 1.3 Başarılı yanıt biçimi

Tek kayıt:

```json
{ "data": { "id": "…" } }
```

Bazı uç noktalar `data`'nın yanında kullanıcıya gösterilebilecek bir `message` da döner. Resepsiyon, kiosk, devam, izin, bildirim, kargo, oda/masa, rezervasyon, rapor, acil durum ve KVKK uç noktaları ayrıca `"success": true` ekler (istisna: `GET /data-requests/:id/export` dökümün kendisini döner). Kullanıcı, departman, ziyaret ve audit uç noktalarında bu alan yoktur (istisna: `POST /users/:id/resend-verification`). Kimlik doğrulamada `forgot-password`, `reset-password` ve `verify-email` ekler; `login`, `refresh` ve `logout` eklemez. Resepsiyon uç noktaları kaydı `data.visit` / `data.visits` / `data.hosts` altında verir. İstemci başarıyı `success` alanına değil HTTP durumuna göre anlamalıdır.

Liste (sayfalı):

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

`page` 1'den başlar. `limit` varsayılanı 20, üst sınırı 100'dür.

Liste (sayfasız, sabit sınırlı; H9-8, #172): aşağıdaki uçlar sayfalama yapmaz, en fazla `limit` kayıt döner. Sınırı aşan kayıt varsa liste kesilir ve `truncated: true` olur; arayüz bu durumda listenin eksik olduğunu gösterir.

```json
{ "success": true, "data": [], "truncated": false, "limit": 200 }
```

| Uç nokta | `limit` | Sıra (kesilen kayıtlar sondadır) |
|---|---|---|
| `GET /leave-requests/me` | 200 | En yeni başlangıç önce |
| `GET /leave-requests` | 500 | Durum, sonra başlangıç |
| `GET /reservations/me` | 200 | Yaklaşanlar: en yakın önce; geçmiş: en yeni önce |
| `GET /reservations` | 500 | Başlangıç |
| `GET /attendance/reviews` | 200 | En eski giriş önce |
| `GET /attendance/corrections/me` | 100 | En yeni önce |
| `GET /attendance/corrections` | 200 | En yeni önce |
| `GET /parcels/me` | 200 | Son 200 kargo; içinde bekleyenler önce |
| `GET /parcels` | 500 | En yeni gelen önce |
| `GET /data-requests/me` | 100 | En yeni önce |

### 1.4 Kimlik doğrulama başlığı

Korumalı her istekte:

```http
Authorization: Bearer <accessToken>
```

---

## 2. Hata yanıtları

### 2.1 Biçim (K5)

```json
{ "success": false, "message": "QR kodunun süresi dolmuş.", "code": "QR_EXPIRED" }
```

- **`message`** her zaman vardır, Türkçedir ve kullanıcıya gösterilebilir.
- **`code`** yalnızca iş kuralı hatalarında gelir. **Ekranlar mesaj metnine değil `code`'a göre karar verir** (ör. `frontend/src/pages/reception/scanOutcomes.js`).
- `500` yanıtlarında `code` ve iç hata ayrıntısı gönderilmez; mesaj her zaman "Sunucu hatası oluştu." olur.
- Şema doğrulamasında kalan istekler yalnızca `{ "message": "Geçersiz istek." }` döner. Resepsiyon uç noktaları bunun yerine `{ "success": false, "code": "VALIDATION_ERROR", "message": "…", "errors": { … } }` döner; `errors` Zod'un alan bazlı çıktısıdır.

### 2.2 HTTP durumları

| HTTP | Ne zaman |
|---:|---|
| 400 | Gövde ya da sorgu geçersiz; iş kuralına aykırı girdi (ör. geçmiş tarih) |
| 401 | Token yok, geçersiz ya da süresi dolmuş; token sahibinin hesabı pasif ya da silinmiş (her istekte veritabanından bakılır, AUTH-10); yanlış e-posta/parola |
| 403 | Kimlik doğrulandı ama rol yetmiyor; CSRF kontrolünden geçmeyen istek |
| 404 | Kayıt yok **ya da kullanıcının görme yetkisi yok** (başkasının ziyareti 403 değil 404 döner) |
| 409 | Durum çakışması: geçersiz sıra, kullanılmış QR, yinelenen kayıt, son ADMIN koruması, eşzamanlı işlem çakışması |
| 422 | QR doğrulanamadı (biçim, süre, iptal) |
| 429 | Çok fazla giriş denemesi, hesap kilitli ya da hesap bağlantısı uçlarında IP sınırı (`Retry-After` başlığı ile) |
| 500 | Beklenmeyen sunucu hatası |

### 2.3 Hata kodları

**QR tarama ve ziyaret durumu** (resepsiyon ekranı bu 6 kodu ayrı ayrı gösterir):

| `code` | HTTP | Anlamı | Tarama logu (`qr_scan_logs.result`) |
|---|---:|---|---|
| `QR_INVALID` | 422 | Biçim bozuk, sır yanlış, token yok ya da QR seçilen işlem türüyle (giriş/çıkış) eşleşmiyor | `REJECTED_INVALID` |
| `QR_NOT_YET_VALID` | 422 | Geçerlilik penceresi henüz başlamadı | `REJECTED_NOT_YET_VALID` |
| `QR_EXPIRED` | 422 | Geçerlilik penceresi bitti | `REJECTED_EXPIRED` |
| `QR_REVOKED` | 422 | Ziyaret iptal edildi ya da davet yeniden gönderildi | `REJECTED_REVOKED` |
| `QR_USED` | 409 | Bu QR daha önce okutuldu | `REJECTED_USED` |
| `INVALID_STATE` | 409 | Ziyaretin durumu bu işleme izin vermiyor (ör. girişsiz çıkış, ikinci giriş, iptal edilmiş ziyarette işlem) | `REJECTED_INVALID_STATE` |

Kontrol sırası: biçim/sır → tür eşleşmesi → iptal → kullanılmış → henüz geçerli değil → süresi dolmuş → ziyaret durumu. Her red, ret nedeniyle birlikte tarama loguna yazılır; QR değeri ya da sırrı loglanmaz.

**Ziyaret ve resepsiyon:**

| `code` | HTTP | Anlamı |
|---|---:|---|
| `VISIT_NOT_FOUND` | 404 | Ziyaret yok ya da kullanıcının kapsamında değil |
| `INVALID_SCHEDULE` | 400 | Başlangıç/bitiş geçmişte ya da bitiş başlangıçtan önce |
| `INVALID_HOST` | 400 | Ev sahibi bulunamadı ya da aktif değil |
| `INVALID_VISIT` | 400 | Zorunlu davet alanı eksik |
| `VISITOR_NAME_REQUIRED`, `HOST_REQUIRED`, `PURPOSE_REQUIRED` | 400 | Davetsiz kayıtta zorunlu alan eksik |
| `MANUAL_REASON_REQUIRED` | 400 | Manuel işlem gerekçesi 10 karakterden kısa |
| `TRANSACTION_CONFLICT` | 409 | Eşzamanlı işlem 3 denemede sonuçlanmadı; istemci tekrar deneyebilir |
| `VALIDATION_ERROR` | 400 | Resepsiyon uç noktasında şema hatası |

**Kiosk, devam, izin ve bildirim (Hafta 4):**

| `code` | HTTP | Anlamı |
|---|---:|---|
| `KIOSK_UNAUTHORIZED` | 401 | Kiosk anahtarı yok, yanlış ya da cihaz pasif |
| `RATE_LIMITED` | 429 | Kiosk cihazı dakikalık istek sınırını aştı (`Retry-After`) |
| `CONSENT_REQUIRED` | 400 | KVKK ve İSG onayları gönderilmedi |
| `NOTICE_OUTDATED` | 409 | Onaylanan metin sürümü artık güncel değil |
| `NOTICE_MISSING` | 503 | Bilgilendirme metinleri yüklenmemiş |
| `INVITATION_NOT_FOUND` | 404 | Kiosk davet sorgusu: her red nedeni için aynı yanıt |
| `ATTENDANCE_QR_INVALID` | 422 | Devam QR'ı bozuk ya da imzası geçersiz |
| `ATTENDANCE_QR_EXPIRED` | 422 | Devam QR'ının süresi doldu |
| `ALREADY_CHECKED_IN` | 409 | Girişten sonraki 60 sn içinde ikinci tarama |
| `ATTENDANCE_NOT_FOUND`, `REVIEW_NOT_FOUND`, `CORRECTION_NOT_FOUND`, `LEAVE_NOT_FOUND`, `NOTIFICATION_NOT_FOUND` | 404 | Kayıt yok ya da kullanıcının kapsamında değil |
| `CORRECTION_PENDING` | 409 | Aynı kayıt için bekleyen düzeltme talebi var |
| `CHECK_OUT_REQUIRED` | 400 | Çıkışı kaydedilmiş bir kayıtta düzeltmenin çıkış saati boş bırakılamaz |
| `CORRECTION_OUTDATED` | 409 | Kayıt talepten sonra değişti; istenen giriş, kayıttaki çıkıştan sonra kalıyor |
| `FUTURE_TIME` | 400 | Düzeltmede ileri bir saat |
| `INVALID_RANGE`, `RANGE_TOO_LONG`, `PAST_DATE` | 400 | Tarih aralığı hatası |
| `LEAVE_OVERLAP` | 409 | Bekleyen ya da onaylı izinle çakışma |
| `NOT_CANCELLABLE` | 409 | Yalnızca bekleyen talep iptal edilebilir |
| `SELF_APPROVAL_FORBIDDEN` | 403 | Kendi talebine / kaydına karar verilemez |
| `ADMIN_APPROVAL_REQUIRED` | 403 | Yönetici talebine yalnızca `ADMIN` karar verir |
| `ALREADY_DECIDED` | 409 | Talep hakkında zaten karar verilmiş |

**Kargo ve rezervasyon (Hafta 5):**

| `code` | HTTP | Anlamı |
|---|---:|---|
| `PARCEL_NOT_FOUND`, `RESOURCE_NOT_FOUND`, `RESERVATION_NOT_FOUND` | 404 | Kayıt yok ya da kullanıcının kapsamında değil (başkasının rezervasyonu da 404) |
| `INVALID_RECIPIENT` | 400 | Kargo alıcısı yok ya da aktif değil |
| `FUTURE_ARRIVAL`, `FUTURE_DELIVERY` | 400 | Geliş / teslim zamanı ileri tarihli |
| `DELIVERY_BEFORE_ARRIVAL` | 400 | Elle girilen teslim zamanı kargonun geliş zamanından önce |
| `PARCEL_NOT_WAITING` | 409 | Kargo artık beklemede değil (teslim, iade ya da iptal edilmiş) |
| `RESOURCE_NAME_TAKEN` | 409 | Aynı adla oda/masa var |
| `RESOURCE_UNAVAILABLE` | 409 | Oda/masa bakımda ya da kullanım dışı; rezervasyon alınmaz (K15) |
| `RESERVATION_CONFLICT` | 409 | Aynı kaynakta çakışan etkin rezervasyon var (eşzamanlı isteklerde de) |
| `RESERVATION_LIMIT_REACHED` | 409 | Kullanıcının etkin rezervasyon sınırı dolu (15.1) |
| `INVALID_RANGE`, `PAST_TIME`, `DURATION_TOO_SHORT`, `DURATION_TOO_LONG`, `TOO_FAR_AHEAD` | 400 | Rezervasyon zaman kuralı (15.1) |
| `NOT_CANCELLABLE` | 409 | Rezervasyon bitmiş ya da zaten iptal edilmiş |
| `NOT_ACTIVE`, `CHECK_IN_NOT_OPEN` | 409 | Kullanım onayı verilemez: iptal edilmiş ya da onay penceresi dışında |

**Dashboard ve raporlar (Hafta 6):**

| `code` | HTTP | Anlamı |
|---|---:|---|
| `FORBIDDEN` | 403 | Rolün rapor kapsamı yok (çalışan) ya da istenen rapor türü rolün kapsamında değil (16.2) |
| `REPORT_NOT_FOUND` | 404 | Bilinmeyen rapor türü (`visits`, `attendance`, `parcels`, `reservations` dışında) |
| `DEPARTMENT_NOT_FOUND` | 404 | Departman yok ya da yöneticinin kendi departmanı değil |
| `INVALID_RANGE` | 400 | Başlangıç tarihi bitişten sonra |
| `RANGE_TOO_LONG` | 400 | Aralık 92 günden uzun (K17) |
| `EXPORT_TOO_LARGE` | 400 | Dışa aktarılacak satır sayısı 5000'i aşıyor (K17); dosya üretilmez |
| `VALIDATION_ERROR` | 400 | Tarih `YYYY-AA-GG` değil, departman uuid değil ya da biçim `xlsx`/`pdf` değil |

**Acil durum, hesap bağlantıları ve KVKK (Hafta 7):**

| `code` | HTTP | Anlamı |
|---|---:|---|
| `EMERGENCY_NOT_FOUND`, `EMERGENCY_PERSON_NOT_FOUND` | 404 | Olay ya da olaydaki kişi yok |
| `EMERGENCY_ALREADY_ACTIVE` | 409 | Açık bir acil durum zaten var; aynı anda yalnızca bir olay (K20) |
| `EMERGENCY_NOT_ACTIVE` | 409 | Olay sonlandırılmış; işaretleme ve ikinci sonlandırma yapılamaz |
| `EMAIL_NOT_VERIFIED` | 403 | Parola doğru ama e-posta doğrulanmamış; oturum açılmaz (K22) |
| `TOKEN_INVALID` | 400 | Sıfırlama/doğrulama bağlantısı geçersiz, kullanılmış, süresi dolmuş ya da hesabın e-postası sonradan değişmiş. Ayrıntı verilmez |
| `RATE_LIMITED` | 429 | Hesap bağlantısı uçlarında IP sınırı (`Retry-After`) |
| `EMAIL_ALREADY_VERIFIED`, `USER_INACTIVE` | 409 | Doğrulama bağlantısı yeniden gönderilemez |
| `USER_NOT_FOUND` | 404 | Doğrulama bağlantısı gönderilecek kullanıcı yok |
| `DATA_REQUEST_NOT_FOUND`, `VISITOR_NOT_FOUND` | 404 | KVKK talebi ya da ziyaretçi yok; başkasının talebi de 404 |
| `DATA_REQUEST_DUPLICATE` | 409 | Aynı kişi için aynı türde bekleyen talep var |
| `DATA_REQUEST_ALREADY_DECIDED` | 409 | Talebe zaten karar verilmiş (eşzamanlı ikinci karar da) |
| `NOTE_REQUIRED` | 400 | Retde ya da düzeltme onayında not yazılmadı |
| `VISITOR_ANONYMIZED` | 409 | Ziyaretçinin verisi zaten anonimleştirilmiş; yeni talep açılamaz |
| `VISITOR_HAS_OPEN_VISIT` | 409 | Planlı ya da süren ziyareti olan ziyaretçi silinemez |
| `USER_STILL_ACTIVE` | 409 | Çalışan silme talebi: hesap önce pasife alınmalı |
| `EXPORT_NOT_AVAILABLE` | 409 | Döküm yalnızca onaylanmış erişim talebinde alınır |

Kullanıcı ve departman hataları ile giriş/yenileme hataları şimdilik yalnızca `message` döner (`code` yok); ekranlar HTTP durumuna göre davranır. İstisna: `EMAIL_NOT_VERIFIED` ve hesap bağlantısı uçları (3.7, 3.8) `code` döner.

---

## 3. Kimlik doğrulama ve oturum

### 3.1 Token yaklaşımı

- **Access token:** JWT, ömrü 15 dakika. Frontend yalnızca bellekte tutar; `localStorage`/`sessionStorage`'a yazmaz.
- **Refresh token:** `refreshToken` adlı cookie. `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, üretimde `Secure`. Ömrü 7 gün; her yenilemede değişir (rotation).
- Yetki kontrolünde roller access token'dan değil, her istekte veritabanından okunur; rol değişikliği hemen etkilidir (H9-8, #172). Token'daki `roles` alanı yalnızca bilgi amaçlıdır. Arayüzdeki menü, kullanıcı bilgisi yeniden alınana kadar (sayfa yenilemesi ya da yeniden giriş) eski rollere göre görünebilir; API ise her istekte yeni rolleri uygular.

### 3.2 CSRF ve `Origin` başlığı

Cookie kullanan iki uç nokta — `POST /auth/refresh` ve `POST /auth/logout` — **`Origin` başlığını zorunlu tutar**.

- İzinli adres listesi `ALLOWED_ORIGINS` ortam değişkeninden okunur (virgülle ayrılmış, sonda `/` olmadan; `backend/src/config/origins.js`). Boşsa yalnızca `http://localhost:5173` kabul edilir (#86).
- `Origin` yoksa ya da listede değilse: `403 { "message": "CSRF koruması: Bu isteğe izin verilmiyor." }`.
- Tarayıcı bu başlığı kendisi ekler; frontend'in yapması gereken tek şey `credentials: 'include'` kullanmaktır.
- **Dikkat:** Uygulamayı `http://127.0.0.1:5173` adresinden açarsanız yenileme ve çıkış 403 alır. Her zaman `localhost` kullanın.
- CORS da aynı listeyi kullanır (`backend/src/app.js`). Postman/curl ile denerken `Origin: http://localhost:5173` başlığını elle ekleyin.
- Üretimde gerçek frontend adresi `ALLOWED_ORIGINS`'e yazılmalıdır, ör. `ALLOWED_ORIGINS=https://ofis.example.com`.

### 3.3 `POST /auth/login`

**Erişim:** Herkese açık. IP başına 15 dakikada 20 başarısız deneme sınırı; ayrıca hesap kilidi.

İstek:

```json
{ "email": "calisan@smartoffice.test", "password": "…" }
```

Yanıt `200` (refresh token cookie olarak ayarlanır, gövdede yoktur):

```json
{
  "message": "Giriş başarılı.",
  "data": {
    "accessToken": "<jwt>",
    "user": {
      "id": "…",
      "email": "calisan@smartoffice.test",
      "firstName": "Ayşe",
      "lastName": "Çalışan",
      "roles": ["EMPLOYEE"],
      "department": "Bilgi Teknolojileri"
    }
  }
}
```

Hatalar:

| HTTP | Gövde | Ne zaman |
|---:|---|---|
| 400 | `{ "message": "Geçersiz e-posta veya şifre formatı." }` | Biçim hatalı |
| 401 | `{ "message": "E-posta veya şifre hatalı." }` | Yanlış bilgi (hangi alanın yanlış olduğu söylenmez) |
| 429 | `{ "message": "…", "retryAfterSeconds": 840 }` + `Retry-After` | Hesap kilitli: aynı e-posta ve IP için 15 dakika içinde 5 hatalı deneme ya da e-posta için bütün IP'lerden toplam 50 hatalı deneme (`LOGIN_ACCOUNT_MAX_FAILURES`) → 15 dakika kilit. Kilitliyken denemeler sayılmaz; son başarılı giriş ve son başarılı parola sıfırlamadan önceki hatalar sayılmaz. Aynı anda gelen denemelerde sınırı aşanların parolası denenmez |
| 403 | `{ "success": false, "code": "EMAIL_NOT_VERIFIED", "message": "…" }` | Parola doğru, e-posta doğrulanmamış (K22). Deneme hatalı sayılmaz, kilide eklenmez. Yanlış parolada bu yanıt dönmez |
| 429 | `{ "message": "Çok fazla giriş denemesi yaptınız. …" }` | IP sınırı aşıldı |

### 3.4 `POST /auth/refresh`

**Erişim:** Geçerli `refreshToken` cookie'si + izinli `Origin`.

Yanıt `200`: `{ "message": "Token yenilendi.", "data": { "accessToken": "<jwt>" } }` (cookie yenilenir).  
Geçersiz ya da süresi dolmuş oturum: `401`, cookie temizlenir.
Daha önce kullanılmış (döndürülmüş) bir refresh token tekrar gelirse token çalınmış sayılır ve kullanıcının bütün oturumları kapatılır. İstisna: token son 30 saniyede döndürüldüyse yalnızca bu istek `401` alır. Aynı tarayıcının iki sekmesi aynı anda yenileme yapabilir; istemci 300 ms sonra yeni çerezle bir kez daha dener.

### 3.5 `POST /auth/logout`

**Erişim:** İzinli `Origin`. Oturum varsa iptal edilir, cookie temizlenir.  
Yanıt `200`: `{ "message": "Çıkış başarılı." }`.

### 3.6 `GET /users/me`

Giriş yapan kullanıcının güncel bilgisi (rol ve departman veritabanından okunur).

Yanıt `200`: `{ "message": "…", "data": { "id", "email", "firstName", "lastName", "roles": [], "department": "Departman adı" | null } }`  
Kullanıcı pasife alınmışsa `401`.

### 3.7 Parola sıfırlama (K21)

**Erişim:** Herkese açık. IP başına 15 dakikada sınır (`FORGOT_PASSWORD_RATE_LIMIT`, varsayılan 10; yeni parola için `ACCOUNT_TOKEN_RATE_LIMIT`, varsayılan 20). Aşılınca `429 RATE_LIMITED` + `Retry-After`. Çerez kullanmadıkları için `Origin` kontrolü yoktur.

| Uç nokta | Gövde | Başarı |
|---|---|---|
| `POST /auth/forgot-password` | `{ "email" }` | `200 { success, message }`: hesap var olsun olmasın **aynı yanıt**, en az 300 ms. Biçim hatalı e-posta `400 VALIDATION_ERROR` |
| `POST /auth/reset-password` | `{ "token", "password" }` (8–128, kullanıcı oluşturmadaki kural) | `200 { success, message }`. Geçersiz bağlantı `400 TOKEN_INVALID` |

- Bağlantı `APP_URL/reset-password?token=…` biçimindedir; 30 dakika geçerli ve tek kullanımlıktır. Token rastgele 32 bayttır; veritabanında (`account_tokens`) yalnızca SHA-256 özeti tutulur, log ve denetim kaydına yazılmaz.
- Yeni istek hesabın kullanılmamış eski sıfırlama bağlantılarını geçersiz kılar. Hesap başına saatte en fazla 3 bağlantı üretilir; fazlası sessizce yok sayılır.
- Pasif ya da kayıtlı olmayan hesapta e-posta gitmez.
- Sıfırlama başarılı olunca kullanıcının **bütün oturumları kapanır** ve `PASSWORD_RESET` denetime yazılır (metadata: `revokedSessions`). Bağlantı e-postaya geldiği için e-posta doğrulanmış sayılır.
- Bağlantı verildikten sonra hesabın e-postası değiştiyse bağlantı reddedilir.

### 3.8 E-posta doğrulama (K22)

| Uç nokta | Erişim | Gövde | Başarı |
|---|---|---|---|
| `POST /auth/verify-email` | Herkese açık (IP sınırı 3.7'deki gibi) | `{ "token" }` | `200 { success, message }`; geçersiz bağlantı `400 TOKEN_INVALID` |
| `POST /users/:id/resend-verification` | `ADMIN` | – | `200 { success, message }`. Doğrulanmış hesap `409 EMAIL_ALREADY_VERIFIED`, pasif hesap `409 USER_INACTIVE` |

- `ADMIN` kullanıcı oluşturunca hesap doğrulanmamış başlar (`emailVerifiedAt: null`) ve `APP_URL/verify-email?token=…` bağlantısı e-postayla gider. Bağlantı 24 saat geçerli ve tek kullanımlıktır; yeniden gönderme öncekileri geçersiz kılar.
- E-posta adresi değişince doğrulama sıfırlanır ve yeni adrese bağlantı gider.
- Bağlantı gönderimi `VERIFICATION_SENT` (metadata: `reason` = `USER_CREATED` | `EMAIL_CHANGED` | `RESENT`), doğrulama `EMAIL_VERIFIED` olarak denetime yazılır.
- SMTP ayarlı değilse e-posta gitmez; bağlantı yalnızca `NODE_ENV=development` iken sunucu loguna yazılır.
- Hafta 7'den önce açılmış hesaplar ve seed hesapları doğrulanmış sayılır (migration `emailVerifiedAt = createdAt` yazar).

---

## 4. Kullanıcı yönetimi

**Erişim:** `/users/me` dışındaki bütün uç noktalar yalnızca `ADMIN`.

Kullanıcı nesnesi (parola özeti hiçbir yanıtta dönmez):

```json
{
  "id": "…",
  "email": "calisan@smartoffice.test",
  "firstName": "Ayşe",
  "lastName": "Çalışan",
  "phone": null,
  "status": "ACTIVE",
  "emailVerifiedAt": "…",
  "roles": ["EMPLOYEE"],
  "department": { "id": "…", "name": "Bilgi Teknolojileri" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

Roller: `ADMIN`, `RECEPTION`, `DEPT_MANAGER`, `EMPLOYEE`. Durumlar: `ACTIVE`, `INACTIVE`.

| Uç nokta | Gövde / sorgu | Başarı | Notlar |
|---|---|---|---|
| `GET /users` | `page`, `limit`, `search`, `status` | `200` liste | `search` ad, soyad ve e-postada arar |
| `GET /users/:id` | – | `200 { data }` | |
| `POST /users` | `email`, `password` (8–128), `firstName`, `lastName`, `roles` (en az 1), isteğe bağlı `phone`, `departmentId` | `201 { data }` | Aynı e-posta: `409` |
| `PATCH /users/:id` | `email`, `firstName`, `lastName`, `phone`, `departmentId` (en az biri) | `200 { data }` | Rol, durum ve parola buradan değişmez; gönderilirse `400`. E-posta değişirse doğrulama sıfırlanır (3.8) |
| `PATCH /users/:id/status` | `{ "status": "INACTIVE" }` | `200 { data }` | Kendini pasife alma ve son aktif ADMIN'i pasife alma: `409`. Pasife alınan kullanıcının oturumları kapanır ve ev sahibi olduğu planlanmış ziyaretler iptal edilir, QR kodları geçersiz olur (`VISIT_CANCELLED`, `reason: HOST_DEACTIVATED`) |
| `PUT /users/:id/roles` | `{ "roles": ["EMPLOYEE", "RECEPTION"] }` | `200 { data }` | Rol listesini tümüyle değiştirir. Kendi ADMIN rolünü kaldırma ve son ADMIN rolünü kaldırma: `409` |
| `POST /users/:id/resend-verification` | – | `200` | E-posta doğrulama bağlantısını yeniden gönderir (3.8) |

Son ADMIN kuralı eşzamanlı isteklerde de korunur (Serializable transaction). Çakışan istekler 3 denemeden sonra `409 "İşlem çakıştı, lütfen tekrar deneyin."` alır. Bütün değişiklikler audit log'a yazılır.

---

## 5. Departman yönetimi

| Uç nokta | Erişim | Gövde / sorgu | Başarı |
|---|---|---|---|
| `GET /departments` | Giriş yapmış herkes | `page`, `limit`, `search`, `isActive` (`true`/`false`) | `200` liste |
| `GET /departments/:id` | `ADMIN`; `DEPT_MANAGER` yalnızca yöneticisi olduğu departman | – | `200 { data }` |
| `POST /departments` | `ADMIN` | `{ "name": "…" }` | `201 { data }` |
| `PATCH /departments/:id` | `ADMIN` | `name`, `isActive` (en az biri) | `200 { data }` |
| `PUT /departments/:id/manager` | `ADMIN` | `{ "managerId": "<uuid>" \| null }` | `200 { data }` |

- `GET /departments` ADMIN'e tam bilgiyi (`isActive`, `manager`, `memberCount`, tarihler), diğer rollere yalnızca aktif departmanların `{ id, name }` bilgisini döner.
- Aynı isimde departman: `409`.
- Yönetici; aktif olmalı, `DEPT_MANAGER` rolüne sahip olmalı ve o departmanın üyesi olmalı. Aksi halde `400`.

---

## 6. Ziyaret ve davet

### 6.1 Ziyaret durumları

```text
PLANNED ──QR/manuel giriş──▶ CHECKED_IN ──QR/manuel çıkış──▶ CHECKED_OUT
   │
   ├── iptal ─────────────▶ CANCELLED
   └── süre dolumu ───────▶ EXPIRED   (bitişten 30 dk sonra hâlâ PLANNED ise)
```

Başka geçiş yoktur; denenirse `409 INVALID_STATE`. Süre dolumu görevi 5 dakikada bir çalışır, ziyareti `EXPIRED`, davetini `EXPIRED` ve aktif QR'larını geçersiz yapar.

### 6.2 Görme kapsamı

| Rol | Gördüğü ziyaretler |
|---|---|
| `ADMIN`, `RECEPTION` | Hepsi |
| `DEPT_MANAGER` | Yöneticisi olduğu departmanların çalışanlarının ziyaretleri ve ev sahibi olduğu ziyaretler. `EMPLOYEE` rolü de varsa yönetici kapsamı geçerlidir |
| `EMPLOYEE` | Yalnızca ev sahibi olduğu ziyaretler |

Kapsam dışındaki bir ziyaretin okunması, iptali ve yeniden gönderilmesi **`404 VISIT_NOT_FOUND`** döner. Liste kapsam dışını göstermez.

### 6.3 Ziyaret nesnesi

```json
{
  "id": "…",
  "status": "PLANNED",
  "source": "INVITED",
  "purpose": "Proje toplantısı",
  "scheduledStart": "2026-12-10T07:00:00.000Z",
  "scheduledEnd": "2026-12-10T09:00:00.000Z",
  "checkedInAt": null,
  "checkedOutAt": null,
  "visitor": { "id": "…", "fullName": "…", "email": "…", "phone": null, "company": null },
  "host": { "id": "…", "firstName": "…", "lastName": "…", "email": "…", "departmentId": "…" },
  "invitation": { "id": "…", "status": "SENT", "sentAt": "…", "resendCount": 0 }
}
```

`source`: `INVITED` (davetle) ya da `WALK_IN` (resepsiyonda davetsiz kayıt; `invitation` yok).  
Davet durumları: `PENDING` (e-posta kuyrukta), `SENT`, `CANCELLED`, `EXPIRED`.

### 6.4 `POST /visits` — davet oluştur

**Erişim:** Giriş yapmış herkes. **Ev sahibi her zaman giriş yapan kullanıcıdır**; gövdedeki `hostId` dikkate alınmaz ama şema gereği UUID olarak gönderilmelidir.

İstek:

```json
{
  "visitorName": "Mehmet Ziyaretçi",
  "visitorEmail": "mehmet@example.com",
  "visitorPhone": null,
  "visitorCompany": "Örnek A.Ş.",
  "hostId": "<giriş yapan kullanıcının id'si>",
  "purpose": "Proje toplantısı",
  "scheduledStart": "2026-12-10T10:00:00+03:00",
  "scheduledEnd": "2026-12-10T12:00:00+03:00"
}
```

- Tarihler saat dilimi içermelidir (`Z` ya da `+03:00`). İki tarih de gelecekte olmalı, bitiş başlangıçtan sonra olmalı; aksi halde `400 INVALID_SCHEDULE`.
- Başlangıç en fazla `VISIT_MAX_DAYS_AHEAD` (varsayılan 30) gün ileride olabilir, aksi halde `400 VISIT_TOO_FAR_AHEAD`. Ziyaret en fazla `VISIT_MAX_DURATION_HOURS` (varsayılan 24) saat sürebilir, aksi halde `400 VISIT_TOO_LONG` (güvenlik taraması F5).
- Her davet yeni bir ziyaretçi kaydı oluşturur; e-posta zorunludur (K7).
- Davet oluşturma ve yeniden gönderme (6.8) aynı sayaçla sınırlanır: kullanıcı başına 15 dakikada en fazla `INVITATION_RATE_LIMIT` (varsayılan 30) istek. Aşılınca `429 RATE_LIMITED` + `Retry-After`.
- Ev sahibi başına son 24 saatte en fazla `INVITATION_DAILY_LIMIT` (varsayılan 100) davet oluşturulur; aşılınca `429 DAILY_INVITATION_LIMIT` (güvenlik taraması M5).

Yanıt `201`: `{ "message": "Ziyaret daveti başarıyla oluşturuldu.", "data": { …ziyaret, "qrCodes": { "checkIn": "aos1.…", "checkOut": "aos1.…" } } }`

- **`qrCodes` yalnızca bu yanıtta ve yeniden gönderme yanıtında bir kez döner**; sunucu QR sırrının yalnızca özetini saklar, sonradan tekrar üretemez.
- Davet e-postası yanıttan sonra arka planda gönderilir (3 deneme). Gönderilince davet `SENT` olur. E-posta hatası davet oluşturmayı bozmaz.

### 6.5 `GET /visits` — liste

Sorgu: `page`, `limit`, `search` (ziyaretçi adı, ziyaretçi e-postası, amaç), `status`, `from`, `to` (`scheduledStart` aralığı, saat dilimli ISO).  
Yanıt `200`: sayfalı liste, `scheduledStart`'a göre yeniden eskiye.

### 6.6 `GET /visits/:id` — detay

Yanıt `200 { "data": … }`. Ziyaret nesnesine ek olarak `qrTokens[]` döner: her token için `type`, `status` (`ACTIVE`, `USED`, `REVOKED`, `EXPIRED`), `validFrom`, `validUntil`, `usedAt`, `revokedAt` ve `scanLogs[]` (tarama geçmişi: `scanType`, `result`, `reason`, `scannedById`, `ipAddress`, `createdAt`). `ipAddress` yalnızca `ADMIN` ve `RECEPTION` için doludur, ev sahibi ve departman yöneticisi için `null` döner. QR değeri ya da sırrı dönmez.

### 6.7 `POST /visits/:id/cancel`

Yalnızca `PLANNED` ziyaret iptal edilir (aksi halde `409 INVALID_STATE`). Ziyaret ve davet `CANCELLED` olur, aktif QR'lar `REVOKED` olur ve okutulunca `QR_REVOKED` verir.  
Yanıt `200`: `{ "message": "Ziyaret başarıyla iptal edildi.", "data": …ziyaret }`

### 6.8 `POST /visits/:id/resend`

Yalnızca `PLANNED` ve iptal edilmemiş davet için. **Eski iki QR `REVOKED` olur, yeni iki QR üretilir**, davet `PENDING`'e döner ve `resendCount` bir artar; e-posta yeniden gönderilir. Davet oluşturmayla aynı hız sınırına tabidir (6.4). Bir davet en fazla `INVITATION_MAX_RESENDS` (varsayılan 5) kez yeniden gönderilir; sonra `409 RESEND_LIMIT_REACHED`.  
Yanıt `200`: `{ "message": "…", "data": { "visitId", "invitation", "qrCodes": { "checkIn", "checkOut" } } }`

---

## 7. QR kuralları

### 7.1 Biçim (K3)

```text
aos1.<tokenId>.<secret>
```

`secret` 32 rastgele bayttır (base64url). Veritabanında yalnızca `SHA-256(secret)` saklanır. QR kişisel veri içermez. QR değeri hiçbir log, audit kaydı ya da analitik olayına yazılmaz.

### 7.2 Ziyaret başına iki QR (K1)

Her ziyarete tek kullanımlık iki QR üretilir: **giriş** (`CHECK_IN`) ve **çıkış** (`CHECK_OUT`). Sırayı durum makinesi zorlar: girişsiz çıkış `INVALID_STATE` verir. Bir QR yalnızca kendi türünde okutulabilir; çıkış QR'ı "Giriş" seçiliyken okutulursa `QR_INVALID` döner.

### 7.3 Geçerlilik pencereleri (K2)

| QR | Geçerli olduğu aralık |
|---|---|
| Giriş | Başlangıçtan **30 dk önce** … bitişten **30 dk sonra** |
| Çıkış | Başlangıçtan **30 dk önce** … bitişten **4 saat sonra** |

Örnek: 10:00–12:00 ziyaret → giriş QR'ı 09:30–12:30, çıkış QR'ı 09:30–16:00 arasında geçerli. Çıkış da giriş kadar erken açılır: erken girip başlangıçtan önce ayrılan ziyaretçi QR ile çıkabilir; girişsiz çıkışı durum makinesi engeller (#85). Pencere dışında `QR_NOT_YET_VALID` ya da `QR_EXPIRED` döner; resepsiyon gerekirse gerekçeli manuel işlem yapar.

### 7.4 Tek kullanım

QR tüketimi atomiktir: aynı QR aynı anda 10 kez okutulsa da yalnızca biri kabul edilir, diğerleri `QR_USED` alır (gerçek veritabanı testiyle doğrulanır).

---

## 8. Resepsiyon

**Erişim:** Bütün uç noktalar yalnızca `RECEPTION` ve `ADMIN`. Diğer roller `403` alır.

### 8.1 `POST /reception/scan`

İstek: `{ "qr": "aos1.…", "scanType": "CHECK_IN" }` (`CHECK_IN` | `CHECK_OUT`)

Yanıt `200`: `{ "success": true, "data": { "visit": …ziyaret (visitor ve host özetiyle) } }`  
Red: [2.3'teki](#23-hata-kodları) altı koddan biri.

### 8.2 `POST /reception/manual`

QR'sız ya da QR'ı reddedilen ziyaretçi için gerekçeli giriş/çıkış.

İstek: `{ "visitId": "<uuid>", "action": "CHECK_IN", "reason": "Telefonu kapalı, kimlik kontrol edildi" }`

- `reason` en az 10, en fazla 500 karakter (baştaki ve sondaki boşluklar sayılmaz); yoksa `400`.
- Ziyaret aynı durum makinesine uyar (`409 INVALID_STATE`). Olmayan ziyaret: `404 VISIT_NOT_FOUND`.
- İşlem, gerekçe ve işlemi yapanla birlikte **audit log'a (`MANUAL_OVERRIDE`) ve tarama geçmişine** (`result: MANUAL_OVERRIDE`) yazılır.
- Resepsiyon, ziyaretçinin kimliğini kontrol ettikten sonra bu işlemi yapar; ekran bunu hatırlatır.

Yanıt `200`: `{ "success": true, "data": { "visit": … } }`

### 8.3 `POST /reception/walk-ins`

Davetsiz ziyaretçi kaydı.

İstek:

```json
{
  "visitorName": "Kargo Görevlisi",
  "visitorEmail": "isteğe bağlı",
  "visitorPhone": "isteğe bağlı",
  "visitorCompany": "isteğe bağlı",
  "hostId": "<uuid>",
  "purpose": "Teslimat",
  "immediateCheckIn": true
}
```

`hostId`, `GET /reception/hosts` ile seçilir. `immediateCheckIn: true` ise ziyaret doğrudan `CHECKED_IN` oluşur. Davetsiz kayıtta QR ve e-posta yoktur; çıkış manuel işlemle yapılır.  
Yanıt `201`: `{ "success": true, "data": { "visit": … } }`

### 8.4 `GET /reception/today`

Bugünün ziyaretleri. **Gün sınırı `Europe/Istanbul`'a göre hesaplanır** (İstanbul'da 00:00–24:00), sorgu UTC aralığına çevrilir.  
Sorgu: `search` (ziyaretçi adı, e-posta, şirket, ev sahibi adı/soyadı), `status`.  
Yanıt `200`: `{ "success": true, "data": { "visits": [] } }` (sayfalama yok, başlangıç saatine göre sıralı).

### 8.5 `GET /reception/hosts`

Davetsiz kayıtta ev sahibi seçimi için aktif çalışanlar. Sorgu: `search` (ad, soyad).  
Yanıt `200`: `{ "success": true, "data": { "hosts": [{ "id", "firstName", "lastName", "departmentName" }] } }` (en fazla 20 kayıt; e-posta ve telefon dönmez).

---

## 9. Kiosk

Giriş tabletinde çalışan ziyaretçi ekranı (#97, #98, #99). Kullanıcı oturumu yoktur; her istek cihaz anahtarını taşır (K8).

### 9.1 Cihaz kimliği (K8)

- Başlık: `X-Kiosk-Key: ksk_<43 karakter>`. Anahtar `npm run kiosk:create -- "<cihaz adı>"` ile üretilir ve **yalnızca bir kez** ekrana yazılır; veritabanında `SHA-256` özeti tutulur (`kiosk_devices.keyHash`).
- Anahtar yoksa, yanlışsa ya da cihaz pasifse: `401 KIOSK_UNAUTHORIZED`. Kullanıcı JWT'si anahtarın yerine geçmez.
- Hız sınırı cihaz başına dakikada `KIOSK_RATE_LIMIT_PER_MINUTE` (varsayılan 30) istek; aşılınca `429 RATE_LIMITED` ve `Retry-After`. Bir cihazın sınırı diğerini etkilemez.
- Geliştirmede seed bir kiosk oluşturur (anahtar: `SEED_KIOSK_KEY` ya da `gelistirme-kiosk-anahtari-yalnizca-yerel-0001`).

### 9.2 Uç noktalar (`/kiosk/*`)

| Uç nokta | Açıklama |
|---|---|
| `GET /kiosk/ping` | Anahtarı doğrular: `{ device: { name } }` |
| `GET /kiosk/notices` | Güncel KVKK ve İSG metinleri: `{ kvkk, isg }`, her biri `{ id, type, version, title, body, publishedAt }`. Metin yoksa `503 NOTICE_MISSING` |
| `GET /kiosk/hosts?search=` | Ev sahibi arama. En az 2 harf (daha kısası boş liste), en fazla 10 sonuç, yalnızca aktif kullanıcılar. Her sonuç **yalnızca** `{ id, name, department }`; e-posta/telefon dönmez (KSK-04) |
| `POST /kiosk/walk-ins` | Davetsiz kayıt (aşağıda) |
| `POST /kiosk/invitations/lookup` | Davet QR sorgusu (aşağıda) |

### 9.3 `POST /kiosk/walk-ins`

```json
{
  "visitorName": "Ayşe Demir",
  "visitorCompany": "Örnek A.Ş.",
  "visitorPhone": "0555 000 00 00",
  "hostId": "uuid",
  "purpose": "Toplantı",
  "consents": { "kvkkVersionId": "uuid", "isgVersionId": "uuid" }
}
```

- `consents` eksikse `400 CONSENT_REQUIRED`; diğer alan hataları `400 VALIDATION_ERROR`, ev sahibi yoksa `400 INVALID_HOST`.
- Onaylanan sürüm güncel değilse `409 NOTICE_OUTDATED`: kiosk metni yeniden çekip onayı tekrar ister.
- Ziyaret `PLANNED` ve kaynak `WALK_IN` olarak açılır; **giriş yapılmaz** (K4), giriş resepsiyonda tamamlanır. Her onay `visitor_consents` tablosuna sürüm, kaynak (`KIOSK`) ve cihazla yazılır.
- Audit: `KIOSK_WALK_IN_CREATED` (aktör boş, cihaz metadata'da). Ev sahibine `WALK_IN_ARRIVED` bildirimi gider.
- Yanıt `201`: `{ hostName, createdAt }` — ev sahibinin adı kısaltılmış (`Ayşe D.`).

### 9.4 `POST /kiosk/invitations/lookup`

- Gövde `{ qr }`. QR **tüketilmez** ve tarama logu yazılmaz: aynı QR resepsiyonda girişte kullanılabilir (KSK-03).
- Yanıt `200`: `{ visitorName, hostName, scheduledStart, scheduledEnd, tooEarly }` (adlar kısaltılmış).
- Geçersiz, çıkış QR'ı, iptal edilmiş ya da kullanılmış davet için **aynı** yanıt: `404 INVITATION_NOT_FOUND`. Kiosk, QR'ın neden reddedildiğini söylemez.

## 10. Çalışan devamı

QR + konumla giriş/çıkış, resepsiyon incelemesi ve düzeltme talepleri (#100, #101).

### 10.1 Devam QR'ı (K9)

- Kiosk ekranı `GET /attendance/display-qr` ile (yalnızca `X-Kiosk-Key`) kısa ömürlü kod alır: `{ qr, issuedAt, expiresAt, refreshInSeconds, svg }`.
- Biçim `att1.<kioskId>.<iat>.<hmac>`; HMAC anahtarı `JWT_SECRET`'tan türetilir, veritabanına yazılmaz. Ömür `ATTENDANCE_QR_TTL_S` (30 sn) + 10 sn tolerans.
- Bozuk ya da imzasız kod `422 ATTENDANCE_QR_INVALID`, süresi geçmiş kod `422 ATTENDANCE_QR_EXPIRED`.

### 10.2 `POST /attendance/scan`

Oturum açmış her kullanıcı. Gövde: `{ "qr": "att1...", "location": { "lat", "lng", "accuracy" } | null }`.

- Açık kaydı yoksa giriş (`201`), varsa çıkış (`200`). Yanıt: `{ action: CHECK_IN | CHECK_OUT, locationStatus, needsReview, record }`.
- Girişten sonraki 60 sn içinde ikinci tarama çıkış sayılmaz: `409 ALREADY_CHECKED_IN`. Kişi başına tek açık kayıt veritabanında da zorunludur (kısmi benzersiz indeks); aynı anda gelen taramalardan yalnızca biri kayıt açar.
- Konum değerlendirmesi (K10): ofis `OFFICE_LAT`/`OFFICE_LNG`, yarıçap `OFFICE_RADIUS_M` (150 m).

| `locationStatus` | Durum | Sonuç |
|---|---|---|
| `OK` | Yarıçap içinde, kesinlik ≤ `LOCATION_MAX_ACCURACY_M` (100 m) | `QR_LOCATION`, inceleme yok |
| `MISSING` | Konum gönderilmedi (izin verilmedi) | `QR_ONLY`, resepsiyon incelemesi |
| `INACCURATE` | Kesinlik eşikten kötü | `QR_ONLY`, inceleme |
| `OUTSIDE` | Yarıçap dışında | `QR_ONLY`, inceleme |
| `UNCONFIGURED` | Ofis koordinatı tanımlı değil | `QR_ONLY`, inceleme |

- Koordinatlar **saklanmaz**; yalnızca kesinlik (metre) tutulur (KVK-04).

### 10.3 Kayıt nesnesi

`{ id, workDate, checkInAt, checkOutAt, checkInMethod, checkOutMethod, checkInAccuracyM, reviewStatus, reviewNote, workMinutes, isLate, pendingCorrection, user? }`. `isLate`: günün ilk girişi `ATTENDANCE_LATE_AFTER` (09:15, İstanbul) sonrası. `reviewStatus`: `NOT_REQUIRED`, `PENDING`, `APPROVED`, `REJECTED`.

### 10.4 Uç noktalar

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `GET /attendance/me?from&to` | herkes | Kendi kayıtları (varsayılan son 30 gün, en fazla 62 gün) + `summary { totalWorkMinutes, lateDays, openRecord }` |
| `GET /attendance?from&to&userId&lateOnly` | `DEPT_MANAGER` (kendi departmanı), `ADMIN` | Liste ve geç kalma raporu; yanıtta `lateAfter` |
| `GET /attendance/reviews` | `RECEPTION`, `ADMIN` | İnceleme bekleyen kayıtlar |
| `POST /attendance/:id/review` | `RECEPTION`, `ADMIN` | `{ decision: APPROVED \| REJECTED, note? }`. Kendi kaydı `403 SELF_APPROVAL_FORBIDDEN`, bekleyen kayıt yoksa `404 REVIEW_NOT_FOUND`. Audit `ATTENDANCE_REVIEWED`, çalışana bildirim |
| `POST /attendance/:id/corrections` | kaydın sahibi | `{ checkInAt, checkOutAt?, reason (≥10) }`. Başkasının kaydı `404 ATTENDANCE_NOT_FOUND`, bekleyen talep varken `409 CORRECTION_PENDING`, `400 INVALID_RANGE` / `FUTURE_TIME`. Kayıt kapalıysa `checkOutAt` zorunlu (`400 CHECK_OUT_REQUIRED`) |
| `GET /attendance/corrections/me` | herkes | Kendi düzeltme talepleri |
| `GET /attendance/corrections?status` | `DEPT_MANAGER`, `ADMIN` | Karar verilebilecek talepler; her öğede `canDecide` |
| `POST /attendance/corrections/:id/decision` | `DEPT_MANAGER`, `ADMIN` | Onayda kayıt güncellenir; `checkOutAt` istenmediyse kayıttaki çıkış korunur (kayıt yeniden açılmaz, gerekirse `409 CORRECTION_OUTDATED`). Audit `ATTENDANCE_CORRECTION_DECIDED`, çalışana bildirim |

## 11. İzin talepleri

`/leave-requests` (#102). Türler: `ANNUAL`, `SICK`, `EXCUSE`, `UNPAID`, `OTHER`. Durumlar: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `POST /leave-requests` | herkes | `{ type, startDate, endDate, description? }` (tarihler `YYYY-AA-GG`). Departman yöneticisine (yönetici için admin'lere) bildirim |
| `GET /leave-requests/me` | herkes | Kendi talepleri |
| `GET /leave-requests?status&from&to` | `DEPT_MANAGER` (kendi departmanı), `ADMIN` | Her öğede `user` ve `canDecide` |
| `POST /leave-requests/:id/decision` | `DEPT_MANAGER`, `ADMIN` | `{ decision, note? }`. Audit `LEAVE_DECIDED`, çalışana bildirim |
| `POST /leave-requests/:id/cancel` | talep sahibi | Yalnızca `PENDING`; değilse `409 NOT_CANCELLABLE` |

Kurallar: bitiş ≥ başlangıç (`400 INVALID_RANGE`, ayrıca veritabanı `CHECK`); en fazla 60 gün (`400 RANGE_TOO_LONG`); geçmiş tarih `400 PAST_DATE` (hastalık izni 30 gün geriye açılabilir); bekleyen ya da onaylı izinle çakışma `409 LEAVE_OVERLAP` (eşzamanlı isteklerde de tek kayıt).

### 11.1 Onay kuralları (izin ve düzeltme, LEA-03)

- Kimse kendi talebine karar veremez: `403 SELF_APPROVAL_FORBIDDEN`.
- `DEPT_MANAGER` ya da `ADMIN` rolündeki birinin talebine yalnızca `ADMIN` karar verir: `403 ADMIN_APPROVAL_REQUIRED`.
- Yönetici başka departmanın talebini göremez: `404`.
- Karar verilmiş talebe ikinci karar `409 ALREADY_DECIDED`.

## 12. Bildirimler

Uygulama içi bildirimler (#103, K11). Ekran 60 sn'de bir okunmamış sayısını sorar; anlık gönderim (Socket.IO/FCM) sonraki haftalarda.

| Uç nokta | Açıklama |
|---|---|
| `GET /notifications?page&limit&unread` | Kendi bildirimleri (sayfalı). Öğe: `{ id, type, title, body, link, readAt, createdAt }` |
| `GET /notifications/unread-count` | `{ count }` |
| `POST /notifications/:id/read` | Okundu işaretle; başkasının bildirimi `404 NOTIFICATION_NOT_FOUND` |
| `POST /notifications/read-all` | Yalnızca kendi bildirimlerini okundu yapar |

Türler: `WALK_IN_ARRIVED`, `VISITOR_CHECKED_IN`, `LEAVE_REQUESTED`, `LEAVE_DECIDED`, `CORRECTION_REQUESTED`, `CORRECTION_DECIDED`, `ATTENDANCE_REVIEW_DECIDED`, `PARCEL_ARRIVED` (Hafta 5), `RESERVATION_CANCELLED` (Hafta 5), `EMERGENCY_STARTED`, `EMERGENCY_ENDED`, `DATA_REQUEST_CREATED`, `DATA_REQUEST_DECIDED` (Hafta 7). Bildirim ana işlemden sonra yazılır: yazılamazsa işlem yine başarılı olur (NTF-04), hata kişisel veri içermeden loglanır.

---

## 13. Kargo

`/parcels` (#118, #122). Resepsiyon gelen kargoyu kaydeder ve teslim eder; çalışan kendi kargolarını görür.

### 13.1 Durumlar (K13)

`WAITING` → `DELIVERED` | `RETURNED` | `CANCELLED`. Geçişler yalnızca `WAITING`'den yapılır; değilse `409 PARCEL_NOT_WAITING`. Aynı kargoya aynı anda iki teslim gelirse yalnızca biri kabul edilir. `DELIVERED` için `deliveredAt` ve `deliveredToName` veritabanında da zorunludur (`CHECK`, PRC-04).

### 13.2 Uç noktalar

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `POST /parcels` | `RECEPTION`, `ADMIN` | `{ recipientId, arrivedAt?, carrier?, trackingNumber?, description? }`. Alıcı aktif çalışan olmalı (`400 INVALID_RECIPIENT`); `arrivedAt` boşsa şimdi, ileri tarih `400 FUTURE_ARRIVAL`. Alıcıya `PARCEL_ARRIVED` bildirimi ve e-posta (kayıttan bağımsız, NTF-04). Audit `PARCEL_REGISTERED` |
| `GET /parcels?status&recipientId&from&to&search` | `RECEPTION`, `ADMIN` | En fazla 500 kayıt, yeni gelen üstte. `search`: alıcı adı, firma, takip no, açıklama |
| `GET /parcels/me` | herkes | Kendi kargoları; bekleyenler üstte. Resepsiyonun notu ve kaydı açan kişi dönmez |
| `POST /parcels/:id/deliver` | `RECEPTION`, `ADMIN` | `{ deliveredToName, deliveredAt? }`. Audit `PARCEL_DELIVERED` |
| `POST /parcels/:id/return` | `RECEPTION`, `ADMIN` | `{ note? }`. Audit `PARCEL_RETURNED` |
| `POST /parcels/:id/cancel` | `RECEPTION`, `ADMIN` | `{ note? }` (hatalı kayıt). Audit `PARCEL_CANCELLED` |

Kargo nesnesi: `{ id, carrier, trackingNumber, description, arrivedAt, status, deliveredAt, deliveredToName, statusChangedAt, note, createdAt, recipient { id, firstName, lastName, departmentName }, registeredBy, handedOverBy }`.

## 14. Oda ve masalar

`/resources` (#119, RES-01). Türler: `ROOM`, `DESK`. Durumlar: `AVAILABLE`, `MAINTENANCE`, `OUT_OF_SERVICE`. Kaynak silinmez; kullanım dışına alınır.

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `GET /resources?type&status&minCapacity&equipment` | herkes | Tür ve ada göre sıralı |
| `GET /resources/:id` | herkes | |
| `GET /resources/:id/availability?date=YYYY-AA-GG` | herkes | O günün dolu aralıkları (15.3'teki takvimle aynı gizlilik kuralı) |
| `POST /resources` | `ADMIN` | `{ name, type, capacity, location?, equipment?, status? }`. Kapasite ≥ 1 (veritabanı `CHECK`); aynı ad `409 RESOURCE_NAME_TAKEN`. Audit `RESOURCE_CREATED` |
| `PATCH /resources/:id` | `ADMIN` | Alanların herhangi biri. Yanıtta `meta.upcomingReservations`: bakıma / kullanım dışına alınan kaynağın ileri tarihli etkin rezervasyon sayısı. Bu rezervasyonlar **iptal edilmez** (K15); gerekirse yönetici tek tek iptal eder. Audit `RESOURCE_UPDATED` (değişen alanlarla) |

Ekipman listesi kırpılır ve büyük/küçük harf duyarsız tekrarlar atılır.

## 15. Rezervasyon

`/reservations` (#120, #121). Durumlar: `ACTIVE`, `CANCELLED`, `AUTO_CANCELLED`.

### 15.1 Kurallar

Değerler `backend/src/config/reservations.js` içindedir; ekip onayı bekleyen önerilerdir ve `.env` ile değiştirilebilir.

| Kural | Değer | Hata |
|---|---|---|
| Bitiş başlangıçtan sonra | — | `400 INVALID_RANGE` |
| Geçmiş saat (5 dk tolerans) | — | `400 PAST_TIME` |
| En kısa süre | 15 dk | `400 DURATION_TOO_SHORT` |
| En uzun süre | 8 sa (`RESERVATION_MAX_MINUTES`) | `400 DURATION_TOO_LONG` |
| En fazla ileri tarih | 30 gün (`RESERVATION_MAX_ADVANCE_DAYS`) | `400 TOO_FAR_AHEAD` |
| Kaynak `AVAILABLE` olmalı | — | `409 RESOURCE_UNAVAILABLE` |
| Kullanıcı başına etkin, bitmemiş rezervasyon | 10 (`RESERVATION_MAX_ACTIVE_PER_USER`, güvenlik taraması M6) | `409 RESERVATION_LIMIT_REACHED` |

### 15.2 Çakışma (K12, RES-03)

Aralık yarı açıktır `[startAt, endAt)`: 10:00'da biten ile 10:00'da başlayan çakışmaz. Çakışma iki katmanda engellenir: önce iş mantığında aranır, ayrıca veritabanındaki `EXCLUDE` kısıtı (`reservations_no_overlap`, `btree_gist`) aynı kaynakta zaman aralığı çakışan iki `ACTIVE` kaydı reddeder. Aynı anda gelen çakışan isteklerden yalnızca biri `201` alır, diğerleri `409 RESERVATION_CONFLICT`. İptal edilen rezervasyonun saati yeniden alınabilir.

### 15.3 Uç noktalar

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `POST /reservations` | herkes | `{ resourceId, startAt, endAt, title? }` (ISO 8601) |
| `GET /reservations/calendar?date=YYYY-AA-GG&type?` | herkes | `{ date, dayStart, dayEnd, resources: [{ …kaynak, slots: [{ id, startAt, endAt, isMine, title?, user? }] }] }`. Gün İstanbul saatine göredir. Başkasının rezervasyonunda yalnızca saat aralığı görünür; `title` sahibine, `user` yalnızca `ADMIN`'e döner |
| `GET /reservations/me?scope=upcoming\|past` | herkes | `upcoming`: bitmemiş etkin olanlar (yakın olan üstte); `past`: bitmiş ya da iptal edilmiş. Öğede `cancelledByOther`: başkası (yönetici) iptal ettiyse `true` |
| `GET /reservations?resourceId&userId&status&from&to` | `ADMIN` | Öğede `user` ve `cancelledBy` |
| `POST /reservations/:id/cancel` | sahibi, `ADMIN` | `{ reason? }`. Yalnızca bitmemiş `ACTIVE` kayıt (`409 NOT_CANCELLABLE`). Başkasının rezervasyonu çalışana `404`. `ADMIN` başkasınınkini iptal edince sahibine `RESERVATION_CANCELLED` bildirimi. Audit `RESERVATION_CANCELLED` |
| `POST /reservations/:id/check-in` | sahibi | Kullanım onayı (15.4). Tekrar çağrı zararsız |
| `GET /reservations/:id/ics` | sahibi, `ADMIN` | `text/calendar` dosyası (15.5) |

Rezervasyon nesnesi: `{ id, title, startAt, endAt, status, checkedInAt, cancelledAt, cancelReason, createdAt, resource { id, name, type, location, capacity } }`.

### 15.4 Kullanım onayı ve otomatik iptal (K14, RES-04)

- Kullanım onayı başlangıçtan 15 dk önce açılır, bitişte kapanır; dışında `409 CHECK_IN_NOT_OPEN`.
- Başlangıçtan `RESERVATION_NO_SHOW_MINUTES` (öneri 15) dakika sonra onay yoksa sunucudaki görev (5 dakikada bir) rezervasyonu `AUTO_CANCELLED` yapar, kaynağı başkalarına açar ve sahibine `RESERVATION_CANCELLED` bildirimi gönderir. Audit `RESERVATION_AUTO_CANCELLED` (aktör boş).
- Görev idempotenttir: iki kez ya da iki sunucuda aynı anda çalışsa da bir rezervasyon bir kez iptal edilir.

### 15.5 Takvim dosyası (RES-05)

`GET /reservations/:id/ics` RFC 5545 uyumlu tek etkinlik döner (`UID: <id>@smart-office-aos`, UTC saatler, CRLF satırlar). İptal edilmiş rezervasyonda `STATUS:CANCELLED`.

---

## 16. Dashboard ve raporlar

`/reports` (#130–#132, RPT-01…07). Bütün uç noktalar oturum ister; kapsam serviste rol ve departmana göre uygulanır (K16). Yanıtlar `Cache-Control: no-store` ile döner. Tarihler İstanbul günüdür (`YYYY-AA-GG`, iki uç dahil); `from`/`to` verilmezse bugün dahil son 7 gün.

### 16.1 Uç noktalar

| Uç nokta | Açıklama |
|---|---|
| `GET /reports/occupancy?departmentId?` | Anlık doluluk: `{ employeesInside, visitorsInside, total, byDepartment: [{ departmentId, name, employees, visitors }], updatedAt }` |
| `GET /reports/summary?from&to&departmentId?` | Rolün gördüğü bölümlerin sayıları ve günlük seri: `{ range { from, to, days }, departmentId, sections, visits?, attendance?, parcels?, reservations?, daily: [{ date, <bölüm>: sayı }] }` |
| `GET /reports/:type?from&to&departmentId?&page&limit` | Rapor satırları (`limit` en fazla 200, varsayılan 50). Yanıt: `{ data, pagination, truncated, range }`. En fazla 5000 satır okunur; aşılırsa `truncated: true` |
| `GET /reports/:type/export?format=xlsx\|pdf&from&to&departmentId?` | Dosya indirme. `Content-Disposition: attachment; filename="rapor-<tür>-<from>_<to>.<uzantı>"`. 5000 satırı aşarsa `400 EXPORT_TOO_LARGE`. Kullanıcı başına dakikada en fazla `REPORT_EXPORT_RATE_LIMIT_PER_MINUTE` (varsayılan 10) indirme ve aynı anda tek indirme; aşılınca `429 RATE_LIMITED` + `Retry-After`. Her indirme audit `REPORT_EXPORTED` (metadata: `type`, `format`, `from`, `to`, `departmentId`, `rows`) |

`:type`: `visits`, `attendance`, `parcels`, `reservations`; başka bir değer `404 REPORT_NOT_FOUND`.

Bölümlerin sayıları:

| Bölüm | Alanlar |
|---|---|
| `visits` | `total`, `walkIns`, `checkedIn`, `byStatus`, `averageDurationMinutes`, `peakHours` (24 saatlik giriş dağılımı). Gün: planlanan başlangıç |
| `attendance` | `employees`, `presentDays`, `totalWorkMinutes`, `averageWorkMinutes`, `lateDays`, `openRecords`. Reddedilen kayıtlar sayılmaz |
| `parcels` | `total`, `byStatus`, `averageWaitMinutes` (gelişten teslime), `waitingNow` (aralıktan bağımsız, şu an bekleyen) |
| `reservations` | `total`, `byStatus`, `checkedIn`, `roomUtilization { rate, reservedMinutes, capacityMinutes }` |

Satır alanları raporda ad ve departmanla sınırlıdır; ziyaretçinin e-posta ve telefonu dönmez (K17).

### 16.2 Kapsam (K16)

| Bölüm | ADMIN | RECEPTION | DEPT_MANAGER | EMPLOYEE |
|---|:---:|:---:|:---:|:---:|
| Doluluk | hepsi | hepsi | yönettiği departman | – |
| `visits` (ev sahibinin departmanı) | hepsi | hepsi | yönettiği departman | – |
| `attendance` | hepsi | – | yönettiği departman | – |
| `parcels` (alıcının departmanı) | hepsi | hepsi | – | – |
| `reservations` | hepsi | – | – | – |

Hiçbir bölümü olmayan rol (`EMPLOYEE`) `403 FORBIDDEN` alır; kapsamında olmayan rapor türü de `403`. `departmentId` yalnızca daraltır: yöneticinin yönetmediği departman `404 DEPARTMENT_NOT_FOUND`. Birden fazla rolü olan kullanıcı rollerinin birleşimini görür.

### 16.3 Tanımlar (K18)

- **İçerideki çalışan:** bugün (İstanbul) açılmış, çıkışı olmayan ve reddedilmemiş devam kaydı. Önceki günden kapanmamış kayıt sayılmaz.
- **İçerideki ziyaretçi:** bugün giriş yapmış ve durumu `CHECKED_IN` olan ziyaret.
- **Geç gelme:** kişinin o günkü ilk girişinin `ATTENDANCE_LATE_AFTER` (öneri 09:15) sonrası olması.
- **Oda kullanım oranı:** `ACTIVE` oda rezervasyonlarının pazartesi–cuma 08:00–18:00 içinde kalan dakikaları ÷ (oda sayısı × 600 dk × iş günü sayısı). Masalar ve iptal edilen rezervasyonlar sayılmaz.

### 16.4 Dosya biçimleri (K19)

- **Excel:** kendi XLSX yazıcımız (`backend/src/utils/xlsxWriter.js`, `fflate` ile ZIP). Başlık satırı kalın ve sabit; sayılar sayı hücresi. `=`, `+`, `-`, `@` ile başlayan metinlerin başına `'` eklenir (formül enjeksiyonu). `exceljs` güvenlik açığı taşıyan bağımlılıkları yüzünden kullanılmadı.
- **PDF:** `pdfkit` 0.17 ve DejaVu Sans (`dejavu-fonts-ttf`). Yatay A4, her sayfada tablo başlığı, altta "Sayfa x / y".

---

## 17. Acil durum

`/emergencies` (#140, EMG-01…06, K20). Bu modül fiziksel alarm, sensör ya da turnikeye bağlı değildir; ekranlar bunu her zaman gösterir.

### 17.1 Kurallar

- Olayı yalnızca `ADMIN` başlatır ve sonlandırır. Aynı anda yalnızca bir açık (`ACTIVE`) olay olabilir; veritabanında kısmi tekil indeksle de korunur. İkinci başlatma `409 EMERGENCY_ALREADY_ACTIVE`.
- Kişi listesi **başlatma anındaki anlık görüntüdür** ve 16.3'teki "içeride" tanımını kullanır: bugün açılmış, çıkışı olmayan, reddedilmemiş devam kaydı olan çalışanlar ve bugün giriş yapmış `CHECKED_IN` ziyaretler. Sonradan gelen kişi listeye eklenmez.
- Kişi durumları: `UNVERIFIED` (henüz doğrulanmadı, başlangıç), `CHECKED` (kontrol edildi), `EVACUATED` (tahliye edildi). `ADMIN` ve `RECEPTION` işaretler. Her değişiklik önceki durumuyla geçmişe ve denetime yazılır; aynı duruma işaretleme değişiklik sayılmaz. Eşzamanlı işaretlemede satır kilitlenir, son yazan kazanır.
- Başlatma ve sonlandırmada `ADMIN` ve `RECEPTION` (bağlantı: acil durum ekranı) ile `DEPT_MANAGER` (bağlantısız) bildirim alır.

### 17.2 Uç noktalar

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `POST /emergencies` | `ADMIN` | Gövde `{ note? }` (≤ 500). `201 { data: olay }` |
| `GET /emergencies/active` | `ADMIN`, `RECEPTION` | Açık olay; yoksa `data: null`. `Cache-Control: no-store` |
| `GET /emergencies?page&limit` | `ADMIN` | Geçmiş olaylar, kişi listesi olmadan (sayfalı, en yeni önce) |
| `GET /emergencies/:id` | `ADMIN`, `RECEPTION` | Olay ve kişi listesi |
| `PATCH /emergencies/:id/people/:personId` | `ADMIN`, `RECEPTION` | Gövde `{ status }`. Güncel olayı döner. Sonlanmış olay `409 EMERGENCY_NOT_ACTIVE` |
| `POST /emergencies/:id/end` | `ADMIN` | Gövde `{ note? }`. İkinci kez `409 EMERGENCY_NOT_ACTIVE` |
| `GET /emergencies/:id/report` | `ADMIN` | PDF olay raporu (`acil-durum-<tarih>.pdf`): kişi, tür, departman, şirket/ev sahibi, son durum, işaretleyen, zaman, değişiklik sayısı. `REPORT_EXPORTED` denetime yazılır |

Olay nesnesi: `{ id, status, note, startedAt, startedBy, endedAt, endedBy, endNote, counts { total, UNVERIFIED, CHECKED, EVACUATED }, people }`. Kişi: `{ id, personType (EMPLOYEE | VISITOR), status, markedAt, markedBy, changeCount, name, department }`; çalışanda `userId`, ziyaretçide `visitId`, `company`, `hostName`. Liste önce doğrulanmayanlar olacak biçimde sıralıdır.

---

## 18. KVKK veri talepleri

`/data-requests` (#144, PRV-04, K24).

### 18.1 Kurallar

- Her çalışan **kendisi için** talep açar. Ziyaretçi adına talebi `RECEPTION` ya da `ADMIN` açar (kimliği doğruladıktan sonra).
- Türler: `ACCESS` (erişim), `RECTIFICATION` (düzeltme), `ERASURE` (silme). Aynı kişi için aynı türde bekleyen talep varsa `409 DATA_REQUEST_DUPLICATE`.
- Son karar tarihi talepten 30 gün sonradır (`dueAt`); geçmişse listede `overdue: true`.
- Kararı yalnızca `ADMIN` verir. Retde not zorunludur; düzeltme talebinde onayda da not zorunludur (düzeltme kullanıcı/kayıt ekranlarından elle yapılır).
- **Erişim onayı:** kişinin verisi JSON döküm olarak karar yanıtında döner; karar denetim kaydında `exported: true` olarak işaretlenir; sonra `GET /data-requests/:id/export` ile yeniden indirilir (`ADMIN` ya da talebin sahibi çalışan). Her indirme güncel veriden üretilir ve `REPORT_EXPORTED` olarak denetime yazılır. Dökümde parola ya da token özeti yoktur; başka kişilerin verisi (ör. ev sahibinin dökümünde ziyaretçi adları) eklenmez.
- **Silme onayı anonimleştirmedir:** ziyaretçide ad, e-posta ve telefon anonimleşir (saklama işindeki ortak işlev, 19). Aynı e-postayı (büyük-küçük harf farkı gözetmeden) ya da aynı telefonu taşıyan bütün ziyaretçi kayıtları birlikte anonimleşir; birinin planlı ya da süren ziyareti varsa `409 VISITOR_HAS_OPEN_VISIT` ve hiçbiri değişmez. Denetim kaydına `anonymizedVisitorRecords` yazılır. Çalışanda hesap önce pasife alınmış olmalıdır (`409 USER_STILL_ACTIVE`); ad, e-posta, telefon anonimleşir, oturum, hesap bağlantısı, bildirim ve giriş denemeleri silinir; kendi kayıtlarındaki serbest metin alanları (izin açıklaması ve karar notu, rezervasyon başlığı ve iptal gerekçesi, devam inceleme notu, düzeltme gerekçesi, kargo açıklaması, notu, takip numarası ve teslim alan adı, KVKK talep açıklaması) boşaltılır ya da `Silindi (KVKK talebi)` olur (güvenlik taraması M2, M9). Ziyaret, devam, izin kayıtları ve denetim izi kalır.
- Açılan talep `ADMIN`'lere `DATA_REQUEST_CREATED`, karar talebi açana (ve kişi çalışansa ona) `DATA_REQUEST_DECIDED` bildirimi olarak gider. Denetim: `DATA_REQUEST_CREATED` (metadata: `type`, `subjectType`), `DATA_REQUEST_DECIDED` (metadata: `type`, `subjectType`, `decision`, `anonymized`).

### 18.2 Uç noktalar

| Uç nokta | Erişim | Açıklama |
|---|---|---|
| `POST /data-requests` | Giriş yapmış herkes | Gövde `{ type, description (10–1000), subjectType? = EMPLOYEE \| VISITOR, visitorId? }`. Ziyaretçi talebi yalnızca `RECEPTION`/`ADMIN` (`403`). `201 { data }` |
| `GET /data-requests/me` | Giriş yapmış herkes | Kendi talepleri ve kendisinin açtığı ziyaretçi talepleri (en fazla 100) |
| `GET /data-requests?status&type&page&limit` | `ADMIN` | Sayfalı liste ve `overdue` (geciken bekleyen talep sayısı). `status=PENDING` iken son tarihi en yakın önce |
| `GET /data-requests/visitors?search` | `ADMIN`, `RECEPTION` | Ziyaretçi arama (en az 2 karakter, en fazla 20 sonuç). Anonimleşmiş kayıtlar gelmez, e-posta maskelidir |
| `GET /data-requests/:id` | `ADMIN`, talebin kişisi ya da açan | Talep |
| `POST /data-requests/:id/decide` | `ADMIN` | Gövde `{ decision: APPROVED \| REJECTED, note? }`. Yanıt talep + `export` (erişim onayında döküm, diğerlerinde `null`) |
| `GET /data-requests/:id/export` | `ADMIN`, talebin sahibi çalışan | JSON döküm, `Content-Disposition: attachment` |

Talep nesnesi: `{ id, type, subjectType, userId, visitorId, subjectName, subjectCompany, description, status, dueAt, overdue, createdBy, createdAt, decidedBy, decidedAt, decisionNote }`.

---

## 19. Saklama ve anonimleştirme

#143, K23. Günde bir kez çalışan görev (`backend/src/jobs/retentionJob.js`); ilk çalışma sunucu açılınca. `DISABLE_JOBS=true` kapatır. Süreler `.env` ile değişir (`RETENTION_*_DAYS`, `docs/kurulum.md`).

| Veri | Kural (varsayılan) |
|---|---|
| Ziyaretçi adı, e-postası, telefonu | Son ziyaretinin bitişinden (çıkış, yoksa planlanan bitiş) 365 gün sonra anonimleşir; açık ziyareti olan ziyaretçiye dokunulmaz. Ziyaret kayıtları silinmez, rapor sayıları değişmez |
| Giriş denemeleri | 90 gün sonra silinir |
| Okunmuş bildirimler | Okunduktan 180 gün sonra silinir (okunmamışlar kalır) |
| Kapanmış oturumlar, kullanılmış/süresi dolmuş hesap bağlantıları | 30 gün sonra silinir |
| Denetim kaydı | Hiçbir zaman silinmez |

Görev idempotenttir: ikinci çalışma değişiklik yapmaz. Değişiklik olduysa işlemi yapan kişi boş olarak `RETENTION_APPLIED` denetime yazılır (yalnızca sayılar ve süreler).

---

## 20. Audit log

### 20.1 `GET /audit-logs`

**Erişim:** Yalnızca `ADMIN`.

Sorgu: `page`, `limit`, `actorId` (uuid), `action`, `entityType`, `entityId`, `from`, `to` (`from` ≤ `to`).

Yanıt `200` (sayfalı): her kayıt `id`, `action`, `entityType`, `entityId`, `metadata`, `ipAddress`, `createdAt` ve `actor { id, firstName, lastName, email }` içerir.

### 20.2 Olaylar

| `action` | Ne zaman |
|---|---|
| `USER_CREATED`, `USER_UPDATED`, `USER_STATUS_CHANGED`, `USER_ROLES_CHANGED` | Kullanıcı yönetimi |
| `DEPARTMENT_CREATED`, `DEPARTMENT_UPDATED`, `DEPARTMENT_MANAGER_CHANGED` | Departman yönetimi |
| `VISIT_CREATED`, `VISIT_CANCELLED`, `VISIT_RESENT` | Davet işlemleri |
| `CHECK_IN`, `CHECK_OUT` | QR ile giriş/çıkış (#83 ile eklendi) |
| `MANUAL_OVERRIDE` | Gerekçeli manuel işlem |
| `WALK_IN_CREATED` | Davetsiz kayıt |
| `KIOSK_WALK_IN_CREATED` | Kiosk'tan davetsiz kayıt (aktör boş, cihaz metadata'da) |
| `ATTENDANCE_REVIEWED` | Resepsiyon devam kaydını onayladı / reddetti |
| `ATTENDANCE_CORRECTION_DECIDED` | Devam düzeltmesine karar |
| `LEAVE_DECIDED` | İzin talebine karar |
| `PARCEL_REGISTERED`, `PARCEL_DELIVERED`, `PARCEL_RETURNED`, `PARCEL_CANCELLED` | Kargo kaydı ve durum değişiklikleri |
| `RESOURCE_CREATED`, `RESOURCE_UPDATED` | Oda/masa yönetimi |
| `RESERVATION_CANCELLED` | Rezervasyon iptali (sahibi ya da ADMIN) |
| `RESERVATION_AUTO_CANCELLED` | Kullanılmayan rezervasyonun otomatik iptali (aktör boş) |
| `REPORT_EXPORTED` | Rapor Excel ya da PDF olarak indirildi (16.1); acil durum raporu (17.2) ve KVKK dökümü (18.1) indirildi |
| `EMERGENCY_STARTED`, `EMERGENCY_PERSON_MARKED`, `EMERGENCY_ENDED` | Acil durum (17) |
| `PASSWORD_RESET` | Parola sıfırlandı (aktör: hesabın sahibi) |
| `VERIFICATION_SENT`, `EMAIL_VERIFIED` | E-posta doğrulama bağlantısı gönderildi / doğrulandı |
| `DATA_REQUEST_CREATED`, `DATA_REQUEST_DECIDED` | KVKK talebi (18) |
| `RETENTION_APPLIED` | Saklama görevi kayıt anonimleştirdi ya da sildi (aktör boş) |

`entityType`: `USER`, `DEPARTMENT`, `VISIT`, `VISITOR`, `QR_TOKEN`, `ATTENDANCE`, `ATTENDANCE_CORRECTION`, `LEAVE_REQUEST`, `PARCEL`, `RESOURCE`, `RESERVATION`, `REPORT`, `EMERGENCY`, `DATA_REQUEST`, `RETENTION`.

Audit kaydı ana işlemle aynı transaction içinde yazılır: işlem geri alınırsa audit kaydı da kalmaz. Metadata'ya parola, token ve QR değeri yazılmaz; yazılmaya çalışılırsa maskelenir.

---

## 21. Yetki özeti

| Uç nokta grubu | ADMIN | RECEPTION | DEPT_MANAGER | EMPLOYEE |
|---|:---:|:---:|:---:|:---:|
| `/auth/*`, `GET /users/me` | ✓ | ✓ | ✓ | ✓ |
| `/users` (yönetim) | ✓ | – | – | – |
| `GET /departments` | tam | sınırlı | sınırlı | sınırlı |
| `GET /departments/:id` | ✓ | – | kendi departmanı | – |
| `/departments` (yazma) | ✓ | – | – | – |
| `/visits` | hepsi | hepsi | departmanı | kendi |
| `/reception/*` | ✓ | ✓ | – | – |
| `/audit-logs` | ✓ | – | – | – |
| `/kiosk/*`, `GET /attendance/display-qr` | yalnızca kiosk anahtarı (`X-Kiosk-Key`) | | | |
| `POST /attendance/scan`, `GET /attendance/me`, kendi düzeltme talepleri | ✓ | ✓ | ✓ | ✓ |
| `GET /attendance`, düzeltme kararları | hepsi | – | departmanı | – |
| `/attendance/reviews`, `POST /attendance/:id/review` | ✓ | ✓ | – | – |
| `/leave-requests` (kendi talepleri) | ✓ | ✓ | ✓ | ✓ |
| `GET /leave-requests`, izin kararları | hepsi | – | departmanı | – |
| `/notifications` | kendi | kendi | kendi | kendi |
| `/parcels` (kayıt, liste, teslim, iade, iptal) | ✓ | ✓ | – | – |
| `GET /parcels/me` | kendi | kendi | kendi | kendi |
| `GET /resources`, takvim, müsaitlik | ✓ | ✓ | ✓ | ✓ |
| `/resources` (yazma) | ✓ | – | – | – |
| `/reservations` (oluşturma, kendi listesi, iptal, onay, .ics) | hepsi | kendi | kendi | kendi |
| `GET /reservations` | ✓ | – | – | – |
| `/reports/occupancy`, `/reports/summary` | hepsi | ziyaret, kargo | departmanı (ziyaret, devam) | – |
| `/reports/:type`, `/reports/:type/export` | hepsi | `visits`, `parcels` | departmanı: `visits`, `attendance` | – |
| `POST /auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email` | herkese açık | | | |
| `POST /users/:id/resend-verification` | ✓ | – | – | – |
| `POST /emergencies`, `POST /emergencies/:id/end`, geçmiş, rapor | ✓ | – | – | – |
| `GET /emergencies/active`, `GET /emergencies/:id`, işaretleme | ✓ | ✓ | – | – |
| `POST /data-requests` (kendisi için), `GET /data-requests/me` | ✓ | ✓ | ✓ | ✓ |
| `POST /data-requests` (ziyaretçi adına), `GET /data-requests/visitors` | ✓ | ✓ | – | – |
| `GET /data-requests`, karar | ✓ | – | – | – |
| `GET /data-requests/:id/export` | ✓ | kendi | kendi | kendi |
| `GET /data-requests/:id` | ✓ | kendi açtığı | kendi | kendi |
| `GET /users/admin` (Hafta 1'den kalan RBAC deneme ucu, veri döndürmez) | ✓ | – | – | – |

Bu tablo `backend/tests/integration/routeAccess.int.test.js` ile her CI çalışmasında doğrulanır: test bütün uç noktaları `app.js`'ten çıkarır, oturumsuz isteğin 401, her rolün 403 alıp almadığını tablodaki beklentiyle karşılaştırır; tabloya eklenmemiş yeni bir uç nokta testi kırmızıya düşürür. `/reports/*` uç noktalarında rapor rolü olmayan istek sorgu doğrulamasından önce 403 alır (#150).

Rol kontrolü sahiplik kontrolünün yerine geçmez: `/visits` uç noktaları herkese açıktır ama her istek [6.2'deki](#62-görme-kapsamı) kapsamla süzülür. Arayüzde bir butonu gizlemek güvenlik kontrolü değildir; sunucu her istekte yetkiyi yeniden doğrular.

---

## 22. Frontend entegrasyonu

- Bütün istekler `frontend/src/api/client.js` üzerinden gider. İstemci `401` alınca bir kez `POST /auth/refresh` dener ve isteği tekrarlar; yine olmazsa giriş ekranına döner.
- Hatalar `ApiError` olarak fırlatılır: `status`, `message` ve varsa `code`. Ekranlar `code`'a göre mesaj seçer; `code` yoksa HTTP durumuna göre genel mesaj gösterir (`403`, `404`, `429`, ağ hatası).
- `qrCodes` yalnızca oluşturma ve yeniden gönderme yanıtında gelir; ekranda bir kez gösterilir, saklanmaz.
- Tarihler arayüzde `Europe/Istanbul` saatine çevrilerek gösterilir; sunucuya saat dilimiyle gönderilir.
- Uygulama `http://localhost:5173` adresinden açılmalıdır (bkz. [3.2](#32-csrf-ve-origin-başlığı)).
- Backend kapalıyken `frontend/.env.local` içine `VITE_USE_MOCK=true` yazılarak sahte verilerle çalışılabilir (`frontend/src/api/mock*.js`).

---

## 23. Kararlar

Hafta 3 ekip kararları (milestone açıklamasında):

| No | Karar | Belgedeki yeri |
|---|---|---|
| K1 | Ziyaret başına iki tek kullanımlık QR (giriş, çıkış); sırayı durum makinesi zorlar | [7.2](#72-ziyaret-başına-iki-qr-k1) |
| K2 | Giriş penceresi başlangıç−30 dk … bitiş+30 dk; çıkış başlangıç−30 dk … bitiş+4 sa (#85 ile güncellendi) | [7.3](#73-geçerlilik-pencereleri-k2) |
| K3 | QR biçimi `aos1.<tokenId>.<secret>`, veritabanında yalnızca `SHA-256(secret)` | [7.1](#71-biçim-k3) |
| K4 | Kiosk giriş yapmaz; kayıt `PLANNED` açılır, giriş resepsiyonda | [9.3](#93-post-kioskwalk-ins) |
| K5 | Hata gövdesi `{ message, code }` | [2.1](#21-biçim-k5) |
| K6 | `routes/` + `services/`, Zod doğrulama, audit transaction içinde | [17.2](#202-olaylar) |
| K7 | Her davet yeni ziyaretçi kaydı, e-posta zorunlu | [6.4](#64-post-visits--davet-oluştur) |

Hafta 4 önerilen kararları (milestone açıklamasında; PR #181 incelemesiyle kabul edildi):

| No | Karar | Belgedeki yeri |
|---|---|---|
| K8 | Kiosk cihaz anahtarı `X-Kiosk-Key` başlığında, veritabanında `SHA-256`; cihaz başına hız sınırı | [9.1](#91-cihaz-kimliği-k8) |
| K9 | Devam QR'ı ~30 sn ömürlü, HMAC imzalı, veritabanına yazılmaz | [10.1](#101-devam-qrı-k9) |
| K10 | Ofis yarıçapı 150 m; kesinlik 100 m'den kötüyse belirsiz → resepsiyon incelemesi; koordinat saklanmaz | [10.2](#102-post-attendancescan) |
| K11 | Yalnızca uygulama içi bildirim, 60 sn sorgulama; Socket.IO/FCM sonra | [12](#12-bildirimler) |

Hafta 5 önerilen kararları (milestone açıklamasında; PR #181 incelemesiyle kabul edildi):

| No | Karar | Belgedeki yeri |
|---|---|---|
| K12 | Rezervasyon aralığı yarı açık `[başlangıç, bitiş)`; çakışma `btree_gist` `EXCLUDE` kısıtıyla yalnızca `ACTIVE` kayıtlar arasında yasak | [15.2](#152-çakışma-k12-res-03) |
| K13 | Kargo `WAITING` → `DELIVERED` \| `RETURNED` \| `CANCELLED`; teslimde zaman ve teslim alan zorunlu | [13.1](#131-durumlar-k13) |
| K14 | Başlangıçtan 15 dk sonra kullanım onayı yoksa otomatik iptal | [15.4](#154-kullanım-onayı-ve-otomatik-iptal-k14-res-04) |
| K15 | Bakımdaki / kullanım dışı kaynağa yeni rezervasyon alınmaz; mevcutlar otomatik iptal edilmez | [14](#14-oda-ve-masalar) |

Hafta 6 önerilen kararları (milestone açıklamasında; PR #181 incelemesiyle kabul edildi):

| No | Karar | Belgedeki yeri |
|---|---|---|
| K16 | Rapor kapsamı role göre: ADMIN hepsi; yönetici yalnızca departmanı (ziyaret, devam, doluluk); resepsiyon ziyaret, kargo, doluluk; çalışan yok | [16.2](#162-kapsam-k16) |
| K17 | Raporlarda yalnızca ad ve departman; en fazla 92 gün ve 5000 satır; her dışa aktarma audit'e yazılır | [16.1](#161-uç-noktalar) |
| K18 | İçeride sayımı bugün açılmış kayıtlarla; oda kullanımı iş günleri 08:00–18:00 | [16.3](#163-tanımlar-k18) |
| K19 | Excel `fflate` üstünde kendi yazıcımızla, PDF `pdfkit` + DejaVu Sans ile | [16.4](#164-dosya-biçimleri-k19) |

Hafta 7 önerilen kararları (milestone açıklamasında; PR #181 incelemesiyle kabul edildi; K23 ve K24'ün hukuki uygunluğu KVKK danışmanı görüşü bekliyor):

| No | Karar | Belgedeki yeri |
|---|---|---|
| K20 | Acil durumu yalnızca ADMIN başlatır ve bitirir; tek açık olay; liste başlatma anındaki anlık görüntü; ADMIN ve RECEPTION işaretler; sorumluluk reddi her zaman görünür | [17.1](#171-kurallar) |
| K21 | Parola sıfırlama bağlantısı 30 dk, tek kullanımlık, yalnızca SHA-256 özeti saklanır; her e-postada aynı yanıt; IP ve hesap sınırı; sıfırlamada tüm oturumlar kapanır | [3.7](#37-parola-sıfırlama-k21) |
| K22 | E-posta doğrulama bağlantısı 24 saat; doğrulanmamış hesap giriş yapamaz (`403 EMAIL_NOT_VERIFIED`); ADMIN yeniden gönderir; eski ve seed hesapları doğrulanmış sayılır | [3.8](#38-e-posta-doğrulama-k22) |
| K23 | Ziyaretçi kimlik bilgileri 365 gün sonra anonimleşir; giriş denemeleri 90, okunmuş bildirimler 180, kapanmış oturumlar 30 gün sonra silinir; denetim kaydı silinmez; süreler `.env`'de | [19](#19-saklama-ve-anonimleştirme) |
| K24 | Çalışan kendisi için, resepsiyon/ADMIN ziyaretçi adına KVKK talebi açar; ADMIN 30 gün içinde karar verir; erişim JSON döküm; silme anonimleştirme olarak, denetim izi kalır | [18.1](#181-kurallar) |

---

## 24. Henüz uygulanmayanlar

Aşağıdakiler önceki taslakta vardı ama kodda **yoktur**. Frontend kullanmamalı; uygulandıklarında bu belgeye taşınacaklar.

- **Ayrı ziyaretçi ve QR uç noktaları** (`/visitors`, `/qr-tokens`): Gerek kalmadı. Ziyaretçi davetle, QR'lar davet ve yeniden göndermeyle oluşur; doğrulama ve tüketme resepsiyon taramasındadır.
- **`GET /departments/:id/users`**: Yok. Departmandaki kullanıcılar `GET /users` ile listelenir (yalnızca ADMIN).
- **Liste sıralama parametreleri** (`sortBy`, `sortOrder`): Yok; her liste sabit sırada döner.
- **Kullanıcı ve departman hatalarında `code`**: Şimdilik yalnızca `message` dönüyor.
- **Bildirim tercihleri** (NTF-05) ve anlık gönderim (Socket.IO / FCM): uygulanmadı. Özellik geliştirme Hafta 7 sonunda durdu; bildirimler 60 sn'lik sorguyla gelir (K11). Kullanılmayan `socket.io` paketi Hafta 8'de kaldırıldı (#153).
- **Rezervasyon analitiği** (RES-07; kaynak başına doluluk, en çok kullanılan oda): Hafta 6'da yalnızca toplam oda kullanım oranı var (16.3).
- **Zamanlanmış rapor e-postası** ve CSV: yok; raporlar ekrandan indirilir.
- **Tekrarlayan rezervasyon** ve hafta görünümü: kapsam dışı; takvim gün görünümüdür.
- **Oturum açıkken parola değiştirme** (profil ekranından): yok; parola "Parolamı unuttum" akışıyla değiştirilir (3.7).
- **Acil durumda SMS / anlık bildirim, alarm veya turnike entegrasyonu**: yok; bildirim uygulama içidir, ekran 10 sn'de bir tazelenir (17).
- **Kendi kendine kayıt** (self-servis hesap açma): yok; hesapları `ADMIN` açar (3.8).
- **KVKK talebinde otomatik düzeltme**: yok; düzeltme ilgili ekrandan elle yapılır, talep notla onaylanır (18.1).

---

## 25. Değişiklik geçmişi

| Sürüm | Tarih | Açıklama |
|---|---|---|
| 0.10 | 2026-12-14 | Güvenlik taraması düzeltmeleri (#180, PR #181): hesap kilidi e-posta ve IP çiftine bağlı, hesap başına toplam sınır, sıfırlama sayacı sıfırlar (3); ziyaret penceresi sınırları `VISIT_TOO_FAR_AHEAD`, `VISIT_TOO_LONG` (6.4); `RESEND_LIMIT_REACHED`, `DAILY_INVITATION_LIMIT`, `RESERVATION_LIMIT_REACHED`, `DELIVERY_BEFORE_ARRIVAL`; tarama kayıtlarında IP yalnızca ADMIN ve RECEPTION'a (6.6); KVKK silmenin kapsamı. K8–K24 PR #181 incelemesiyle kabul edildi (23) |
| 0.9 | 2026-12-13 | Hafta 9 (#172): roller yetki kontrolünde her istekte veritabanından okunur; rol değişikliği hemen etkilidir (3). Sabit sınırlı on liste ucu `truncated` ve `limit` döner (1.3) |
| 0.8 | 2026-12-13 | Hafta 9 (#168): OpenAPI 3.1 belgesi (`openapi.yaml`) eklendi ve bu belgeyle karşılaştırıldı. Koda göre düzeltilenler: `GET /health` eklendi (1.1); `success: true` alanının yalnızca resepsiyonda değil çoğu modülde döndüğü yazıldı (1.3). Karşılaştırma uç listesi ve `success` alanı düzeyinde yapıldı; uç listesi kodla aynı çıktı. `x-roles` yetki taramasının beklenen tablosuyla (`backend/tests/support/routeRoles.js`) aynıdır; alan düzeyindeki gövde şemaları ayrıca karşılaştırılmadı |
| 0.7 | 2026-12-11 | Hafta 7: parola sıfırlama ve e-posta doğrulama (3.7, 3.8), girişte `403 EMAIL_NOT_VERIFIED`, kullanıcı nesnesinde `emailVerifiedAt`, acil durum (17), KVKK talepleri (18), saklama ve anonimleştirme (19), yeni hata kodları, bildirim türleri, audit olayları ve yetki satırları, K20–K24 önerileri. Eski 17–22 bölümleri 20–25 oldu |
| 0.6 | 2026-12-11 | Hafta 6: dashboard ve raporlar (Bölüm 16), rapor hata kodları, `REPORT_EXPORTED` audit olayı ve `REPORT` kaynak türü, yetki satırları, K16–K19 önerileri. Eski 16–21 bölümleri 17–22 oldu |
| 0.5.1 | 2026-12-11 | Genel kontrol düzeltmeleri: yönetici ziyaret kapsamı (6.2), düzeltme talebinde `CHECK_OUT_REQUIRED` / `CORRECTION_OUTDATED`, onay bildirimlerinin bağlantısı alıcıya göre (`/manager/approvals` ya da `/admin/approvals`), eşzamanlı refresh toleransı (30 sn) |
| 0.5 | 2026-12-11 | Hafta 5: kargo, oda/masa, rezervasyon (Bölüm 13–15), yeni hata kodları, bildirim türleri ve audit olayları, K12–K15 önerileri. Eski 13–18 bölümleri 16–21 oldu |
| 0.4 | 2026-12-08 | Hafta 4: kiosk, çalışan devamı, izin talepleri, bildirimler (Bölüm 9–12), yeni hata kodları, K8–K11 önerileri, `ALLOWED_ORIGINS` (#86). Eski 9–14 bölümleri 13–18 oldu |
| 0.3 | 2026-12-08 | Belge çalışan koda göre yeniden yazıldı (#67): gerçek uç noktalar ve gövdeler, `{ message, code }` hata biçimi, hata kodu tablosu, CSRF/`Origin` kuralı, ziyaret/davet/resepsiyon, K1–K7. Uygulanmayan uç noktalar ayrı bölüme alındı |
| 0.2 | 2026-11-03 | Rol adları Prisma/seed ile eşitlendi: `RECEPTION`, `DEPT_MANAGER` |
| 0.1 | 2026-10-31 | İlk taslak |
