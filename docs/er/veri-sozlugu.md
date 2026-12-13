# Smart Office (AOS) – Veri Sözlüğü

**Issue:** [#169](https://github.com/Smart-Office-AOS/smart-office-aos/issues/169) · **SRS:** MNT-04, REL-04, REL-05 · **İlgili belgeler:** [ER diyagramı](er-diagram.md), [API sözleşmesi](../api/api-sozlesmesi.md) (saklama 19, KVKK 18), [`schema.prisma`](../../backend/prisma/schema.prisma)

Bu belge veritabanındaki 27 tabloyu, 240 alanı ve 23 enum'u anlatır. Tablo ve alan listesi, türler, boş olabilirlik ve enum değerleri `backend/tests/dataDictionary.test.js` tarafından `schema.prisma` ile karşılaştırılır. Şemada bir alan eklenir, silinir ya da türü değişirse test bu belge güncellenene kadar kırılır. Aynı test ER diyagramındaki varlık ve alanları da şemayla karşılaştırır (bkz. [Doğrulama](#9-doğrulama)).

Türler, boş olabilirlik, anahtarlar, `CHECK`/`EXCLUDE` kısıtları ve indeksler bütün göçleri uygulanmış bir PostgreSQL 16 veritabanının kataloğundan (`information_schema.columns`, `pg_constraint`, `pg_indexes`) alındı. Ham SQL ile eklenen kısıtlar `schema.prisma`'da görünmez; yalnızca göç dosyalarında ve katalogda vardır.

## İçindekiler

1. [Genel kurallar](#1-genel-kurallar)
2. [Tarih ve saat kuralı](#2-tarih-ve-saat-kuralı)
3. [Tablo özeti](#3-tablo-özeti)
4. [Tablolar](#4-tablolar)
5. [Enum'lar](#5-enumlar)
6. [Durum makineleri](#6-durum-makineleri)
7. [Kişisel veri ve saklama](#7-kişisel-veri-ve-saklama)
8. [Göçler](#8-göçler)
9. [Doğrulama](#9-doğrulama)

## 1. Genel kurallar

- **Adlandırma:** Prisma model adı tekil ve PascalCase (`User`), tablo adı çoğul ve snake_case (`users`, `@@map`). Sütun adları Prisma alan adıyla aynıdır (camelCase, ör. `"createdAt"`); SQL'de çift tırnakla yazılır.
- **Kimlikler:** Bütün birincil anahtarlar `text` türünde UUID'dir. Değeri veritabanı değil Prisma istemcisi üretir (`uuid()`); sütunun veritabanında varsayılanı yoktur. Tek istisna `user_roles` tablosudur: birincil anahtarı `userId` + `roleId` bileşimidir.
- **Varsayılanlar:** "Varsayılan" sütununda `now()` ve sabit değerler (enum, `false`, `0`, `[]`) veritabanında da varsayılandır. `uuid()` ve `@updatedAt` yalnızca Prisma istemcisinde uygulanır; uygulama dışından yazılan satırda bu değerler verilmelidir.
- **Boş olabilirlik:** "Boş" sütunu veritabanındaki `NULL` iznini gösterir (`information_schema.columns.is_nullable`).
- **Gizli değerler:** Parola, yenileme belirteci, QR değeri, kiosk anahtarı ve hesap bağlantısı belirteci hiçbir zaman düz saklanmaz. Parola bcrypt ile, diğerleri SHA-256 ile özetlenir (`passwordHash`, `refreshTokenHash`, `tokenHash`, `keyHash`).
- **Silme:** Uygulama iş kayıtlarını silmez; durum alanıyla kapatır (iptal, pasif, `ENDED`). Satır silen yalnızca saklama görevi ve KVKK silme talebidir (bkz. [7](#7-kişisel-veri-ve-saklama)). Yabancı anahtarların silme kuralları (`CASCADE`, `SET NULL`, `RESTRICT`) her tablonun altında yazılıdır.
- **"Kişisel veri" sütunu:** KVKK erişim dökümünün (`dataRequestService.buildEmployeeExport`, `buildVisitorExport`) ve anonimleştirmenin (`retentionService.anonymizeVisitor`, `anonymizeUser`) kişisel saydığı alanlar, ayrıca kişiyi tanımlayabilen IP adresi ve tarayıcı bilgisi işaretlidir. Yabancı anahtarlar (ör. `userId`) kişiye bağlantıdır ama kendileri kişisel veri olarak işaretlenmemiştir.

## 2. Tarih ve saat kuralı

REL-05: zamanlar UTC saklanır, ekranlarda `Europe/Istanbul` saatiyle gösterilir.

- **Zaman damgaları:** 75 sütunun türü `timestamp(3) without time zone`'dur (Prisma `DateTime` varsayılanı). Sütunun kendisi saat dilimi bilgisi taşımaz; Prisma her zaman UTC yazar ve okur, API ISO 8601 biçiminde `Z` ile döner. Veritabanına elle sorgu yazarken değerlerin UTC olduğu unutulmamalıdır.
- **Yalnızca tarih:** 3 sütun `date` türündedir: `attendance_records.workDate`, `leave_requests.startDate`, `leave_requests.endDate`.
  - `workDate`, girişin **İstanbul** takvim günüdür. `backend/src/utils/istanbulTime.js` içindeki `istanbulDate()` anı sabit UTC+3 ile kaydırıp günü alır (Türkiye 2016'dan beri yaz saati uygulamıyor) ve `YYYY-MM-DDT00:00:00Z` olarak yazar. Örnek: 23:30 UTC'de yapılan giriş ertesi günün kaydıdır.
  - İzin tarihleri kullanıcının seçtiği takvim günüdür; saat dilimi dönüşümü yapılmaz (`leaveService`, `YYYY-MM-DD` → `T00:00:00Z`). `endDate` dahildir.
- **Gün sınırları:** "Bugün" ve rapor aralıkları da İstanbul gününe göre hesaplanır (`istanbulDayStart()`).

## 3. Tablo özeti

| Tablo | Model | Hafta | Amaç |
|---|---|---|---|
| [`roles`](#roles-role) | Role | Hafta 1–2 | Sistemdeki dört rol. |
| [`users`](#users-user) | User | Hafta 1–2 | Çalışan hesapları. |
| [`user_roles`](#user_roles-userrole) | UserRole | Hafta 1–2 | Kullanıcı–rol eşlemesi (çoka çok). |
| [`sessions`](#sessions-session) | Session | Hafta 1–2 | Yenileme belirteci oturumları. |
| [`login_attempts`](#login_attempts-loginattempt) | LoginAttempt | Hafta 1–2 | Giriş denemeleri: hesap kilidi ve IP sınırı için. |
| [`departments`](#departments-department) | Department | Hafta 1–2 | Departmanlar ve yöneticileri. |
| [`visitors`](#visitors-visitor) | Visitor | Hafta 3 | Ziyaretçi kişi kaydı. |
| [`visits`](#visits-visit) | Visit | Hafta 3 | Bir ziyaret: davetle (`INVITED`) ya da kioskta/resepsiyonda davetsiz (`WALK_IN`) oluşur. |
| [`invitations`](#invitations-invitation) | Invitation | Hafta 3 | Davet e-postasının durumu. |
| [`qr_tokens`](#qr_tokens-qrtoken) | QrToken | Hafta 3 | Ziyaret başına giriş ve çıkış QR'ları. |
| [`qr_scan_logs`](#qr_scan_logs-qrscanlog) | QrScanLog | Hafta 3 | Her QR tarama denemesi: başarılı, reddedilen ve gerekçeli elle işlem. |
| [`audit_logs`](#audit_logs-auditlog) | AuditLog | Hafta 1–2 | Denetim kaydı: kim, neyi, ne zaman değiştirdi. |
| [`kiosk_devices`](#kiosk_devices-kioskdevice) | KioskDevice | Hafta 4 | Kiosk tabletleri. |
| [`notice_versions`](#notice_versions-noticeversion) | NoticeVersion | Hafta 4 | KVKK aydınlatma ve İSG metinlerinin sürümleri. |
| [`visitor_consents`](#visitor_consents-visitorconsent) | VisitorConsent | Hafta 4 | Ziyaretçinin bir metin sürümüne verdiği onay (KSK-02, PRV-01). |
| [`attendance_records`](#attendance_records-attendancerecord) | AttendanceRecord | Hafta 4 | Çalışanın bir giriş-çıkış çifti. |
| [`attendance_corrections`](#attendance_corrections-attendancecorrection) | AttendanceCorrection | Hafta 4 | Çalışanın hatalı devam kaydı için düzeltme talebi. |
| [`leave_requests`](#leave_requests-leaverequest) | LeaveRequest | Hafta 4 | İzin talepleri. |
| [`notifications`](#notifications-notification) | Notification | Hafta 4 | Uygulama içi bildirim. |
| [`parcels`](#parcels-parcel) | Parcel | Hafta 5 | Resepsiyonun kabul ettiği kargo. |
| [`resources`](#resources-resource) | Resource | Hafta 5 | Rezerve edilebilir oda ya da masa (RES-01). |
| [`reservations`](#reservations-reservation) | Reservation | Hafta 5 | Oda ve masa rezervasyonu. |
| [`account_tokens`](#account_tokens-accounttoken) | AccountToken | Hafta 7 | Parola sıfırlama ve e-posta doğrulama bağlantıları. |
| [`emergency_events`](#emergency_events-emergencyevent) | EmergencyEvent | Hafta 7 | Acil durum olayı. |
| [`emergency_people`](#emergency_people-emergencyperson) | EmergencyPerson | Hafta 7 | Olay başladığında içeride görünen kişinin anlık görüntüsü (EMG-02). |
| [`emergency_status_changes`](#emergency_status_changes-emergencystatuschange) | EmergencyStatusChange | Hafta 7 | Kişi durumlarının değişiklik geçmişi (EMG-05). |
| [`data_requests`](#data_requests-datarequest) | DataRequest | Hafta 7 | KVKK veri talepleri (erişim, düzeltme, silme). |

## 4. Tablolar

Her tablonun altında alanlar, anahtarlar, kısıtlar ve indeksler vardır. "Kişisel veri" sütununun ölçütü 1. bölümde, saklama kuralları 7. bölümde özetlenmiştir.

### `roles` (Role)

Sistemdeki dört rol. Kayıtları göç değil seed ya da `scripts/bootstrap.js` oluşturur.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** Silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `name` | `text` | Hayır | — | Rol adı: `ADMIN`, `RECEPTION`, `DEPT_MANAGER`, `EMPLOYEE` (benzersiz) | — |
| `description` | `text` | Evet | — | Rolün kısa açıklaması | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `roles_name_key` | `UNIQUE btree (name)` | Benzersizlik |

### `users` (User)

Çalışan hesapları. Hesabı `ADMIN` açar; kendi kendine kayıt yoktur.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** Hesap silinmez, pasife alınır. KVKK silme talebi onaylanınca ad, e-posta, telefon, e-posta doğrulama zamanı ve parola özeti anonimleşir; oturumlar, hesap bağlantıları, bildirimler ve giriş denemeleri silinir (sözleşme 18.1).

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `email` | `text` | Hayır | — | Giriş e-postası; benzersiz | Evet |
| `passwordHash` | `text` | Hayır | — | Parolanın bcrypt özeti (12 tur); düz metin parola saklanmaz | Evet |
| `firstName` | `text` | Hayır | — | Ad | Evet |
| `lastName` | `text` | Hayır | — | Soyad | Evet |
| `phone` | `text` | Evet | — | Telefon | Evet |
| `status` | [`UserStatus`](#enum-userstatus) | Hayır | `ACTIVE` | `ACTIVE` ya da `INACTIVE`; pasif hesap giriş yapamaz ve her istekte denetlenir (AUTH-10) | — |
| `emailVerifiedAt` | `timestamp(3)` | Evet | — | E-posta adresinin doğrulandığı zaman; boşsa giriş `403 EMAIL_NOT_VERIFIED` | Evet |
| `departmentId` | `text` | Evet | — | Üyesi olduğu departman (→ `departments.id`) | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `departmentId` → `departments.id`, silmede `SET NULL`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `users_departmentId_idx` | `btree ("departmentId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |
| `users_email_key` | `UNIQUE btree (email)` | Benzersizlik |

### `user_roles` (UserRole)

Kullanıcı–rol eşlemesi (çoka çok). Bir kullanıcının birden çok rolü olabilir.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** Kullanıcıyla birlikte kalır.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `userId` | `text` | Hayır | — | Kullanıcı (birincil anahtarın parçası; → `users.id`) | — |
| `roleId` | `text` | Hayır | — | Rol (birincil anahtarın parçası; → `roles.id`) | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `userId` + `roleId`
- Yabancı anahtar: `roleId` → `roles.id`, silmede `RESTRICT`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`

### `sessions` (Session)

Yenileme belirteci oturumları. Her girişte bir satır; yenilemede belirteç döner (rotation).

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** İptal edilmiş ya da süresi dolmuş oturum 30 gün sonra silinir (`RETENTION_SESSION_DAYS`).

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `userId` | `text` | Hayır | — | Oturum sahibi (→ `users.id`) | — |
| `refreshTokenHash` | `text` | Hayır | — | Yenileme belirtecinin SHA-256 özeti; belirtecin kendisi saklanmaz (benzersiz) | — |
| `userAgent` | `text` | Evet | — | Tarayıcı bilgisi | Evet |
| `ipAddress` | `text` | Evet | — | Oturumu açan IP adresi | Evet |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `expiresAt` | `timestamp(3)` | Hayır | — | Oturumun bitiş zamanı (7 gün) | — |
| `revokedAt` | `timestamp(3)` | Evet | — | Çıkış ya da iptal zamanı; doluysa oturum geçersiz | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `sessions_refreshTokenHash_key` | `UNIQUE btree ("refreshTokenHash")` | Benzersizlik |
| `sessions_userId_idx` | `btree ("userId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |

### `login_attempts` (LoginAttempt)

Giriş denemeleri: hesap kilidi ve IP sınırı için.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** 90 gün sonra silinir (`RETENTION_LOGIN_ATTEMPT_DAYS`).

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `email` | `text` | Hayır | — | Denenen e-posta (hesap olmasa da yazılır) | Evet |
| `userId` | `text` | Evet | — | E-posta bir hesaba aitse o hesap (→ `users.id`) | — |
| `ipAddress` | `text` | Evet | — | Denemenin geldiği IP adresi | Evet |
| `success` | `boolean` | Hayır | — | Giriş başarılı mı | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `userId` → `users.id`, silmede `SET NULL`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `login_attempts_email_createdAt_idx` | `btree (email, "createdAt")` | `email` için zamana göre sıralı listeleme |
| `login_attempts_ipAddress_createdAt_idx` | `btree ("ipAddress", "createdAt")` | `ipAddress` için zamana göre sıralı listeleme |

### `departments` (Department)

Departmanlar ve yöneticileri. Yönetici, departmanın üyesi ve `DEPT_MANAGER` rolünde olmalıdır.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** Silinmez; pasife alınabilir.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `name` | `text` | Hayır | — | Departman adı; benzersiz | — |
| `isActive` | `boolean` | Hayır | `true` | Pasif departman yalnızca `ADMIN`'e listelenir | — |
| `managerId` | `text` | Evet | — | Departman yöneticisi (boş olabilir) (→ `users.id`) | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `managerId` → `users.id`, silmede `SET NULL`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `departments_managerId_idx` | `btree ("managerId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |
| `departments_name_key` | `UNIQUE btree (name)` | Benzersizlik |

### `visitors` (Visitor)

Ziyaretçi kişi kaydı. Aynı kişi birden çok ziyarette aynı satırı kullanabilir.

- **Göç:** Hafta 3, `20261030075924_init`
- **Saklama:** Son ziyaretinin bitişinden 365 gün sonra ad, e-posta ve telefon anonimleşir (`RETENTION_VISITOR_DAYS`); açık ziyareti olana dokunulmaz. KVKK silme talebi de aynı anonimleştirmeyi yapar. Satır silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `fullName` | `text` | Hayır | — | Ad soyad; anonimleşince "Anonim ziyaretçi" | Evet |
| `email` | `text` | Evet | — | E-posta; anonimleşince boş | Evet |
| `phone` | `text` | Evet | — | Telefon; anonimleşince boş | Evet |
| `company` | `text` | Evet | — | Şirket | Evet |
| `anonymizedAt` | `timestamp(3)` | Evet | — | Anonimleştirme zamanı; doluysa kişisel alanlar boştur | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `visitors_email_idx` | `btree (email)` | `email` ile süzme |

### `visits` (Visit)

Bir ziyaret: davetle (`INVITED`) ya da kioskta/resepsiyonda davetsiz (`WALK_IN`) oluşur.

- **Göç:** Hafta 3, `20261030075924_init`
- **Saklama:** Silinmez (raporlar için); ziyaretçinin kişisel alanları `visitors` tarafında anonimleşir.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `visitorId` | `text` | Hayır | — | Ziyaretçi (→ `visitors.id`) | — |
| `hostId` | `text` | Hayır | — | Ev sahibi çalışan (→ `users.id`) | — |
| `source` | [`VisitSource`](#enum-visitsource) | Hayır | `INVITED` | `INVITED` ya da `WALK_IN` | — |
| `purpose` | `text` | Hayır | — | Ziyaret amacı | — |
| `scheduledStart` | `timestamp(3)` | Hayır | — | Planlanan başlangıç | — |
| `scheduledEnd` | `timestamp(3)` | Hayır | — | Planlanan bitiş | — |
| `status` | [`VisitStatus`](#enum-visitstatus) | Hayır | `PLANNED` | Ziyaret durumu (durum makinesi aşağıda) | — |
| `checkedInAt` | `timestamp(3)` | Evet | — | Giriş zamanı | — |
| `checkedOutAt` | `timestamp(3)` | Evet | — | Çıkış zamanı | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `hostId` → `users.id`, silmede `RESTRICT`
- Yabancı anahtar: `visitorId` → `visitors.id`, silmede `RESTRICT`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `visits_hostId_scheduledStart_idx` | `btree ("hostId", "scheduledStart")` | `hostId` için zamana göre sıralı listeleme |
| `visits_status_scheduledStart_idx` | `btree (status, "scheduledStart")` | `status` için zamana göre sıralı listeleme |
| `visits_visitorId_idx` | `btree ("visitorId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |

### `invitations` (Invitation)

Davet e-postasının durumu. Ziyaret başına en fazla bir; davetsiz ziyaretlerde yoktur.

- **Göç:** Hafta 3, `20261030075924_init`
- **Saklama:** Ziyaretle birlikte kalır.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `visitId` | `text` | Hayır | — | Ziyaret; benzersiz (→ `visits.id`) | — |
| `status` | [`InvitationStatus`](#enum-invitationstatus) | Hayır | `PENDING` | `PENDING`, `SENT`, `CANCELLED`, `EXPIRED` | — |
| `sentAt` | `timestamp(3)` | Evet | — | Son başarılı gönderim zamanı; gönderim başarısızsa boş kalır | — |
| `resendCount` | `integer` | Hayır | `0` | Yeniden gönderim sayısı | — |
| `cancelledAt` | `timestamp(3)` | Evet | — | İptal zamanı | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `visitId` → `visits.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `invitations_visitId_key` | `UNIQUE btree ("visitId")` | Benzersizlik |

### `qr_tokens` (QrToken)

Ziyaret başına giriş ve çıkış QR'ları. QR'ın kendisi değil SHA-256 özeti saklanır; QR içinde kişisel veri yoktur.

- **Göç:** Hafta 3, `20261030075924_init`
- **Saklama:** Ziyaretle birlikte kalır; süresi dolanlar `EXPIRED` olur.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `visitId` | `text` | Hayır | — | Ziyaret (→ `visits.id`) | — |
| `type` | [`QrTokenType`](#enum-qrtokentype) | Hayır | — | `CHECK_IN` ya da `CHECK_OUT` | — |
| `tokenHash` | `text` | Hayır | — | QR değerinin SHA-256 özeti; benzersiz | — |
| `validFrom` | `timestamp(3)` | Hayır | — | Geçerlilik başlangıcı | — |
| `validUntil` | `timestamp(3)` | Hayır | — | Geçerlilik bitişi | — |
| `status` | [`QrTokenStatus`](#enum-qrtokenstatus) | Hayır | `ACTIVE` | `ACTIVE`, `USED`, `REVOKED`, `EXPIRED` | — |
| `usedAt` | `timestamp(3)` | Evet | — | Kullanıldığı zaman (tek kullanım) | — |
| `revokedAt` | `timestamp(3)` | Evet | — | İptal ya da yeniden gönderimle geçersiz kılındığı zaman | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `visitId` → `visits.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `qr_tokens_status_validUntil_idx` | `btree (status, "validUntil")` | `status`, `validUntil` ile süzme |
| `qr_tokens_tokenHash_key` | `UNIQUE btree ("tokenHash")` | Benzersizlik |
| `qr_tokens_visitId_type_idx` | `btree ("visitId", type)` | `visitId`, `type` ile süzme |

### `qr_scan_logs` (QrScanLog)

Her QR tarama denemesi: başarılı, reddedilen ve gerekçeli elle işlem.

- **Göç:** Hafta 3, `20261030075924_init`
- **Saklama:** Silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `qrTokenId` | `text` | Evet | — | Tanınan QR; bilinmeyen ya da sahte QR'da boş (→ `qr_tokens.id`) | — |
| `scannedById` | `text` | Evet | — | Taramayı yapan resepsiyon kullanıcısı (→ `users.id`) | — |
| `scanType` | [`QrTokenType`](#enum-qrtokentype) | Hayır | — | Giriş ya da çıkış taraması | — |
| `result` | [`ScanResult`](#enum-scanresult) | Hayır | — | Sonuç (`SUCCESS`, `REJECTED_*`, `MANUAL_OVERRIDE`) | — |
| `reason` | `text` | Evet | — | Elle işlemde zorunlu gerekçe | — |
| `ipAddress` | `text` | Evet | — | Taramanın geldiği IP adresi | Evet |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `qrTokenId` → `qr_tokens.id`, silmede `SET NULL`
- Yabancı anahtar: `scannedById` → `users.id`, silmede `SET NULL`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `qr_scan_logs_createdAt_idx` | `btree ("createdAt")` | Zaman aralığı sorguları (ör. saklama görevi, listeler) |
| `qr_scan_logs_qrTokenId_idx` | `btree ("qrTokenId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |

### `audit_logs` (AuditLog)

Denetim kaydı: kim, neyi, ne zaman değiştirdi. Olay adları sözleşmenin 20.2 bölümündedir.

- **Göç:** Hafta 1–2, `20261030075924_init`
- **Saklama:** Hiçbir zaman silinmez. `metadata` alanına kişisel veri yazılmaz; yalnızca kimlik, durum ve sayılar.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `actorId` | `text` | Evet | — | İşlemi yapan kullanıcı; sistem işlerinde boş (→ `users.id`) | — |
| `action` | `text` | Hayır | — | Olay adı (ör. `USER_CREATED`, `VISIT_CANCELLED`) | — |
| `entityType` | `text` | Hayır | — | Kayıt türü (ör. `USER`, `VISIT`, `REPORT`) | — |
| `entityId` | `text` | Evet | — | Kaydın kimliği | — |
| `metadata` | `jsonb` | Evet | — | Olaya göre ek bilgi (JSON) | — |
| `ipAddress` | `text` | Evet | — | İsteğin geldiği IP adresi | Evet |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `actorId` → `users.id`, silmede `SET NULL`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `audit_logs_actorId_createdAt_idx` | `btree ("actorId", "createdAt")` | `actorId` için zamana göre sıralı listeleme |
| `audit_logs_createdAt_idx` | `btree ("createdAt")` | Zaman aralığı sorguları (ör. saklama görevi, listeler) |
| `audit_logs_entityType_entityId_idx` | `btree ("entityType", "entityId")` | `entityType`, `entityId` ile süzme |

### `kiosk_devices` (KioskDevice)

Kiosk tabletleri. Anahtarın kendisi değil SHA-256 özeti saklanır (`npm run kiosk:create`).

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez; pasife alınabilir.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `name` | `text` | Hayır | — | Cihaz adı | — |
| `keyHash` | `text` | Hayır | — | Cihaz anahtarının SHA-256 özeti; benzersiz | — |
| `isActive` | `boolean` | Hayır | `true` | Pasif cihazın anahtarı kabul edilmez | — |
| `lastSeenAt` | `timestamp(3)` | Evet | — | Son istek zamanı (her istekte değil, belli aralıklarla yazılır) | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `kiosk_devices_keyHash_key` | `UNIQUE btree ("keyHash")` | Benzersizlik |

### `notice_versions` (NoticeVersion)

KVKK aydınlatma ve İSG metinlerinin sürümleri. Metin değişince yeni satır eklenir, eskisi değişmez.

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez (verilen onayın hangi metne verildiği her zaman görünür).

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `type` | [`NoticeType`](#enum-noticetype) | Hayır | — | `KVKK` ya da `ISG` | — |
| `version` | `text` | Hayır | — | Sürüm etiketi; tür içinde benzersiz | — |
| `title` | `text` | Hayır | — | Başlık | — |
| `body` | `text` | Hayır | — | Metin | — |
| `publishedAt` | `timestamp(3)` | Hayır | `now()` | Yayın zamanı; türün en yenisi geçerlidir | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `notice_versions_type_publishedAt_idx` | `btree (type, "publishedAt")` | `type` için zamana göre sıralı listeleme |
| `notice_versions_type_version_key` | `UNIQUE btree (type, version)` | Benzersizlik |

### `visitor_consents` (VisitorConsent)

Ziyaretçinin bir metin sürümüne verdiği onay (KSK-02, PRV-01).

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez; ziyaretçi anonimleşince kimse ile eşleşmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `visitorId` | `text` | Hayır | — | Onayı veren ziyaretçi (→ `visitors.id`) | — |
| `visitId` | `text` | Evet | — | Onayın verildiği ziyaret (→ `visits.id`) | — |
| `noticeVersionId` | `text` | Hayır | — | Onaylanan metin sürümü (→ `notice_versions.id`) | — |
| `source` | [`ConsentSource`](#enum-consentsource) | Hayır | — | `KIOSK` ya da `RECEPTION` | — |
| `kioskDeviceId` | `text` | Evet | — | Kioskta verildiyse cihaz (→ `kiosk_devices.id`) | — |
| `acceptedAt` | `timestamp(3)` | Hayır | `now()` | Onay zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `kioskDeviceId` → `kiosk_devices.id`, silmede `SET NULL`
- Yabancı anahtar: `noticeVersionId` → `notice_versions.id`, silmede `RESTRICT`
- Yabancı anahtar: `visitId` → `visits.id`, silmede `SET NULL`
- Yabancı anahtar: `visitorId` → `visitors.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `visitor_consents_visitId_idx` | `btree ("visitId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |
| `visitor_consents_visitorId_idx` | `btree ("visitorId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |

### `attendance_records` (AttendanceRecord)

Çalışanın bir giriş-çıkış çifti. Konum koordinatı saklanmaz; yalnızca doğrulama yöntemi ve doğruluk.

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez; KVKK dökümüne girer.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `userId` | `text` | Hayır | — | Çalışan (→ `users.id`) | — |
| `workDate` | `date` | Hayır | — | Girişin İstanbul takvim günü | — |
| `checkInAt` | `timestamp(3)` | Hayır | — | Giriş zamanı | — |
| `checkOutAt` | `timestamp(3)` | Evet | — | Çıkış zamanı; boşsa kayıt açıktır | — |
| `checkInMethod` | [`AttendanceMethod`](#enum-attendancemethod) | Hayır | — | Girişin doğrulanma yöntemi | — |
| `checkOutMethod` | [`AttendanceMethod`](#enum-attendancemethod) | Evet | — | Çıkışın doğrulanma yöntemi | — |
| `checkInAccuracyM` | `integer` | Evet | — | Girişte konum doğruluğu (metre); konum yoksa boş | Evet |
| `checkOutAccuracyM` | `integer` | Evet | — | Çıkışta konum doğruluğu (metre) | Evet |
| `reviewStatus` | [`ReviewStatus`](#enum-reviewstatus) | Hayır | `NOT_REQUIRED` | Resepsiyon incelemesi durumu | — |
| `reviewedById` | `text` | Evet | — | İnceleyen (→ `users.id`) | — |
| `reviewedAt` | `timestamp(3)` | Evet | — | İnceleme zamanı | — |
| `reviewNote` | `text` | Evet | — | İnceleme notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `reviewedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `attendance_records_one_open_per_user` | `UNIQUE btree ("userId") WHERE ("checkOutAt" IS NULL)` | Kişi başına tek açık kayıt (eşzamanlı iki taramada ikincisi reddedilir) |
| `attendance_records_reviewStatus_idx` | `btree ("reviewStatus")` | `reviewStatus` ile süzme |
| `attendance_records_userId_workDate_idx` | `btree ("userId", "workDate")` | `userId` için zamana göre sıralı listeleme |
| `attendance_records_workDate_idx` | `btree ("workDate")` | Zaman aralığı sorguları (ör. saklama görevi, listeler) |

### `attendance_corrections` (AttendanceCorrection)

Çalışanın hatalı devam kaydı için düzeltme talebi. Kimse kendi talebini onaylayamaz (LEA-03).

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez; KVKK dökümüne girer.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `recordId` | `text` | Hayır | — | Düzeltilecek kayıt (→ `attendance_records.id`) | — |
| `requesterId` | `text` | Hayır | — | Talep eden çalışan (→ `users.id`) | — |
| `previousCheckInAt` | `timestamp(3)` | Hayır | — | Talep anındaki giriş zamanı | — |
| `previousCheckOutAt` | `timestamp(3)` | Evet | — | Talep anındaki çıkış zamanı | — |
| `requestedCheckInAt` | `timestamp(3)` | Hayır | — | İstenen giriş zamanı | — |
| `requestedCheckOutAt` | `timestamp(3)` | Evet | — | İstenen çıkış zamanı | — |
| `reason` | `text` | Hayır | — | Gerekçe | Evet |
| `status` | [`RequestStatus`](#enum-requeststatus) | Hayır | `PENDING` | `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` | — |
| `decidedById` | `text` | Evet | — | Karar veren (→ `users.id`) | — |
| `decidedAt` | `timestamp(3)` | Evet | — | Karar zamanı | — |
| `decisionNote` | `text` | Evet | — | Karar notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `decidedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `recordId` → `attendance_records.id`, silmede `CASCADE`
- Yabancı anahtar: `requesterId` → `users.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `attendance_corrections_recordId_idx` | `btree ("recordId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |
| `attendance_corrections_requesterId_createdAt_idx` | `btree ("requesterId", "createdAt")` | `requesterId` için zamana göre sıralı listeleme |
| `attendance_corrections_status_idx` | `btree (status)` | `status` ile süzme |

### `leave_requests` (LeaveRequest)

İzin talepleri. Onay kuralları sözleşmenin 11.1 bölümündedir.

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Silinmez; KVKK dökümüne girer.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `userId` | `text` | Hayır | — | Talep eden çalışan (→ `users.id`) | — |
| `type` | [`LeaveType`](#enum-leavetype) | Hayır | — | İzin türü | — |
| `startDate` | `date` | Hayır | — | İlk izin günü | — |
| `endDate` | `date` | Hayır | — | Son izin günü (dahil) | — |
| `description` | `text` | Evet | — | Açıklama | Evet |
| `status` | [`RequestStatus`](#enum-requeststatus) | Hayır | `PENDING` | `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` | — |
| `decidedById` | `text` | Evet | — | Karar veren (→ `users.id`) | — |
| `decidedAt` | `timestamp(3)` | Evet | — | Karar zamanı | — |
| `decisionNote` | `text` | Evet | — | Karar notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `decidedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`
- `CHECK` `leave_requests_date_order`: `CHECK (("endDate" >= "startDate"))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `leave_requests_status_startDate_idx` | `btree (status, "startDate")` | `status` için zamana göre sıralı listeleme |
| `leave_requests_userId_startDate_idx` | `btree ("userId", "startDate")` | `userId` için zamana göre sıralı listeleme |

### `notifications` (Notification)

Uygulama içi bildirim. İş kaydından bağımsız yazılır; yazılamazsa iş işlemi bozulmaz (NTF-04).

- **Göç:** Hafta 4, `20261208101116_hafta4_kiosk_devam_izin_bildirim`
- **Saklama:** Okunduktan 180 gün sonra silinir (`RETENTION_NOTIFICATION_DAYS`); okunmamışlar kalır.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `userId` | `text` | Hayır | — | Alıcı (→ `users.id`) | — |
| `type` | [`NotificationType`](#enum-notificationtype) | Hayır | — | Bildirim türü | — |
| `title` | `text` | Hayır | — | Başlık | — |
| `body` | `text` | Hayır | — | Metin; kişi adı içerebilir | Evet |
| `link` | `text` | Evet | — | Uygulama içi yol (ör. `/portal/leave`) | — |
| `readAt` | `timestamp(3)` | Evet | — | Okunma zamanı | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `notifications_userId_readAt_createdAt_idx` | `btree ("userId", "readAt", "createdAt")` | `userId`, `readAt` için zamana göre sıralı listeleme |

### `parcels` (Parcel)

Resepsiyonun kabul ettiği kargo.

- **Göç:** Hafta 5, `20261211144424_hafta5_kargo_rezervasyon`
- **Saklama:** Silinmez; KVKK dökümüne girer.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `recipientId` | `text` | Hayır | — | Alıcı çalışan (→ `users.id`) | — |
| `carrier` | `text` | Evet | — | Kargo firması | — |
| `trackingNumber` | `text` | Evet | — | Takip numarası | — |
| `description` | `text` | Evet | — | Kısa açıklama | — |
| `arrivedAt` | `timestamp(3)` | Hayır | — | Resepsiyona geliş zamanı | — |
| `status` | [`ParcelStatus`](#enum-parcelstatus) | Hayır | `WAITING` | Kargo durumu (durum makinesi aşağıda) | — |
| `registeredById` | `text` | Evet | — | Kaydı açan resepsiyon kullanıcısı (→ `users.id`) | — |
| `deliveredAt` | `timestamp(3)` | Evet | — | Teslim zamanı | — |
| `deliveredToName` | `text` | Evet | — | Teslim alan kişinin adı | Evet |
| `handedOverById` | `text` | Evet | — | Teslimi yapan resepsiyon kullanıcısı (→ `users.id`) | — |
| `statusChangedAt` | `timestamp(3)` | Evet | — | Son durum değişikliği | — |
| `note` | `text` | Evet | — | İade ya da iptal notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `handedOverById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `recipientId` → `users.id`, silmede `RESTRICT`
- Yabancı anahtar: `registeredById` → `users.id`, silmede `SET NULL`
- `CHECK` `parcels_delivery_recorded`: `CHECK (((status <> 'DELIVERED'::"ParcelStatus") OR (("deliveredAt" IS NOT NULL) AND ("deliveredToName" IS NOT NULL))))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `parcels_recipientId_status_idx` | `btree ("recipientId", status)` | `recipientId`, `status` ile süzme |
| `parcels_status_arrivedAt_idx` | `btree (status, "arrivedAt")` | `status` için zamana göre sıralı listeleme |

### `resources` (Resource)

Rezerve edilebilir oda ya da masa (RES-01).

- **Göç:** Hafta 5, `20261211144424_hafta5_kargo_rezervasyon`
- **Saklama:** Silinmez; kullanım dışı bırakılabilir.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `name` | `text` | Hayır | — | Ad; benzersiz | — |
| `type` | [`ResourceType`](#enum-resourcetype) | Hayır | — | `ROOM` ya da `DESK` | — |
| `capacity` | `integer` | Hayır | `1` | Kişi kapasitesi (en az 1) | — |
| `location` | `text` | Evet | — | Kat ya da bölge | — |
| `equipment` | `text[]` | Evet¹ | `[]` | Donanım listesi (ör. projeksiyon) | — |
| `status` | [`ResourceStatus`](#enum-resourcestatus) | Hayır | `AVAILABLE` | `AVAILABLE`, `MAINTENANCE`, `OUT_OF_SERVICE` | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

¹ Sütun veritabanında boş olabilir; Prisma liste alanını hiçbir zaman `NULL` yazmaz, boşsa `[]` yazar.

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- `CHECK` `resources_capacity_positive`: `CHECK ((capacity >= 1))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `resources_name_key` | `UNIQUE btree (name)` | Benzersizlik |
| `resources_type_status_idx` | `btree (type, status)` | `type`, `status` ile süzme |

### `reservations` (Reservation)

Oda ve masa rezervasyonu. Aralık `[startAt, endAt)` yarı açıktır.

- **Göç:** Hafta 5, `20261211144424_hafta5_kargo_rezervasyon`
- **Saklama:** Silinmez; KVKK dökümüne girer.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `resourceId` | `text` | Hayır | — | Oda ya da masa (→ `resources.id`) | — |
| `userId` | `text` | Hayır | — | Rezervasyon sahibi (→ `users.id`) | — |
| `title` | `text` | Evet | — | Başlık | — |
| `startAt` | `timestamp(3)` | Hayır | — | Başlangıç | — |
| `endAt` | `timestamp(3)` | Hayır | — | Bitiş (hariç) | — |
| `status` | [`ReservationStatus`](#enum-reservationstatus) | Hayır | `ACTIVE` | Rezervasyon durumu (durum makinesi aşağıda) | — |
| `checkedInAt` | `timestamp(3)` | Evet | — | Kullanım onayı zamanı | — |
| `cancelledAt` | `timestamp(3)` | Evet | — | İptal zamanı | — |
| `cancelledById` | `text` | Evet | — | İptal eden; otomatik iptalde boş (→ `users.id`) | — |
| `cancelReason` | `text` | Evet | — | İptal gerekçesi | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `cancelledById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `resourceId` → `resources.id`, silmede `RESTRICT`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`
- `EXCLUDE` `reservations_no_overlap`: `EXCLUDE USING gist ("resourceId" WITH =, tsrange("startAt", "endAt", '[)'::text) WITH &&) WHERE ((status = 'ACTIVE'::"ReservationStatus"))`
- `CHECK` `reservations_time_order`: `CHECK (("endAt" > "startAt"))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `reservations_no_overlap` | `gist ("resourceId", tsrange("startAt", "endAt", '[)'::text)) WHERE (status = 'ACTIVE'::"ReservationStatus")` | `EXCLUDE` kısıtının indeksi: çakışma denetimi |
| `reservations_resourceId_startAt_idx` | `btree ("resourceId", "startAt")` | `resourceId` için zamana göre sıralı listeleme |
| `reservations_status_startAt_idx` | `btree (status, "startAt")` | `status` için zamana göre sıralı listeleme |
| `reservations_userId_startAt_idx` | `btree ("userId", "startAt")` | `userId` için zamana göre sıralı listeleme |

### `account_tokens` (AccountToken)

Parola sıfırlama ve e-posta doğrulama bağlantıları. Belirteç değil SHA-256 özeti saklanır; tek kullanımlıktır.

- **Göç:** Hafta 7, `20261211220054_hafta7_acil_durum_kvkk_hesap`
- **Saklama:** Kullanılmış ya da süresi dolmuş bağlantı 30 gün sonra silinir (`RETENTION_SESSION_DAYS`).

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `userId` | `text` | Hayır | — | Hesap (→ `users.id`) | — |
| `purpose` | [`AccountTokenPurpose`](#enum-accounttokenpurpose) | Hayır | — | `PASSWORD_RESET` ya da `EMAIL_VERIFICATION` | — |
| `tokenHash` | `text` | Hayır | — | Belirtecin SHA-256 özeti; benzersiz | — |
| `email` | `text` | Evet | — | Doğrulamada bağlantının gönderildiği adres; adres değişirse bağlantı geçersiz | Evet |
| `expiresAt` | `timestamp(3)` | Hayır | — | Bitiş zamanı | — |
| `usedAt` | `timestamp(3)` | Evet | — | Kullanıldığı zaman | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `account_tokens_expiresAt_idx` | `btree ("expiresAt")` | Zaman aralığı sorguları (ör. saklama görevi, listeler) |
| `account_tokens_tokenHash_key` | `UNIQUE btree ("tokenHash")` | Benzersizlik |
| `account_tokens_userId_purpose_createdAt_idx` | `btree ("userId", purpose, "createdAt")` | `userId`, `purpose` için zamana göre sıralı listeleme |

### `emergency_events` (EmergencyEvent)

Acil durum olayı. Aynı anda tek `ACTIVE` olay olabilir (K20).

- **Göç:** Hafta 7, `20261211220054_hafta7_acil_durum_kvkk_hesap`
- **Saklama:** Silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `status` | [`EmergencyStatus`](#enum-emergencystatus) | Hayır | `ACTIVE` | `ACTIVE` ya da `ENDED` | — |
| `note` | `text` | Evet | — | Başlatma notu | — |
| `startedById` | `text` | Evet | — | Başlatan (→ `users.id`) | — |
| `startedAt` | `timestamp(3)` | Hayır | `now()` | Başlangıç | — |
| `endedById` | `text` | Evet | — | Sonlandıran (→ `users.id`) | — |
| `endedAt` | `timestamp(3)` | Evet | — | Bitiş; `ENDED` ise dolu | — |
| `endNote` | `text` | Evet | — | Sonlandırma notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `endedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `startedById` → `users.id`, silmede `SET NULL`
- `CHECK` `emergency_events_end_recorded`: `CHECK (((status <> 'ENDED'::"EmergencyStatus") OR ("endedAt" IS NOT NULL)))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `emergency_events_one_active` | `UNIQUE btree ((true)) WHERE (status = 'ACTIVE'::"EmergencyStatus")` | Aynı anda tek `ACTIVE` olay (K20) |
| `emergency_events_status_startedAt_idx` | `btree (status, "startedAt")` | `status` için zamana göre sıralı listeleme |

### `emergency_people` (EmergencyPerson)

Olay başladığında içeride görünen kişinin anlık görüntüsü (EMG-02). Ad kopyalanmaz; çalışana ya da ziyarete bağlantı tutulur.

- **Göç:** Hafta 7, `20261211220054_hafta7_acil_durum_kvkk_hesap`
- **Saklama:** Silinmez; ziyaretçi anonimleşince bağlantı da anonim kalır.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `eventId` | `text` | Hayır | — | Olay (→ `emergency_events.id`) | — |
| `personType` | [`PersonType`](#enum-persontype) | Hayır | — | `EMPLOYEE` ya da `VISITOR` | — |
| `userId` | `text` | Evet | — | Çalışan satırında çalışan (→ `users.id`) | — |
| `visitId` | `text` | Evet | — | Ziyaretçi satırında ziyaret (→ `visits.id`) | — |
| `status` | [`EvacuationStatus`](#enum-evacuationstatus) | Hayır | `UNVERIFIED` | Tahliye durumu | — |
| `markedById` | `text` | Evet | — | Son işaretleyen (→ `users.id`) | — |
| `markedAt` | `timestamp(3)` | Evet | — | Son işaretleme zamanı | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `eventId` → `emergency_events.id`, silmede `CASCADE`
- Yabancı anahtar: `markedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `userId` → `users.id`, silmede `RESTRICT`
- Yabancı anahtar: `visitId` → `visits.id`, silmede `RESTRICT`
- `CHECK` `emergency_people_subject`: `CHECK (((("personType" = 'EMPLOYEE'::"PersonType") AND ("userId" IS NOT NULL) AND ("visitId" IS NULL)) OR (("personType" = 'VISITOR'::"PersonType") AND ("visitId" IS NOT NULL) AND ("userId" IS NULL))))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `emergency_people_eventId_status_idx` | `btree ("eventId", status)` | `eventId`, `status` ile süzme |
| `emergency_people_eventId_userId_key` | `UNIQUE btree ("eventId", "userId")` | Benzersizlik |
| `emergency_people_eventId_visitId_key` | `UNIQUE btree ("eventId", "visitId")` | Benzersizlik |

### `emergency_status_changes` (EmergencyStatusChange)

Kişi durumlarının değişiklik geçmişi (EMG-05).

- **Göç:** Hafta 7, `20261211220054_hafta7_acil_durum_kvkk_hesap`
- **Saklama:** Silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `personId` | `text` | Hayır | — | Kişi satırı (→ `emergency_people.id`) | — |
| `fromStatus` | [`EvacuationStatus`](#enum-evacuationstatus) | Hayır | — | Önceki durum | — |
| `toStatus` | [`EvacuationStatus`](#enum-evacuationstatus) | Hayır | — | Yeni durum | — |
| `changedById` | `text` | Evet | — | Değiştiren (→ `users.id`) | — |
| `changedAt` | `timestamp(3)` | Hayır | `now()` | Değişiklik zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `changedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `personId` → `emergency_people.id`, silmede `CASCADE`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `emergency_status_changes_personId_changedAt_idx` | `btree ("personId", "changedAt")` | `personId` için zamana göre sıralı listeleme |

### `data_requests` (DataRequest)

KVKK veri talepleri (erişim, düzeltme, silme). Konu bir çalışan ya da ziyaretçidir.

- **Göç:** Hafta 7, `20261211220054_hafta7_acil_durum_kvkk_hesap`
- **Saklama:** Silinmez.

| Alan | Tür | Boş | Varsayılan | Anlam | Kişisel veri |
|---|---|---|---|---|---|
| `id` | `text` | Hayır | `uuid()` | Birincil anahtar (UUID) | — |
| `type` | [`DataRequestType`](#enum-datarequesttype) | Hayır | — | `ACCESS`, `RECTIFICATION`, `ERASURE` | — |
| `subjectType` | [`PersonType`](#enum-persontype) | Hayır | — | `EMPLOYEE` ya da `VISITOR` | — |
| `userId` | `text` | Evet | — | Konu çalışan (→ `users.id`) | — |
| `visitorId` | `text` | Evet | — | Konu ziyaretçi (→ `visitors.id`) | — |
| `createdById` | `text` | Evet | — | Talebi açan (→ `users.id`) | — |
| `description` | `text` | Hayır | — | Talep açıklaması | Evet |
| `status` | [`RequestStatus`](#enum-requeststatus) | Hayır | `PENDING` | `PENDING`, `APPROVED`, `REJECTED` | — |
| `dueAt` | `timestamp(3)` | Hayır | — | Son karar tarihi (talepten 30 gün sonra) | — |
| `decidedById` | `text` | Evet | — | Karar veren `ADMIN` (→ `users.id`) | — |
| `decidedAt` | `timestamp(3)` | Evet | — | Karar zamanı | — |
| `decisionNote` | `text` | Evet | — | Karar notu | — |
| `createdAt` | `timestamp(3)` | Hayır | `now()` | Oluşturulma zamanı | — |
| `updatedAt` | `timestamp(3)` | Hayır | `@updatedAt` | Son güncelleme zamanı | — |

**Anahtarlar ve kısıtlar**

- Birincil anahtar: `id`
- Yabancı anahtar: `createdById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `decidedById` → `users.id`, silmede `SET NULL`
- Yabancı anahtar: `userId` → `users.id`, silmede `CASCADE`
- Yabancı anahtar: `visitorId` → `visitors.id`, silmede `CASCADE`
- `CHECK` `data_requests_subject`: `CHECK (((("subjectType" = 'EMPLOYEE'::"PersonType") AND ("userId" IS NOT NULL) AND ("visitorId" IS NULL)) OR (("subjectType" = 'VISITOR'::"PersonType") AND ("visitorId" IS NOT NULL) AND ("userId" IS NULL))))`

**İndeksler**

| İndeks | Tanım | Neden |
|---|---|---|
| `data_requests_status_dueAt_idx` | `btree (status, "dueAt")` | `status` için zamana göre sıralı listeleme |
| `data_requests_userId_createdAt_idx` | `btree ("userId", "createdAt")` | `userId` için zamana göre sıralı listeleme |
| `data_requests_visitorId_idx` | `btree ("visitorId")` | Yabancı anahtara göre arama ve silmede ilişki denetimi |

## 5. Enum'lar

Enum'lar PostgreSQL'de ayrı tür olarak tanımlıdır (`CREATE TYPE ... AS ENUM`). Anlam sütunu `schema.prisma`'daki açıklamadan gelir; açıklaması olmayan değerler adından anlaşılır.

#### <a id="enum-userstatus"></a>`UserStatus`

Kullanıldığı alanlar: `users.status`

| Değer | Anlam |
|---|---|
| `ACTIVE` | — |
| `INACTIVE` | — |

#### <a id="enum-visitsource"></a>`VisitSource`

Kullanıldığı alanlar: `visits.source`

| Değer | Anlam |
|---|---|
| `INVITED` | çalışan daveti ile |
| `WALK_IN` | kiosk üzerinden davetsiz kayıt |

#### <a id="enum-visitstatus"></a>`VisitStatus`

Kullanıldığı alanlar: `visits.status`

| Değer | Anlam |
|---|---|
| `PLANNED` | — |
| `CHECKED_IN` | — |
| `CHECKED_OUT` | — |
| `CANCELLED` | — |
| `EXPIRED` | — |

#### <a id="enum-invitationstatus"></a>`InvitationStatus`

Kullanıldığı alanlar: `invitations.status`

| Değer | Anlam |
|---|---|
| `PENDING` | — |
| `SENT` | — |
| `CANCELLED` | — |
| `EXPIRED` | — |

#### <a id="enum-qrtokentype"></a>`QrTokenType`

Kullanıldığı alanlar: `qr_tokens.type`, `qr_scan_logs.scanType`

| Değer | Anlam |
|---|---|
| `CHECK_IN` | — |
| `CHECK_OUT` | — |

#### <a id="enum-qrtokenstatus"></a>`QrTokenStatus`

Kullanıldığı alanlar: `qr_tokens.status`

| Değer | Anlam |
|---|---|
| `ACTIVE` | — |
| `USED` | — |
| `REVOKED` | — |
| `EXPIRED` | — |

#### <a id="enum-scanresult"></a>`ScanResult`

Kullanıldığı alanlar: `qr_scan_logs.result`

| Değer | Anlam |
|---|---|
| `SUCCESS` | — |
| `REJECTED_INVALID` | bilinmeyen/sahte/değiştirilmiş token |
| `REJECTED_USED` | — |
| `REJECTED_EXPIRED` | — |
| `REJECTED_REVOKED` | — |
| `REJECTED_NOT_YET_VALID` | — |
| `REJECTED_INVALID_STATE` | geçersiz sıra, ör. girişsiz çıkış |
| `MANUAL_OVERRIDE` | resepsiyonun gerekçeli manuel işlemi |

#### <a id="enum-noticetype"></a>`NoticeType`

Kullanıldığı alanlar: `notice_versions.type`

| Değer | Anlam |
|---|---|
| `KVKK` | kişisel verilerin işlenmesine ilişkin aydınlatma metni |
| `ISG` | iş sağlığı ve güvenliği bilgilendirmesi |

#### <a id="enum-consentsource"></a>`ConsentSource`

Kullanıldığı alanlar: `visitor_consents.source`

| Değer | Anlam |
|---|---|
| `KIOSK` | — |
| `RECEPTION` | — |

#### <a id="enum-attendancemethod"></a>`AttendanceMethod`

Kullanıldığı alanlar: `attendance_records.checkInMethod`, `attendance_records.checkOutMethod`

| Değer | Anlam |
|---|---|
| `QR_LOCATION` | QR geçerli ve konum ofis yarıçapında |
| `QR_ONLY` | QR geçerli, konum yok ya da belirsiz -> resepsiyon incelemesi |
| `RECEPTION_REVIEW` | resepsiyonun elle girdiği / onayladığı kayıt |

#### <a id="enum-reviewstatus"></a>`ReviewStatus`

Kullanıldığı alanlar: `attendance_records.reviewStatus`

| Değer | Anlam |
|---|---|
| `NOT_REQUIRED` | — |
| `PENDING` | — |
| `APPROVED` | — |
| `REJECTED` | — |

#### <a id="enum-requeststatus"></a>`RequestStatus`

Kullanıldığı alanlar: `attendance_corrections.status`, `leave_requests.status`, `data_requests.status`

| Değer | Anlam |
|---|---|
| `PENDING` | — |
| `APPROVED` | — |
| `REJECTED` | — |
| `CANCELLED` | — |

#### <a id="enum-leavetype"></a>`LeaveType`

Kullanıldığı alanlar: `leave_requests.type`

| Değer | Anlam |
|---|---|
| `ANNUAL` | yıllık izin |
| `SICK` | hastalık |
| `EXCUSE` | mazeret |
| `UNPAID` | ücretsiz |
| `OTHER` | — |

#### <a id="enum-notificationtype"></a>`NotificationType`

Kullanıldığı alanlar: `notifications.type`

| Değer | Anlam |
|---|---|
| `WALK_IN_ARRIVED` | davetsiz ziyaretçi ev sahibini seçti |
| `VISITOR_CHECKED_IN` | ziyaretçi giriş yaptı |
| `LEAVE_REQUESTED` | yöneticiye yeni izin talebi |
| `LEAVE_DECIDED` | talep sahibine karar |
| `CORRECTION_REQUESTED` | — |
| `CORRECTION_DECIDED` | — |
| `ATTENDANCE_REVIEW_DECIDED` | — |
| `PARCEL_ARRIVED` | alıcıya kargo geldi (PRC-02) |
| `RESERVATION_CANCELLED` | rezervasyon başkası tarafından ya da otomatik iptal edildi (RES-04) |
| `EMERGENCY_STARTED` | acil durum başlatıldı (EMG-03) |
| `EMERGENCY_ENDED` | — |
| `DATA_REQUEST_CREATED` | yöneticiye yeni KVKK talebi (PRV-04) |
| `DATA_REQUEST_DECIDED` | talep sahibine karar |

#### <a id="enum-parcelstatus"></a>`ParcelStatus`

Kullanıldığı alanlar: `parcels.status`

| Değer | Anlam |
|---|---|
| `WAITING` | resepsiyonda, teslim bekliyor |
| `DELIVERED` | alıcıya ya da adına birine teslim edildi |
| `RETURNED` | göndericiye iade |
| `CANCELLED` | hatalı kayıt |

#### <a id="enum-resourcetype"></a>`ResourceType`

Kullanıldığı alanlar: `resources.type`

| Değer | Anlam |
|---|---|
| `ROOM` | toplantı odası |
| `DESK` | masa |

#### <a id="enum-resourcestatus"></a>`ResourceStatus`

Kullanıldığı alanlar: `resources.status`

| Değer | Anlam |
|---|---|
| `AVAILABLE` | — |
| `MAINTENANCE` | bakımda: yeni rezervasyon alınmaz |
| `OUT_OF_SERVICE` | kullanım dışı |

#### <a id="enum-accounttokenpurpose"></a>`AccountTokenPurpose`

Kullanıldığı alanlar: `account_tokens.purpose`

| Değer | Anlam |
|---|---|
| `PASSWORD_RESET` | — |
| `EMAIL_VERIFICATION` | — |

#### <a id="enum-emergencystatus"></a>`EmergencyStatus`

Kullanıldığı alanlar: `emergency_events.status`

| Değer | Anlam |
|---|---|
| `ACTIVE` | — |
| `ENDED` | — |

#### <a id="enum-evacuationstatus"></a>`EvacuationStatus`

Kullanıldığı alanlar: `emergency_people.status`, `emergency_status_changes.fromStatus`, `emergency_status_changes.toStatus`

| Değer | Anlam |
|---|---|
| `UNVERIFIED` | henüz doğrulanmadı |
| `CHECKED` | kontrol edildi |
| `EVACUATED` | tahliye edildi |

#### <a id="enum-persontype"></a>`PersonType`

Kullanıldığı alanlar: `emergency_people.personType`, `data_requests.subjectType`

| Değer | Anlam |
|---|---|
| `EMPLOYEE` | — |
| `VISITOR` | — |

#### <a id="enum-datarequesttype"></a>`DataRequestType`

Kullanıldığı alanlar: `data_requests.type`

| Değer | Anlam |
|---|---|
| `ACCESS` | erişim: kişinin verisinin bir kopyası |
| `RECTIFICATION` | düzeltme |
| `ERASURE` | silme (anonimleştirme olarak uygulanır, K24) |

#### <a id="enum-reservationstatus"></a>`ReservationStatus`

Kullanıldığı alanlar: `reservations.status`

| Değer | Anlam |
|---|---|
| `ACTIVE` | — |
| `CANCELLED` | sahibi ya da yetkili iptal etti |
| `AUTO_CANCELLED` | kullanılmadığı için sistem iptal etti (RES-04) |

## 6. Durum makineleri

Geçişler servislerdeki durum korumalarından çıkarıldı ve API sözleşmesiyle karşılaştırıldı. Geçişler koşullu `updateMany` ile yapılır (`where` içinde beklenen eski durum). Böylece aynı kayda aynı anda gelen iki istekten yalnızca biri geçer; diğeri `409` alır.

### 6.1 Ziyaret (`visits.status`)

```text
PLANNED ──giriş (QR ya da elle)──▶ CHECKED_IN ──çıkış (QR ya da elle)──▶ CHECKED_OUT
   │
   ├── iptal ──────────────────▶ CANCELLED
   └── süre dolumu ────────────▶ EXPIRED
```

- Giriş yalnızca `PLANNED`'den, çıkış yalnızca `CHECKED_IN`'den yapılır (`visitService.js`, `TRANSITIONS`). Başka sıra `409 INVALID_STATE` ve `qr_scan_logs`'a `REJECTED_INVALID_STATE` olarak yazılır.
- İptal ve davet yeniden gönderimi yalnızca `PLANNED` ziyarette yapılır.
- `expiryJob` 5 dakikada bir, bitişinden 30 dakika sonra hâlâ `PLANNED` olan ziyareti `EXPIRED` yapar; davetini ve aktif QR'larını da `EXPIRED` yapar.
- Resepsiyonun davetsiz kaydında ziyaretçi o an içerideyse kayıt doğrudan `CHECKED_IN` oluşur (`immediateCheckIn`).
- Sözleşme: 6.1. ER diyagramı: "Ziyaret durum makinesi".

### 6.2 Kargo (`parcels.status`)

```text
WAITING ──teslim──▶ DELIVERED
   ├────iade───────▶ RETURNED
   └────iptal──────▶ CANCELLED
```

- Üç geçiş de yalnızca `WAITING`'den yapılır; değilse `409 PARCEL_NOT_WAITING` (`parcelService.js`).
- `DELIVERED` için `deliveredAt` ve `deliveredToName` dolu olmalıdır. Bunu veritabanında `parcels_delivery_recorded` kısıtı zorlar.
- Sözleşme: 13.1.

### 6.3 Rezervasyon (`reservations.status`)

```text
ACTIVE ──sahibi ya da yetkili iptal──▶ CANCELLED
   └────kullanım onayı yok──────────▶ AUTO_CANCELLED
```

- İptal yalnızca bitmemiş `ACTIVE` rezervasyonda yapılır; değilse `409 NOT_CANCELLABLE` (`reservationService.js`).
- Kullanım onayı (`checkedInAt`) durumu değiştirmez; rezervasyon `ACTIVE` kalır.
- `reservationNoShowJob` 5 dakikada bir, başlangıçtan `RESERVATION_NO_SHOW_MINUTES` dakika sonra onayı olmayan `ACTIVE` rezervasyonu `AUTO_CANCELLED` yapar. Bu durumda `cancelledById` boştur.
- Çakışma denetimi yalnızca `ACTIVE` kayıtlar arasındadır (`reservations_no_overlap`); iptal edilen saat başkasına açılır.
- Sözleşme: 15.2, 15.4.

### 6.4 KVKK veri talebi (`data_requests.status`)

```text
PENDING ──onay──▶ APPROVED
   └─────ret────▶ REJECTED
```

- Karar yalnızca `PENDING` talepte verilir; değilse `409 DATA_REQUEST_ALREADY_DECIDED` (`dataRequestService.js`).
- `RequestStatus` enum'undaki `CANCELLED` değeri veri taleplerinde kullanılmaz; talep geri çekilemez.
- Silme talebinin onayı anonimleştirmedir. Ziyaretçinin açık ziyareti varsa `409 VISITOR_HAS_OPEN_VISIT`; çalışan hesabı aktifse `409 USER_STILL_ACTIVE`.
- Erişim dökümü yalnızca onaylanmış `ACCESS` talebinde alınır (`409 EXPORT_NOT_AVAILABLE`).
- Sözleşme: 18.1.

### 6.5 Acil durum (`emergency_events.status`, `emergency_people.status`)

```text
Olay:  ACTIVE ──sonlandır──▶ ENDED

Kişi:  UNVERIFIED ⇄ CHECKED ⇄ EVACUATED   (yalnızca olay ACTIVE iken)
```

- Aynı anda tek `ACTIVE` olay olabilir: `emergency_events_one_active` kısmi benzersiz indeksi bunu zorlar; ikinci başlatma `409 EMERGENCY_ALREADY_ACTIVE`.
- Sonlandırma yalnızca `ACTIVE` olayda yapılır; `ENDED` olayda kişi işaretlemesi `409 EMERGENCY_NOT_ACTIVE` alır (`emergencyService.js`).
- Kişi durumları arasında sıra yoktur; her değişiklik önceki durumuyla `emergency_status_changes`'e yazılır. Aynı duruma işaretleme değişiklik sayılmaz.
- `ENDED` olayda `endedAt` dolu olmalıdır (`emergency_events_end_recorded`).
- Sözleşme: 17.1.

### 6.6 Diğer durum alanları

İzin ve düzeltme talepleri (`RequestStatus`) `PENDING` → `APPROVED` | `REJECTED` | `CANCELLED` (sözleşme 11.1). Davet (`InvitationStatus`) ve QR (`QrTokenStatus`) durumları ziyaretle birlikte değişir (sözleşme 6.1, 7). Devam incelemesi (`ReviewStatus`) sözleşmenin 10. bölümündedir.

## 7. Kişisel veri ve saklama

K23 ve sözleşmenin 19. bölümü. Saklama görevi (`backend/src/jobs/retentionJob.js`, `retentionService.applyRetention`) günde bir kez ve sunucu açılınca çalışır. Süreler `.env` ile değiştirilir (`RETENTION_*_DAYS`, `backend/src/config/retention.js`).

| Tablo | Kişisel veri alanları | Kural (varsayılan) |
|---|---|---|
| `visitors` | `fullName`, `email`, `phone`, `company` | Son ziyaretinin bitişinden (çıkış, yoksa planlanan bitiş) 365 gün sonra `fullName` "Anonim ziyaretçi" olur; `email` ve `phone` boşalır. Açık ziyareti olana dokunulmaz. Satır ve ziyaretler silinmez. `company` anonimleşmez. |
| `login_attempts` | `email`, `ipAddress` | 90 gün sonra silinir. |
| `notifications` | `body` | Okunduktan 180 gün sonra silinir; okunmamışlar kalır. |
| `sessions` | `userAgent`, `ipAddress` | İptal edilmiş ya da süresi dolmuş oturum 30 gün sonra silinir. |
| `account_tokens` | `email` | Kullanılmış ya da süresi dolmuş bağlantı 30 gün sonra silinir. |
| `users` | `email`, `passwordHash`, `firstName`, `lastName`, `phone`, `emailVerifiedAt` | Süreyle silinmez. KVKK silme talebi onaylanınca (hesap önce pasife alınmış olmalı) ad "Anonim Çalışan", e-posta `anonim-<id>@anonim.invalid` olur; telefon ve doğrulama zamanı boşalır; parola özeti hiçbir parolayla eşleşmeyen bir değere döner. Kişinin oturumları, hesap bağlantıları, bildirimleri ve giriş denemeleri silinir. |
| `audit_logs`, `qr_scan_logs` | `ipAddress`; `qr_scan_logs.reason` ve bazı olaylarda `audit_logs.metadata.reason` (serbest metin gerekçe ve karar notu) | Hiçbir zaman silinmez. `metadata` alanına ad, e-posta, telefon yazılmaz; yalnızca kimlikler, durumlar ve alan adları yazılır. Gerekçe ve karar notları kullanıcının yazdığı metindir ve anonimleştirilmez ([Güvenlik ve gizlilik §9](../guvenlik-ve-gizlilik.md#9-log-ve-denetim-kaydı)). |
| `attendance_records`, `attendance_corrections`, `leave_requests`, `parcels`, `data_requests` | İşaretli serbest metin ve doğruluk alanları | Süreyle silinmez; KVKK erişim dökümüne girer. Çalışan anonimleşince kayıtlar kalır ama artık kimseyle eşleşmez. |

Silme işlemleri ve anonimleştirme yalnızca sayıları içeren bir `RETENTION_APPLIED` denetim kaydı bırakır (işlemi yapan boş).

## 8. Göçler

Göçler `backend/prisma/migrations/` altındadır ve `prisma migrate deploy` ile sırayla uygulanır. Hafta 6 ve Hafta 8'de şema değişmedi, göç eklenmedi.

| Göç | Hafta | Getirdikleri |
|---|---|---|
| `20261030075924_init` | Hafta 1–3 | 7 enum (`UserStatus`, `VisitSource`, `VisitStatus`, `InvitationStatus`, `QrTokenType`, `QrTokenStatus`, `ScanResult`). 12 tablo: `roles`, `users`, `user_roles`, `sessions`, `login_attempts`, `departments`, `visitors`, `visits`, `invitations`, `qr_tokens`, `qr_scan_logs`, `audit_logs`. Benzersiz alanlar ve indeksler, yabancı anahtarlar. |
| `20261208101116_hafta4_kiosk_devam_izin_bildirim` | Hafta 4 | 7 enum (`NoticeType`, `ConsentSource`, `AttendanceMethod`, `ReviewStatus`, `RequestStatus`, `LeaveType`, `NotificationType`). 7 tablo: `kiosk_devices`, `notice_versions`, `visitor_consents`, `attendance_records`, `attendance_corrections`, `leave_requests`, `notifications`. Ham SQL: kişi başına tek açık devam kaydı (`attendance_records_one_open_per_user`), izin tarih sırası (`leave_requests_date_order`). |
| `20261211144424_hafta5_kargo_rezervasyon` | Hafta 5 | 4 enum (`ParcelStatus`, `ResourceType`, `ResourceStatus`, `ReservationStatus`), `NotificationType`'a `PARCEL_ARRIVED` ve `RESERVATION_CANCELLED`. 3 tablo: `parcels`, `resources`, `reservations`. Ham SQL: `btree_gist` eklentisi ve çakışan rezervasyonu önleyen `EXCLUDE` kısıtı (`reservations_no_overlap`), kapasite ve zaman sırası `CHECK`'leri, teslim edilen kargoda teslim bilgisi `CHECK`'i. |
| `20261211220054_hafta7_acil_durum_kvkk_hesap` | Hafta 7 | 5 enum (`AccountTokenPurpose`, `EmergencyStatus`, `EvacuationStatus`, `PersonType`, `DataRequestType`), `NotificationType`'a 4 değer (`EMERGENCY_STARTED`, `EMERGENCY_ENDED`, `DATA_REQUEST_CREATED`, `DATA_REQUEST_DECIDED`). `visitors.anonymizedAt` sütunu. 5 tablo: `account_tokens`, `emergency_events`, `emergency_people`, `emergency_status_changes`, `data_requests`. Ham SQL: tek açık acil durum (`emergency_events_one_active`), bitişte `endedAt` `CHECK`'i, kişi ve talep konusunun tutarlılığı (`emergency_people_subject`, `data_requests_subject`). Veri: mevcut kullanıcıların e-postası doğrulanmış sayılır (`emailVerifiedAt = createdAt`, K22). |

Roller ve KVKK/İSG metinleri göçle değil, geliştirmede seed (`npm run db:seed`), üretimde `node scripts/bootstrap.js` ile eklenir (`docs/kurulum.md` §6).

## 9. Doğrulama

`backend/tests/dataDictionary.test.js` (birim testi, veritabanı gerekmez; `npm test` içinde CI'da çalışır):

- Bu belgedeki tablo listesini ve her tablonun alan listesini Prisma'nın şema modeliyle (DMMF) iki yönde karşılaştırır.
- Her alanın türünü (`text`, `timestamp(3)`, `date`, `integer`, `boolean`, `jsonb`, `text[]` ya da enum adı) ve boş olabilirliğini karşılaştırır.
- Enum listesini ve her enum'un değerlerini karşılaştırır.
- `er-diagram.md`'deki her varlığın bir tabloya, her alanın o tablodaki bir alana karşılık geldiğini ve `createdAt`/`updatedAt` dışında şemadaki her alanın diyagramda bulunduğunu denetler. Diyagramdaki tür adları (`uuid`, `string`, `datetime` vb.) kaba olduğu için türler diyagramda karşılaştırılmaz.

Kısıt ve indeks listeleri test kapsamında değildir; bu belgedeki listeler katalogdan alınmıştır. Yeni bir göç kısıt ya da indeks eklerse ilgili tablo bölümü elle güncellenmelidir.
