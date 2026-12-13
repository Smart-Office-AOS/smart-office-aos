# Hafta 9 iyileştirmeleri (H9-8)

Bu belge [#172](https://github.com/Smart-Office-AOS/smart-office-aos/issues/172) kapsamındaki üç maddenin kararını ve testini toplar. Maddeler [Hafta 8 test raporu](hafta8-test-raporu.md) §6'dan gelir. Hafta 9'da özellik dondurması sürdüğü için yeni özellik eklenmedi; üç madde de düzeltildi ve testlendi. Birinci maddede rol değişikliği artık bir sonraki istekte geçerli olur; ikinci maddede liste yanıtlarına `truncated` ve `limit` alanları eklendi ve ekranlar uyarı gösterir. Üçüncü madde yanıtı değiştirmez; yalnızca sayımın yapıldığı yer değişti.

| # | Madde | Karar | Test |
|---|---|---|---|
| 1 | Rol değişikliği erişim belirtecine en çok 15 dakika geç yansıyor | **Düzeltildi** | `securityEdges.int.test.js` (3 test), `authMiddleware.test.js` |
| 2 | Sayfalamasız sabit sınırlı listeler: sınırı aşan kayıt görünmüyor | **Düzeltildi** (uyarı; sayfalama yok) | `limitedList.test.js`, `leave.int.test.js`, `PageStates.test.jsx` |
| 3 | Rapor özetinde ziyaret sayımı uygulamada yapılıyor | **Düzeltildi** (sayım veritabanında; önce/sonra ölçümü) | `reportVisitsSummary.int.test.js` (4 test), `reports.int.test.js`; ölçüm §3 |

İlk iki maddenin sonuçları (13.12.2026, yerel): backend birim 422/422, entegrasyon 232/232, ön yüz 135/135, E2E 59 geçti ve 3 atlandı. Üçüncü maddenin sonuçları §3'tedir. Atlanan 3 test telefon görünümünde bilerek atlanan testlerdir; Hafta 8 raporunda da aynı sayı vardır.

## 1. Rol değişikliği (düzeltildi)

**Sorun:** roller erişim belirtecinden okunuyordu. ADMIN bir kullanıcının rolünü kaldırınca eski belirteç süresi dolana kadar (en çok 15 dakika) eski rolle çalışıyordu.

**Neden oturum kapatma seçilmedi:** rol değişince oturumları kapatmak yalnızca yenileme belirteçlerini iptal eder. Elde olan erişim belirteci 15 dakika daha geçerli kalır, sorun çözülmez.

**Düzeltme:** `authenticateToken` zaten her istekte hesabın aktif olup olmadığını okuyordu (H8-6, B1). Bu okuma artık rolleri de getiriyor ve yetki kontrolü veritabanındaki rollerle yapılıyor (`backend/src/services/accountStatus.js`). Belirteçteki `roles` alanı yetki için kullanılmıyor.

- Okuma tek sorgudur: `users`, `user_roles` ve `roles` tabloları birincil anahtarlar üzerinden birleştirilir. Prisma'nın iç içe seçimi aynı iş için üç ayrı sorgu üretiyordu; korumalı her istekte çalıştığı için parametreli `$queryRaw` kullanıldı.
- Yük testi bu değişiklikten sonra yeniden çalıştırılmadı. Hafta 8 ölçümü tek tablolu birincil anahtar okumasıyla yapılmıştı.
- Arayüzdeki menü, kullanıcı bilgisi yeniden alınana kadar (sayfa yenilemesi ya da yeniden giriş) eski rollere göre görünebilir. API her istekte yeni rolleri uygular; yetkisi kalmayan sayfa `403` alır.

**Testler** (`backend/tests/integration/securityEdges.int.test.js`). Üçü de değişiklikten önce kırmızıydı:

| Vaka | Beklenen | Değişiklikten önce |
|---|---|---|
| Resepsiyon rolü kaldırılan kullanıcının eski belirteci `GET /api/reception/today` | `403` | `200` |
| Resepsiyon rolü eklenen kullanıcının eski belirteci aynı uç | `200` | `403` |
| Belirteçte `ADMIN` yazan, veritabanında `EMPLOYEE` olan kullanıcı `GET /api/users` | `403` | `200` |

Belirteçteki rolü değiştirmek imzayı bozar ve `401` alır. Üçüncü vaka, imzası geçerli ama rol listesi veritabanıyla uyuşmayan bir belirteci sınar.

## 2. Sabit sınırlı listeler (düzeltildi: uyarı)

**Sorun:** on liste ucu sayfalama yapmıyor, sabit bir sınırda kesiliyordu; sınırı aşan kayıtlar uyarısız kayboluyordu.

**Karar:** sayfalama yerine uyarı. Sayfalama on uçta istemci ve sunucu değişikliği, yeni ekran davranışı demektir; dondurma süresince yeni özellik sayılır. Uyarı yalnızca eksik listeyi görünür kılar. Sınırlar değişmedi.

- Sunucu sınırdan bir fazla kayıt ister; fazlası varsa listeyi sınırda keser ve yanıta `truncated: true` ile `limit` ekler (`backend/src/utils/limitedList.js`). Uçlar ve sıraları [API sözleşmesi §1.3](../api/api-sozlesmesi.md#13-başarılı-yanıt-biçimi) bölümündedir.
- Arayüzde ortak `TruncatedNotice` bileşeni dokuz ekranda listenin üstünde "Liste N kayıtla sınırlı; tüm kayıtlar gösterilmiyor." uyarısını ve ekrana göre bir ipucu gösterir: İzinlerim, Kargolarım, resepsiyon kargo listesi, Onaylar (izin ve düzeltme sekmeleri), Devam (düzeltme taleplerim), Rezervasyonlarım, devam incelemeleri, KVKK taleplerim ve resepsiyonun açtığı ziyaretçi KVKK talepleri.
- `GET /data-requests/me` (sınır kişi başına 100 talep): istemci sarmalayıcısı önce yalnızca diziyi döndürüyordu; artık yanıtın tamamını döndürür ve iki KVKK ekranı uyarıyı gösterir (`Privacy.test.jsx`).
- **Arayüzde uyarı gösterilmeyen:** `GET /reservations` (ADMIN listesi), çünkü arayüzde kullanılmıyor.
- `GET /attendance/me` ve `GET /attendance` uçlarında 2000 satırlık güvenlik sınırı var. Bu uçlar tarih aralığıyla çalışır ve [#172](https://github.com/Smart-Office-AOS/smart-office-aos/issues/172) listesinde değildi; değiştirilmedi.

**Testler:** `backend/tests/limitedList.test.js` (sınırın altı, sınır, sınırın bir fazlası, dönüştürmenin yalnızca kalan kayıtlara uygulanması); `backend/tests/integration/leave.int.test.js` (`GET /leave-requests/me` 200 kayıtta `truncated: false`, 201 kayıtta `truncated: true` ve 200 kayıt; kesilen kayıt en eskisi); `frontend/src/components/PageStates.test.jsx`.

## 3. Rapor özetinde ziyaret sayımı (düzeltildi)

**Sorun:** `GET /reports/summary` ziyaret bölümü aralıktaki her ziyaretin beş alanını uygulamaya okuyor, sayımları (duruma göre, günlük, saatlik yoğunluk, ortalama süre) JavaScript'te yapıyordu. Süre ve bellek ziyaret sayısıyla doğrusal artıyordu.

**Neden yalnızca `groupBy` yetmedi:** günlük sayım ve saatlik yoğunluk her satırın İstanbul gününe ve saatine göre gruplanmasını ister. Prisma `groupBy` bir ifadeye (gün, saat) göre gruplayamaz. Bu yüzden bölüm, departman kapsamı dahil, parametreli `$queryRaw` ile yazıldı (`backend/src/services/reportService.js`, `visitsSummary`). Diğer bölümler (devam, kargo, rezervasyon) değişmedi.

**Davranış korunarak:** önce eski uygulamaya karşı yeni bir entegrasyon testi yazıldı ve eski kodda yeşil görüldü; aynı test yeni kodda da yeşil. Yanıt biçimi değişmedi.

- Gün ve saat, `istanbulTime.js` ile aynı biçimde sabit UTC+3 ile hesaplanır.
- Süre her ziyaret için dakikaya yuvarlanır (yarım dakika yukarı, en az 0); yuvarlama `numeric` türünde yapılır. Toplam ve adet veritabanından gelir, ortalama eskisi gibi JavaScript'te alınır.
- Tarih parametreleri UTC'ye çevrilerek karşılaştırılır. Testler veritabanının oturum saat dilimi `Europe/Istanbul` yapılarak da koşuldu, sonuç aynı.
- `reportVisitsSummary.int.test.js` vakaları: İstanbul gün sınırı (UTC 20:59:59.999 ve 21:00), aralığın iki ucu, 30 ve 150 saniyelik süreler (yarım dakika), çıkışı olmayan giriş, departman kapsamı, departmanı olmayan yönetici, ziyareti olmayan departman (ortalama `null`).

**Ölçüm (önce ve sonra, aynı veride):** ayrı ve geçici bir veritabanına (`smart_office_perf`, ölçümden sonra silindi) aşağıdaki SQL ile sentetik ziyaretler yazıldı. Diğer bölümlerin tabloları boş bırakıldı. `reportService.summary` ADMIN olarak, en uzun izinli aralıkla (92 gün) çağrıldı. Her hacimde önce iki uygulamanın tam yanıtlarının aynı olduğu doğrulandı. Sonra her uygulama ayrı bir süreçte ölçüldü: 3 ısınma çağrısından sonra 15 ölçüm. Eski uygulama ölçüm için geçici olarak ayrı bir dosyaya kopyalandı ve ölçümden sonra silindi.

| Aralıktaki ziyaret | Uygulama | En kısa | Ortanca | p95 | Süreç belleği (heap, en çok) |
|---|---|---|---|---|---|
| 10 000 | önce | 79,0 ms | 94,4 ms | 135,5 ms | 46 MB |
| 10 000 | sonra | 10,1 ms | 12,3 ms | 15,1 ms | 10 MB |
| 50 000 | önce | 450,6 ms | 528,5 ms | 858,1 ms | 158 MB |
| 50 000 | sonra | 37,6 ms | 46,7 ms | 87,0 ms | 10 MB |
| 100 000 | önce | 898,4 ms | 992,1 ms | 1 342,1 ms | 317 MB |
| 100 000 | sonra | 47,8 ms | 71,4 ms | 108,4 ms | 10 MB |

- 100 000 ziyarette ortanca süre yaklaşık 14 kat kısaldı. Bellek ziyaret sayısından bağımsız kaldı.
- Ortam: 4 çekirdekli bulut oturumu, Node 22.23.5, PostgreSQL 16.15, uygulama ve veritabanı aynı makinede, ağ gecikmesi yok. Ölçüm tek kullanıcıyla yapıldı; yük testi değildir.
- İlk "önce" ölçümü (aynı gün, önceki oturum) benzer değerler vermişti: 100 000 ziyarette ortanca 901,1 ms, 311 MB.
- SRS bu uç için bir süre hedefi vermez (PERF-01 ölçüp raporlamayı, PERF-02 sayfalama ve indeksi ister). Ölçüm hedef olarak değil, değişikliğin etkisi olarak raporlanmıştır.

**Ölçüm verisi:** ziyaretler 40 ev sahibi ve 2000 ziyaretçiye rastgele dağıtıldı; başlangıçlar 92 güne ve 06:00–15:00 (UTC) arasına yayıldı. Durumların 3/7'si `CHECKED_OUT`, geri kalanı `CHECKED_IN`, `PLANNED`, `CANCELLED` ve `EXPIRED` arasında eşit dağıldı; %20'si davetsiz. Kullanılan SQL:

```sql
-- Sentetik ölçüm verisi (yalnızca smart_office_perf). :n ziyaret ekler.
INSERT INTO departments (id, name, "updatedAt") VALUES ('perf-dep', 'Perf Departman', now()) ON CONFLICT DO NOTHING;
INSERT INTO users (id, email, "passwordHash", "firstName", "lastName", "departmentId", "updatedAt")
SELECT 'perf-host-' || g, 'perf-host-' || g || '@example.test', 'x', 'Perf', 'Host' || g, 'perf-dep', now()
FROM generate_series(1, 40) g ON CONFLICT DO NOTHING;
INSERT INTO visitors (id, "fullName") SELECT 'perf-vis-' || g, 'Perf Ziyaretçi ' || g FROM generate_series(1, 2000) g ON CONFLICT DO NOTHING;
-- 92 günlük aralığa (2026-09-12 … 2026-12-12) dağılmış ziyaretler; mesai 06:00-15:00 UTC.
INSERT INTO visits (id, "visitorId", "hostId", source, purpose, "scheduledStart", "scheduledEnd", status, "checkedInAt", "checkedOutAt", "updatedAt")
SELECT gen_random_uuid()::text,
       'perf-vis-' || (1 + (random() * 1999)::int),
       'perf-host-' || (1 + (random() * 39)::int),
       (CASE WHEN random() < 0.2 THEN 'WALK_IN' ELSE 'INVITED' END)::"VisitSource",
       'Toplantı',
       s, s + interval '1 hour',
       st::"VisitStatus",
       CASE WHEN st IN ('CHECKED_IN','CHECKED_OUT') THEN s + interval '5 minutes' END,
       CASE WHEN st = 'CHECKED_OUT' THEN s + interval '55 minutes' END,
       now()
FROM (
  SELECT timestamp '2026-09-12 06:00' + (floor(random() * 92) || ' days')::interval + (floor(random() * 540) || ' minutes')::interval AS s,
         (ARRAY['CHECKED_OUT','CHECKED_OUT','CHECKED_OUT','CHECKED_IN','PLANNED','CANCELLED','EXPIRED'])[1 + floor(random() * 7)::int] AS st
  FROM generate_series(1, :n)
) x;
ANALYZE visits;
```

`psql -v n=10000 -f seed.sql` ile çalıştırıldı (önce ve sonra aynı veritabanında); 50 000 ve 100 000 için sırasıyla 40 000 ve 50 000 ziyaret eklendi.
