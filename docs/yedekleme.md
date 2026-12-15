# Veritabanı yedekleme ve geri yükleme

Bu belge REL-02 (planlı yedek ve yedekleme kaydı) ve REL-03 (geri yüklemenin en az bir kez uygulanması) gereksinimlerini karşılar. Issue: [#159](https://github.com/Smart-Office-AOS/smart-office-aos/issues/159).

Betikler `scripts/backup/` altındadır:

| Betik | Ne yapar |
|---|---|
| `backup-db.sh` | `pg_dump` ile sıkıştırılmış yedek alır (özel biçim, `-Fc`), dosya adına UTC tarih-saat yazar, son `KEEP` yedeği saklar, her çalıştırmayı yedekleme kaydına yazar |
| `restore-db.sh` | Yedeği **boş** bir veritabanına geri yükler. Hedefte tablo varsa durur, üzerine yazmaz |
| `compare-db.js` | İki veritabanında her tablonun satır sayısını ve içerik özetini (md5) karşılaştırır; fark varsa çıkış kodu 1 |

## 1. Yedek alma

```bash
DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office bash scripts/backup/backup-db.sh
```

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `DATABASE_URL` | — (zorunlu) | Yedeklenecek veritabanı |
| `BACKUP_DIR` | depo kökünde `backups/` | Yedeklerin ve kaydın klasörü |
| `KEEP` | `7` | Saklanacak yedek sayısı. Eski yedek yalnızca yeni yedek başarılıysa silinir |
| `PG_DUMP` | `pg_dump` | Docker Compose için `docker compose exec -T db pg_dump` |

Dosya adı: `<veritabanı>-<YYYYMMDD-HHMMSS>.dump` (UTC). Yedek önce `.partial` uzantısıyla yazılır, tamamlanınca adı değiştirilir; yarım kalan dosya saklama sayısına girmez.

**Yedekleme kaydı** `backups/yedekleme-kaydi.csv` dosyasıdır. Her çalıştırma bir satır ekler:

```
baslangic,bitis,veritabani,dosya,boyut_bayt,sonuc,mesaj
```

`sonuc` `BASARILI` ya da `HATA` olur; hata satırında `pg_dump` mesajı bulunur. Bağlantı adresi (parola içerebilir) kayda yazılmaz.

### Docker Compose ortamında

Veritabanı `db` kapsayıcısında çalışıyorsa `pg_dump` kapsayıcının içinde çağrılır; çıktı makinedeki `backups/` klasörüne yazılır:

```bash
PG_DUMP="docker compose exec -T db pg_dump" \
DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office \
  bash scripts/backup/backup-db.sh
```

Buradaki `localhost`, kapsayıcının kendi içindeki PostgreSQL'dir. Servis adı (`db`) ve kullanıcı bilgileri `docker-compose.yml` ile aynıdır. Betik parolayı komut satırına yazmaz ve kapsayıcıya da geçirmez; `postgres:16` imajı kapsayıcı içindeki `localhost` bağlantısına parola sormaz (§5.6).

Bu biçim denendi (§5.5): yedek alındı, geri yüklendi ve karşılaştırmada fark çıkmadı.

Üretim kurulumunda (`docker-compose.prod.yml`) komut ve bağlantı bilgileri farklıdır; bkz. [`kurulum.md` §6.5](kurulum.md#65-yedek). O biçimle de yedek alındı (`BASARILI`).

## 2. Zamanlama (günlük)

Sunucuda `crontab -e` ile her gece 03:15'te (Türkiye saati sunucu saatine göre ayarlanır):

```cron
15 3 * * * cd /opt/smart-office-aos && mkdir -p backups && DATABASE_URL=postgresql://aos:PAROLA@localhost:5432/smart_office bash scripts/backup/backup-db.sh >> backups/cron.log 2>&1
```

- `mkdir -p backups` gerekli: çıktı yönlendirmesi (`>> backups/cron.log`) betikten önce açılır, klasör yoksa komut hiç çalışmaz.
- Parola crontab'a yazılmak istenmiyorsa PostgreSQL'in `~/.pgpass` dosyası kullanılır (izin `600`) ve adresten parola çıkarılır.
- Betikler adresteki parolayı `pg_dump`, `psql` ve `pg_restore`'un komut satırına yazmaz; parolayı ayırıp `PGPASSWORD` ortam değişkeniyle verir (`scripts/backup/pg-url.sh`). Böylece aynı makinedeki başka kullanıcılar parolayı `ps` ile göremez. `compare-db.js` adresleri `SOURCE_DATABASE_URL` ve `TARGET_DATABASE_URL` ortam değişkenlerinden okur; adresleri argüman olarak vermek hâlâ çalışır ama uyarı yazar.
- Docker Compose kurulumunda aynı satıra `PG_DUMP="docker compose exec -T db pg_dump"` eklenir.
- Kayıt dosyası haftalık kontrol edilir: son satır `BASARILI` değilse ya da son satırın tarihi bir günden eskiyse yedek alınmamıştır.

Bulut kurulumu Hafta 9'da yapılacak; zamanlama o sunucuda bu satırla kurulur ve kayıt bu belgeye eklenir.

## 3. Kişisel veri ve erişim (KVKK)

- Yedek dosyaları veritabanının tamamını içerir: çalışan ve ziyaretçi adları, e-posta ve telefon numaraları, giriş-çıkış kayıtları, audit log. Kayıt dosyası yalnızca veritabanı adını, dosya adını ve boyutu içerir.
- Betik dosyaları yalnızca sahibine okunur oluşturur (`umask 077`). `backups/` klasörü depoya girmez (`.gitignore`).
- Yedekler uygulama sunucusunda, veritabanı yöneticisi hesabının erişebildiği klasörde tutulur. Erişim: sistem yöneticisi (proje ekibinde ADMIN rolündeki kişi). Yedekler e-postayla ya da paylaşılan sürücüyle dağıtılmaz.
- Saklama süresi: son 7 günlük yedek. Silme talebiyle anonimleştirilen bir kişinin verisi eski yedeklerde en çok 7 gün daha kalır; yedekler geri yüklenirse silme işlemleri (audit log'daki `DATA_REQUEST_DECIDED` kayıtları) yeniden uygulanmalıdır.
- Sunucu dışına kopya (ör. nesne depolama) alınacaksa şifreli olmalıdır; bu Hafta 9 bulut kurulumunda kararlaştırılacak.

## 4. Geri yükleme

`restore-db.sh` ve `createdb` makinede PostgreSQL istemci araçlarını (`createdb`, `psql`, `pg_restore`, sürüm 16) gerektirir. Veritabanı Docker Compose ile çalışıyor ve makinede bu araçlar yoksa §4.1'deki komutlar kullanılır.

1. Boş bir veritabanı oluşturun (var olan veritabanının üzerine yüklenmez):

   ```bash
   createdb -O aos smart_office_restore
   ```

2. Yedeği yükleyin:

   ```bash
   TARGET_DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_restore \
     bash scripts/backup/restore-db.sh backups/smart_office-20261212-031500.dump
   ```

3. (Prova için) kaynakla karşılaştırın:

   ```bash
   SOURCE_DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office \
   TARGET_DATABASE_URL=postgresql://aos:aos_dev_pass@localhost:5432/smart_office_restore \
     node scripts/backup/compare-db.js
   ```

4. Uygulamanın `.env` dosyasında `DATABASE_URL`'i geri yüklenen veritabanına çevirip arka ucu başlatın, giriş yapın. Göç geçmişi (`_prisma_migrations`) yedekte olduğu için `npx prisma migrate status` "Database schema is up to date" demelidir.

### 4.1 Docker Compose ortamında (makinede PostgreSQL araçları olmadan)

Araçlar kapsayıcının içinde çalışır; yedek dosyası standart girdiden verilir:

```bash
docker compose exec -T db createdb -U aos smart_office_restore
```

```bash
docker compose exec -T db pg_restore -U aos -d smart_office_restore --no-owner --exit-on-error < backups/smart_office-20261212-031500.dump
```

Bu yolda `restore-db.sh`'nin "hedef boş mu" denetimi yoktur: hedef veritabanının yeni oluşturulduğundan emin olun.

## 5. Geri yükleme provası

**Tarih:** 12 Aralık 2026, 12:19 UTC (15:19 İstanbul)
**Ortam:** Yerel geliştirme kapsayıcısı, Ubuntu 24.04, PostgreSQL 16.15, `pg_dump`/`pg_restore` 16.15. §5.1–5.4 aynı makinedeki PostgreSQL ile, §5.5 Docker Compose ile yapıldı.
**Kaynak:** `smart_office_load`, yük testinden ([`docs/test/yuk-testi.md`](test/yuk-testi.md)) sonra kalan sentetik veri (42 MB, 28 tablo). Prova öncesinde bu veritabanına bağlı arka uç durduruldu; böylece yedek ile karşılaştırma arasında zamanlanmış görevler veriyi değiştirmedi.

### 5.1 Yedek alma

| # | Komut | Sonuç |
|---|---|---|
| 1 | `backup-db.sh` (`smart_office_load`) | `BASARILI`, 4 759 647 bayt, 1 sn'den kısa |
| 2 | Aynı komut, 2 sn sonra | `BASARILI`, aynı boyut |
| 3 | Olmayan veritabanı (`olmayan_vt`) | `HATA`, çıkış kodu 1; `pg_dump` mesajı kayda yazıldı, yarım dosya kalmadı |
| 4 | `KEEP=2` ile yeniden | `BASARILI`; en eski yedek silindi, son 2 yedek kaldı |

Yedekleme kaydı (`backups/yedekleme-kaydi.csv`), prova sonunda:

```
baslangic,bitis,veritabani,dosya,boyut_bayt,sonuc,mesaj
2026-12-12T12:19:02Z,2026-12-12T12:19:02Z,smart_office_load,smart_office_load-20261212-121902.dump,4759647,BASARILI,tamamlandı
2026-12-12T12:19:04Z,2026-12-12T12:19:05Z,smart_office_load,smart_office_load-20261212-121904.dump,4759647,BASARILI,tamamlandı
2026-12-12T12:19:10Z,2026-12-12T12:19:10Z,olmayan_vt,olmayan_vt-20261212-121910.dump,0,HATA,pg_dump: error: connection to server at "localhost" (127.0.0.1); port 5432 failed: FATAL:  database "olmayan_vt" does not exist
2026-12-12T12:19:11Z,2026-12-12T12:19:12Z,smart_office_load,smart_office_load-20261212-121911.dump,4759647,BASARILI,tamamlandı
```

Provada her satırın sonunda fazladan bir boşluk vardı (mesajın satır sonu boşluğa çevriliyordu); betik düzeltildi, yukarıdaki satırlarda bu boşluk gösterilmedi.

Yedek dosyaları `-rw-------` (yalnızca sahibi) izniyle oluştu.

### 5.2 Geri yükleme ve karşılaştırma

1. `createdb -O aos smart_office_restore`
2. `restore-db.sh backups/smart_office_load-20261212-121911.dump`: başarılı, 0,8 sn.
3. Aynı komut ikinci kez (hedef artık dolu): reddedildi, çıkış kodu 1. Mesaj: "Hedef veritabanı boş değil (28 tablo). Geri yükleme yalnızca boş veritabanına yapılır."
4. `compare-db.js` (kaynak `smart_office_load`, hedef `smart_office_restore`):

| Tablo | Kaynak satır | Hedef satır | İçerik özeti aynı |
|---|---:|---:|:---:|
| _prisma_migrations | 4 | 4 | evet |
| account_tokens | 0 | 0 | evet |
| attendance_corrections | 0 | 0 | evet |
| attendance_records | 1760 | 1760 | evet |
| audit_logs | 6888 | 6888 | evet |
| data_requests | 0 | 0 | evet |
| departments | 3 | 3 | evet |
| emergency_events | 0 | 0 | evet |
| emergency_people | 0 | 0 | evet |
| emergency_status_changes | 0 | 0 | evet |
| invitations | 4834 | 4834 | evet |
| kiosk_devices | 1 | 1 | evet |
| leave_requests | 0 | 0 | evet |
| login_attempts | 203 | 203 | evet |
| notice_versions | 2 | 2 | evet |
| notifications | 2654 | 2654 | evet |
| parcels | 0 | 0 | evet |
| qr_scan_logs | 2072 | 2072 | evet |
| qr_tokens | 24968 | 24968 | evet |
| reservations | 360 | 360 | evet |
| resources | 4 | 4 | evet |
| roles | 4 | 4 | evet |
| sessions | 203 | 203 | evet |
| user_roles | 52 | 52 | evet |
| users | 52 | 52 | evet |
| visitor_consents | 0 | 0 | evet |
| visitors | 13364 | 13364 | evet |
| visits | 13364 | 13364 | evet |

28 tablo, 0 fark.

Karşılaştırmanın farkı gerçekten yakaladığı da denendi. Hedefte bir departman adı SQL ile değiştirildi: betik `departments` satırını "**hayır**" olarak gösterdi, "1 fark" yazdı ve 1 koduyla çıktı. Değişiklik geri alınınca sonuç yeniden "0 fark" oldu.

### 5.3 Uygulamanın geri yüklenen veritabanında çalışması

- `npx prisma migrate status` (hedefte): "4 migrations found", "Database schema is up to date!"
- Arka uç `DATABASE_URL` geri yüklenen veritabanına çevrilerek başlatıldı (port 3300).
- Yük testi çalışanı (`yuk-employee-01@smartoffice.test`) ve seed admini giriş yaptı: ikisi de `200`.
- `GET /api/users/me`: `200`.
- `GET /api/visits` (admin): toplam 13 364 ziyaret, kaynakla aynı.
- `GET /api/reports/occupancy`: `200`.

### 5.4 Sonuç ve sınırlar

- REL-02: Yedek betiği ve kayıt dosyası çalışıyor. Kayıtta iki ardışık `BASARILI` satırı ve bir `HATA` satırı var. Günlük zamanlama (§2) bulut sunucusunda Hafta 9'da kurulacak; bu prova elle çalıştırıldı.
- REL-03: Geri yükleme bir kez uygulandı. 28 tablonun satır sayıları ve içerik özetleri aynı çıktı ve uygulama geri yüklenen veriyle çalıştı.
- Prova aynı makinede ve aynı PostgreSQL sürümüyle yapıldı. Başka bir sunucuya ya da farklı bir ana sürüme geri yükleme denenmedi.
- Docker Compose biçimi §5.5'te denendi.

### 5.5 Docker Compose biçimi

12 Aralık 2026, 12:44 UTC. Docker 29.9.3, `docker-compose.yml`'deki `db` servisi (`postgres:16`). Makinedeki PostgreSQL 5432 portunu kullandığı için servis ayrı bir proje adıyla (`-p aosyedek`) ve 55432 portuyla başlatıldı. Port dışında servis tanımı değiştirilmedi.

1. Kapsayıcıdaki `smart_office` veritabanına §5.1'deki yedek yüklendi.
2. `PG_DUMP="docker compose … exec -T db pg_dump"` ve kapsayıcı içi adres (`localhost:5432/smart_office`) ile `backup-db.sh`: `BASARILI`, 4 678 515 bayt.
3. Bu yedek makinedeki boş bir veritabanına `restore-db.sh` ile geri yüklendi. `compare-db.js` (kapsayıcı ile makine): 28 tablo, 0 fark.
4. Aynı yedek, makine araçları kullanılmadan, §4.1'deki komutlarla kapsayıcının içinde yeni bir veritabanına geri yüklendi. `compare-db.js`: 28 tablo, 0 fark.

### 5.6 Parolanın komut satırından çıkarılması

14 Aralık 2026, 13:36 UTC (güvenlik taraması M8). Makinedeki geliştirme PostgreSQL'i bütün yerel bağlantılara parolasız izin verdiği (`trust`) için parolanın gerçekten iletildiği, parola isteyen (`scram-sha-256`) geçici bir ikinci PostgreSQL 16 kümesinde denendi. Kullanıcı parolası özel karakter içeriyordu (`@`, `/`, `%`, `!`) ve adreste yüzde kodlamasıyla yazıldı.

1. `backup-db.sh`, `restore-db.sh` ve `compare-db.js` (adresler ortam değişkeninde) zinciri: yedek `BASARILI`, boş veritabanına geri yüklendi, karşılaştırma 28 tablo, 0 fark.
2. `pg_dump`, `psql` ve `pg_restore` bir sarmalayıcıyla çağrıldı ve komut satırları kaydedildi. Hiçbirinde parola yoktu; `PGPASSWORD` her çağrıda tanımlıydı.
3. Yanlış parolayla yedek: `HATA`, kayıtta `password authentication failed`, çıkış kodu 1.
4. Dolu hedefe geri yükleme eskisi gibi reddedildi.
5. Docker Compose biçimi (§1, `postgres:16`): parola kapsayıcıya geçmez. Resmî imaj kapsayıcı içindeki `localhost` bağlantısına parola sormadığı (`pg_hba.conf`'ta `127.0.0.1/32 trust`) için yedek `BASARILI` oldu. Yedek makinede boş bir veritabanına geri yüklendi; karşılaştırma 28 tablo, 0 fark.

Geçici küme, kapsayıcı ve deneme veritabanları denemeden sonra silindi.
