# Smart Office (AOS) – ER Diyagramı

> Bu diyagram `backend/prisma/schema.prisma` ile birlikte güncel tutulur. Okunabilirlik için `createdAt` ve `updatedAt` zaman damgaları gösterilmez; her tabloda vardır. Hafta 7 genel kontrolünde (#150) diğer bütün alanlar şemayla karşılaştırıldı. Hafta 9'dan beri varlık ve alan listesi `backend/tests/dataDictionary.test.js` ile her CI çalışmasında şemayla karşılaştırılır. Alanların türü, anlamı, kısıtlar, indeksler ve saklama kuralları [veri sözlüğündedir](veri-sozlugu.md).

```mermaid
erDiagram
    ROLES ||--o{ USER_ROLES : "atanır"
    USERS ||--o{ USER_ROLES : "sahiptir"
    DEPARTMENTS ||--o{ USERS : "üyeleri"
    USERS ||--o{ DEPARTMENTS : "yönetir"
    USERS ||--o{ SESSIONS : "açar"
    USERS ||--o{ LOGIN_ATTEMPTS : "dener"
    USERS ||--o{ VISITS : "ev sahibi"
    VISITORS ||--o{ VISITS : "yapar"
    VISITS ||--o| INVITATIONS : "daveti"
    VISITS ||--o{ QR_TOKENS : "tokenları"
    QR_TOKENS ||--o{ QR_SCAN_LOGS : "taramaları"
    USERS ||--o{ QR_SCAN_LOGS : "tarar"
    USERS ||--o{ AUDIT_LOGS : "işlem yapar"

    USERS {
        uuid id PK
        string email UK
        string passwordHash
        string firstName
        string lastName
        enum status
        datetime emailVerifiedAt
        uuid departmentId FK
        string phone
    }
    ROLES {
        uuid id PK
        string name UK
        string description
    }
    USER_ROLES {
        uuid userId PK
        uuid roleId PK
    }
    DEPARTMENTS {
        uuid id PK
        string name UK
        boolean isActive
        uuid managerId FK
    }
    SESSIONS {
        uuid id PK
        uuid userId FK
        string refreshTokenHash UK
        datetime expiresAt
        datetime revokedAt
        string userAgent
        string ipAddress
    }
    LOGIN_ATTEMPTS {
        uuid id PK
        string email
        string ipAddress
        boolean success
        string userId FK
    }
    VISITORS {
        uuid id PK
        string fullName
        string email
        string phone
        string company
        datetime anonymizedAt
    }
    VISITS {
        uuid id PK
        uuid visitorId FK
        uuid hostId FK
        enum source
        enum status
        datetime scheduledStart
        datetime scheduledEnd
        datetime checkedInAt
        datetime checkedOutAt
        string purpose
    }
    INVITATIONS {
        uuid id PK
        uuid visitId FK
        enum status
        datetime sentAt
        int resendCount
        datetime cancelledAt
    }
    QR_TOKENS {
        uuid id PK
        uuid visitId FK
        enum type
        string tokenHash UK
        datetime validFrom
        datetime validUntil
        enum status
        datetime usedAt
        datetime revokedAt
    }
    QR_SCAN_LOGS {
        uuid id PK
        uuid qrTokenId FK
        uuid scannedById FK
        enum scanType
        enum result
        string reason
        string ipAddress
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actorId FK
        string action
        string entityType
        string entityId
        json metadata
        string ipAddress
    }
```

## Hafta 4: kiosk, devam, izin, bildirim

```mermaid
erDiagram
    VISITORS ||--o{ VISITOR_CONSENTS : "onay verir"
    VISITS ||--o{ VISITOR_CONSENTS : "kaydında"
    NOTICE_VERSIONS ||--o{ VISITOR_CONSENTS : "sürümüne"
    KIOSK_DEVICES ||--o{ VISITOR_CONSENTS : "üzerinden"
    USERS ||--o{ ATTENDANCE_RECORDS : "devamı"
    USERS ||--o{ ATTENDANCE_RECORDS : "inceler"
    ATTENDANCE_RECORDS ||--o{ ATTENDANCE_CORRECTIONS : "düzeltmeleri"
    USERS ||--o{ ATTENDANCE_CORRECTIONS : "talep eder / karar verir"
    USERS ||--o{ LEAVE_REQUESTS : "talep eder / karar verir"
    USERS ||--o{ NOTIFICATIONS : "alır"

    KIOSK_DEVICES {
        uuid id PK
        string name
        string keyHash UK "SHA-256, anahtarın kendisi saklanmaz"
        bool isActive
        datetime lastSeenAt
    }
    NOTICE_VERSIONS {
        uuid id PK
        enum type "KVKK | ISG"
        string version
        string title
        text body
        datetime publishedAt
    }
    VISITOR_CONSENTS {
        uuid id PK
        uuid visitorId FK
        uuid visitId FK
        uuid noticeVersionId FK
        enum source "KIOSK | RECEPTION"
        uuid kioskDeviceId FK
        datetime acceptedAt
    }
    ATTENDANCE_RECORDS {
        uuid id PK
        uuid userId FK
        date workDate "İstanbul günü"
        datetime checkInAt
        datetime checkOutAt
        enum checkInMethod
        enum checkOutMethod
        int checkInAccuracyM "koordinat saklanmaz"
        enum reviewStatus
        uuid reviewedById FK
        int checkOutAccuracyM
        datetime reviewedAt
        string reviewNote
    }
    ATTENDANCE_CORRECTIONS {
        uuid id PK
        uuid recordId FK
        uuid requesterId FK
        datetime requestedCheckInAt
        datetime requestedCheckOutAt
        string reason
        enum status
        uuid decidedById FK
        datetime previousCheckInAt
        datetime previousCheckOutAt
        datetime decidedAt
        string decisionNote
    }
    LEAVE_REQUESTS {
        uuid id PK
        uuid userId FK
        enum type
        date startDate
        date endDate
        enum status
        uuid decidedById FK
        string description
        datetime decidedAt
        string decisionNote
    }
    NOTIFICATIONS {
        uuid id PK
        uuid userId FK
        enum type
        string title
        string body
        string link
        datetime readAt
    }
```

Veritabanı kuralları:
- `attendance_records`: kişi başına en fazla **bir açık kayıt** (`checkOutAt IS NULL`) — kısmi benzersiz indeks; eşzamanlı iki giriş taramasından yalnızca biri kayıt açar.
- `leave_requests`: `endDate >= startDate` kontrolü.
- Konum koordinatı hiçbir tabloda tutulmaz; yalnızca doğrulama yöntemi ve doğruluk (metre).

## Hafta 5: kargo ve rezervasyon

```mermaid
erDiagram
    USERS ||--o{ PARCELS : "alıcısı"
    USERS ||--o{ PARCELS : "kaydeder / teslim eder"
    RESOURCES ||--o{ RESERVATIONS : "rezerve edilir"
    USERS ||--o{ RESERVATIONS : "rezerve eder / iptal eder"

    PARCELS {
        uuid id PK
        uuid recipientId FK
        string carrier
        string trackingNumber
        string description
        datetime arrivedAt
        enum status "WAITING | DELIVERED | RETURNED | CANCELLED"
        uuid registeredById FK
        datetime deliveredAt
        string deliveredToName "teslim alan kişi"
        uuid handedOverById FK
        datetime statusChangedAt
        string note
    }
    RESOURCES {
        uuid id PK
        string name UK
        enum type "ROOM | DESK"
        int capacity
        string location
        string[] equipment
        enum status "AVAILABLE | MAINTENANCE | OUT_OF_SERVICE"
    }
    RESERVATIONS {
        uuid id PK
        uuid resourceId FK
        uuid userId FK
        string title
        datetime startAt
        datetime endAt
        enum status "ACTIVE | CANCELLED | AUTO_CANCELLED"
        datetime checkedInAt
        uuid cancelledById FK
        datetime cancelledAt
        string cancelReason
    }
```

Veritabanı kuralları:
- `reservations`: aynı kaynakta zaman aralığı çakışan iki `ACTIVE` kayıt olamaz — `btree_gist` ile `EXCLUDE` kısıtı (`reservations_no_overlap`). Aralık yarı açıktır `[startAt, endAt)`: ardışık rezervasyonlar çakışmaz. Eşzamanlı isteklerden yalnızca biri kaydedilir (RES-03, REL-01).
- `reservations`: `endAt > startAt`; `resources`: `capacity >= 1`.
- `parcels`: `DELIVERED` durumunda `deliveredAt` ve `deliveredToName` zorunlu (PRC-04).

## Hafta 7: acil durum, KVKK talepleri, hesap bağlantıları

```mermaid
erDiagram
    USERS ||--o{ ACCOUNT_TOKENS : "sıfırlar / doğrular"
    USERS ||--o{ EMERGENCY_EVENTS : "başlatır / sonlandırır"
    EMERGENCY_EVENTS ||--o{ EMERGENCY_PEOPLE : "listeler"
    USERS ||--o{ EMERGENCY_PEOPLE : "çalışan olarak"
    VISITS ||--o{ EMERGENCY_PEOPLE : "ziyaretçi olarak"
    EMERGENCY_PEOPLE ||--o{ EMERGENCY_STATUS_CHANGES : "geçmişi"
    USERS ||--o{ DATA_REQUESTS : "talep eder / açar / karar verir"
    VISITORS ||--o{ DATA_REQUESTS : "adına talep"

    ACCOUNT_TOKENS {
        uuid id PK
        uuid userId FK
        enum purpose "PASSWORD_RESET | EMAIL_VERIFICATION"
        string tokenHash UK "SHA-256"
        string email "doğrulamada gönderilen adres"
        datetime expiresAt
        datetime usedAt
    }
    EMERGENCY_EVENTS {
        uuid id PK
        enum status "ACTIVE | ENDED"
        string note
        uuid startedById FK
        datetime startedAt
        uuid endedById FK
        datetime endedAt
        string endNote
    }
    EMERGENCY_PEOPLE {
        uuid id PK
        uuid eventId FK
        enum personType "EMPLOYEE | VISITOR"
        uuid userId FK
        uuid visitId FK
        enum status "UNVERIFIED | CHECKED | EVACUATED"
        uuid markedById FK
        datetime markedAt
    }
    EMERGENCY_STATUS_CHANGES {
        uuid id PK
        uuid personId FK
        enum fromStatus
        enum toStatus
        uuid changedById FK
        datetime changedAt
    }
    DATA_REQUESTS {
        uuid id PK
        enum type "ACCESS | RECTIFICATION | ERASURE"
        enum subjectType "EMPLOYEE | VISITOR"
        uuid userId FK
        uuid visitorId FK
        uuid createdById FK
        string description
        enum status "PENDING | APPROVED | REJECTED | CANCELLED"
        datetime dueAt "talep + 30 gün"
        uuid decidedById FK
        datetime decidedAt
        string decisionNote
    }
```

Veritabanı kuralları:
- `emergency_events`: aynı anda tek `ACTIVE` olay — kısmi benzersiz indeks `emergency_events_one_active` (K20); `ENDED` ise `endedAt` zorunlu.
- `emergency_people`: çalışan satırında `userId`, ziyaretçi satırında `visitId` zorunlu (`emergency_people_subject`); aynı olayda aynı kişi bir kez. Ad gibi kişisel veri kopyalanmaz, bağlantı tutulur.
- `data_requests`: konu türüne göre `userId` ya da `visitorId` zorunlu (`data_requests_subject`).
- `account_tokens`: token değil yalnızca SHA-256 özeti; tek kullanımlık (`usedAt`).
- `visitors.anonymizedAt`: saklama süresi dolan ya da silme talebi onaylanan ziyaretçinin ad, e-posta ve telefonu anonimleştirilir (K23, K24).
- Hafta 7 migration'ı mevcut kullanıcıları e-postası doğrulanmış sayar (`emailVerifiedAt = createdAt`, K22).

## Ziyaret durum makinesi

```mermaid
stateDiagram-v2
    [*] --> PLANNED
    PLANNED --> CHECKED_IN : geçerli QR taraması
    CHECKED_IN --> CHECKED_OUT : çıkış taraması
    PLANNED --> CANCELLED : davet iptali
    PLANNED --> EXPIRED : süre dolumu
    CHECKED_OUT --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

Geçersiz sıra (ör. girişsiz çıkış) ve tekrar işlemleri `REJECTED_INVALID_STATE` olarak reddedilir ve `qr_scan_logs` içine kaydedilir.
