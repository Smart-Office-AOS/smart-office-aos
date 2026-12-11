# Hafta 6 uçtan uca demo ve kabul (#137)

**Tarih:** 11 Aralık 2026, 18:59–19:05 (İstanbul)  
**Ortam:** Yerel geliştirme (`docs/kurulum.md`): PostgreSQL 16, `node src/index.js` ile API, `npm run dev` ile arayüz. Tarayıcı 1280×860; 7. adım iPhone 13 görünümünde.  
**Kod:** `claude/relaxed-mayer-nvlott` dalı (#130–#136)  
**Veri:** Sentetik. Seed kullanıcılarına ek olarak dört uydurma çalışan (`demo-*@smartoffice.test`) ve 7–11 Aralık için uydurma ziyaret, devam, kargo ve rezervasyon kayıtları.

## Sonuç

Kabul adımlarının hepsi tarayıcıda beklendiği gibi çalıştı. Genel bakış ve rapor ekranındaki her sayı aynı anda çalıştırılan SQL sorgusuyla karşılaştırıldı ve hepsi tuttu (aşağıdaki tablo). Açık hata kalmadı. K16–K19 kararları hâlâ ekip onayı bekliyor.

| # | Adım | Sonuç |
|---|---|---|
| 1 | Admin genel bakışta anlık doluluğu, bugünün sayılarını ve son 7 günün grafiğini görür | ✅ |
| 2 | Admin raporları tarih aralığı, departman ve rapor türüne göre süzer | ✅ |
| 3 | Admin ziyaret raporunu Excel ve PDF olarak indirir | ✅ |
| 4 | Departman yöneticisi yalnızca kendi departmanının ziyaret ve devam raporunu görür | ✅ |
| 5 | Resepsiyon bugünkü ziyaretler ekranında doluluk kartını, Raporlar'da ziyaret ve kargo raporunu görür | ✅ |
| 6 | Her dışa aktarma audit log'a "Rapor dışa aktarıldı" olarak düşer; kaynak filtresi çalışır | ✅ |
| 7 | Genel bakış telefonda okunur | ✅ |

## Hazırlık

- `smart_office` veritabanı Hafta 5 demosundan kalan seed verisiyle kullanıldı.
- Sentetik veri bir betikle doğrudan veritabanına yazıldı: 4 çalışan (Muhasebe 2, Bilgi Teknolojileri 2), 7–11 Aralık iş günlerinde 26 devam kaydı (bugün 4'ü açık), 17 ziyaret (bugün 2'si içeride), 6 kargo (2'si bekliyor) ve 13 rezervasyon. Kişi adları, e-posta adresleri ve telefonlar uydurmadır.
- Ekran görüntüleri Playwright ile alındı. Demo betiği üç kez çalıştırıldığı için audit log'da 8 dışa aktarma kaydı var.

## Sayıların veritabanıyla karşılaştırılması (RPT-06)

Sorgular İstanbul günüyle (`at time zone 'Europe/Istanbul'`) ve K18 tanımlarıyla yazıldı.

| Ekran | Gösterge | Ekran | SQL |
|---|---|---|---|
| Genel bakış | İçerideki çalışan (bugün açılmış, kapanmamış, reddedilmemiş devam kaydı) | 4 | 4 |
| Genel bakış | İçerideki ziyaretçi (bugün giriş yapmış, `CHECKED_IN`) | 2 | 2 |
| Genel bakış | Bugünkü ziyaret / giriş yapan | 4 / 3 | 4 / 3 |
| Genel bakış | Bekleyen kargo / bugün gelen | 2 / 3 | 2 / 3 |
| Genel bakış | Bugünkü rezervasyon | 3 | 3 |
| Raporlar, son 7 gün | Ziyaret / davetsiz / giriş yapan / ortalama süre | 17 / 4 / 14 / 54 dk | 17 / 4 / 14 / 54 dk |
| Raporlar, son 7 gün | Rezervasyon / iptal / otomatik iptal | 14 / 1 / 2 | 14 / 1 / 2 |
| Raporlar, Muhasebe | Devam: çalışan / kişi-gün / toplam süre | 2 / 8 / 51 sa 50 dk | 2 / 8 / 3110 dk |
| Raporlar, son 7 gün | Oda kullanım oranı | %10 | 900 dk ÷ (3 oda × 600 dk × 5 iş günü) = %10 |

## Adımlar

### 1. Genel bakış
`admin` → **Genel bakış**. Solda binada şu an kim var (departman kırılımıyla), sağda bugünün sayıları, altta son 7 günün ziyaret grafiği. Ekran 30 saniyede bir tazeleniyor; sekme gizliyken istek atılmıyor. Grafikte yalnızca en yüksek gün etiketli; diğer değerler üzerine gelince ya da **Tablo olarak göster** ile okunuyor.

![Genel bakış](1-genel-bakis.jpg)

### 2. Filtreli raporlar
**Raporlar** → **Son 7 gün**, **Ziyaret** sekmesi: sayı kartları, günlük ziyaret ve yoğun saat grafikleri, sayfalı kayıt tablosu.

![Ziyaret raporu](2a-raporlar-ziyaret.jpg)

Departman **Muhasebe**, **Devam** sekmesi: yalnızca Muhasebe çalışanları; geç girişler "Geç" rozetiyle.

![Muhasebe devam raporu](2b-raporlar-devam-muhasebe.jpg)

**Rezervasyon** sekmesi: oda kullanım oranı iş günlerinin 08:00–18:00 aralığına göre hesaplanıyor (K18).

![Rezervasyon raporu](2c-raporlar-rezervasyon.jpg)

### 3. Excel ve PDF
**Excel** düğmesi `rapor-visits-2026-12-05_2026-12-11.xlsx` dosyasını indirdi. Dosya openpyxl ile uyarısız açıldı: "Ziyaret raporu" sayfası, 17 satır ve başlık, süre sütunu sayı olarak.

![Excel indirildi](3a-excel-indirildi.jpg)

**PDF** düğmesi aynı aralığın yatay A4 raporunu indirdi. Türkçe karakterler doğru, altta sayfa numarası var. Raporlarda ziyaretçinin e-posta ve telefonu yer almıyor (K17).

![PDF ziyaret raporu](3b-pdf-ziyaret-raporu.jpg)

### 4. Departman yöneticisi kapsamı
`yonetici` (Bilgi Teknolojileri) → **Departman raporları**. Yalnızca **Ziyaret** ve **Devam** sekmeleri var, departman seçimi yok. Devam tablosunda yalnızca Bilgi Teknolojileri çalışanları görünüyor; başka bir departmanı adresle istemek `404 DEPARTMENT_NOT_FOUND` döndürüyor (entegrasyon testinde).

![Yönetici raporu](4-yonetici-departman-raporu.jpg)

### 5. Resepsiyon
`resepsiyon` → **Bugünkü ziyaretler**: tablonun üstünde anlık doluluk kartı.

![Doluluk kartı](5a-resepsiyon-doluluk-karti.jpg)

**Raporlar** → **Kargo**: resepsiyon yalnızca **Ziyaret** ve **Kargo** sekmelerini görüyor.

![Resepsiyon kargo raporu](5b-resepsiyon-kargo-raporu.jpg)

### 6. Audit log
`admin` → **Audit log**, kaynak **Rapor**. Her dışa aktarma tür, biçim, aralık ve satır sayısıyla listeleniyor. Filtre adres satırına yazıldığı için (`/admin/audit-log?entityType=REPORT`) bağlantı paylaşılabiliyor.

![Audit log rapor kayıtları](6-audit-rapor-kayitlari.jpg)

### 7. Telefonda genel bakış
`admin`, iPhone 13 görünümü. Kartlar iki sütuna iniyor, grafik ekran genişliğine sığıyor.

![Telefonda genel bakış](7-telefonda-genel-bakis.jpg)

## Bu demoda kontrol edilmeyenler

- 5000 satır sınırı (`EXPORT_TOO_LARGE`) ve 92 günlük aralık sınırı tarayıcıda denenmedi; satır sınırı `tests/reportExportLimit.test.js`'te, aralık sınırı birim ve entegrasyon testlerinde var.
- 30 saniyelik tazeleme tarayıcıda beklenmedi; arayüz testinde sahte zamanlayıcıyla kontrol ediliyor.

Küçük görsel notlar: tam sayfa ekran görüntülerinde sol menünün arka planı pencere yüksekliğinde bitiyor ve telefonda alt menü sayfanın ortasında görünüyor; ikisi de tam sayfa çekimin sonucu, uygulamada menü sabit kalıyor. Tarih-saat alanları headless Chromium'da ABD biçiminde görünüyor; bu tarayıcının yerel ayarından geliyor.
