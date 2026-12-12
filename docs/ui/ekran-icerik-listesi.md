# Smart Office (AOS) – Ekran İçerik Listesi (Wireframe Girdisi)

> Durum: **Taslak v1** · Hazırlayan: Ömer · Tasarım: Google Stitch (Figma aktarımı teknik hata nedeniyle yapılamadı)
> Bu liste, her ekranda **neyin olacağını** söyler; **nasıl görüneceğine** karar vermek tasarım çalışmasıdır. İlk hedef kaba kutular (wireframe), görsel cila sonradan.
> Kaynaklar: `docs/srs/srs.md` (Bölüm 5), `docs/srs/kullanici-hikayeleri.md`, `docs/api/api-sozlesmesi.md`, `docs/rol-yetki-matrisi.md`
> **Teslim durumu (Hafta 9):** Kişisel ana sayfa, Profil, Ekibim ve Sistem ayarları ekranları yapılmadı ve menüden kaldırıldı; çalışanın ilk ekranı Davetlerim'dir. Karar: [#176](https://github.com/Smart-Office-AOS/smart-office-aos/issues/176).

## 1. Çizim kuralları

| Konu | Karar |
|---|---|
| Çerçeve boyutları | Masaüstü **1440×1024**, tablet **1024×768** (resepsiyon ve kiosk yatay), telefon **390×844** |
| Öncelik | Çalışan portalı **telefon öncelikli**; resepsiyon ve admin **masaüstü**; kiosk **tablet yatay** |
| Dil | Metinler Türkçe yazılır; uzun İngilizce karşılıklara yer bırakılır (P2) |
| Tarih/saat | Türkiye saati, `GG.AA.YYYY SS:DD` |
| Roller | Menüde yalnızca rolün erişebildiği öğeler görünür |
| Renk | Wireframe aşamasında gri tonları + tek vurgu rengi; durum renkleri aşağıda |
| Sorumluluk reddi | Acil durum ekranında zorunlu uyarı (SRS EMG-06) |

### Durum rozetleri (tüm ekranlarda aynı)

| Durum | Metin | Önerilen renk |
|---|---|---|
| `PLANNED` | Planlandı | Mavi |
| `CHECKED_IN` | İçeride | Yeşil |
| `CHECKED_OUT` | Ayrıldı | Gri |
| `CANCELLED` | İptal | Kırmızı |
| `EXPIRED` | Süresi doldu | Turuncu |
| Kargo: bekliyor / teslim edildi / iade | Bekliyor / Teslim edildi / İade | Turuncu / Yeşil / Gri |
| İzin/düzeltme: bekliyor / onaylandı / reddedildi | – | Turuncu / Yeşil / Kırmızı |

## 2. Önce çizilecek ortak bileşenler (yaklaşık 1 saat)

Ekranlardan önce bunları bileşen (component) olarak çiz, her yerde yeniden kullan:

1. **Uygulama kabuğu:** üst çubuk (logo, bildirim zili + okunmamış sayısı, kullanıcı menüsü, dil seçici) + yan menü (rol bazlı) + sayfa başlığı alanı. Telefonda yan menü alt sekme çubuğuna ya da hamburger menüye dönüşür.
2. **Veri tablosu:** arama kutusu, filtre alanları, sıralanabilir sütun başlıkları, satır eylemleri, sayfalama (`Önceki / 1 2 3 / Sonraki`, sayfa başına adet).
3. **Form alanları:** metin, seçim, tarih-saat, çoklu seçim, hata mesajı altta, zorunlu alan işareti.
4. **Durum rozeti**, **buton** (birincil, ikincil, tehlikeli), **onay penceresi** (modal), **toast** bildirimi.
5. **Ortak durumlar:** yükleniyor (iskelet), boş durum (“Henüz kayıt yok” + yönlendirme), hata (genel + yeniden dene), yetkisiz (403).

## 3. Ekranlar

### 3.1 Giriş (issue #14)
**Rol:** herkes · **Çerçeve:** masaüstü + telefon

| Öğe | Not |
|---|---|
| Logo ve ürün adı | |
| E-posta, parola (göster/gizle), **Giriş yap** | |
| “Parolamı unuttum” bağlantısı | P1 (Hafta 7) |
| Dil seçici (TR/EN) | |

**Durumlar (ayrı çizin):** geçersiz e-posta/parola (genel mesaj, hangisinin yanlış olduğu belirtilmez); hesap pasif; **çok fazla deneme** (“15 dakika sonra tekrar deneyin”, kalan süre); ağ hatası.
**API:** `POST /auth/login`

*Uygulanan (Hafta 7, #146):* "Parolamı unuttum" bağlantısı çalışıyor; e-postası doğrulanmamış hesap girişte açıklayıcı mesaj görür (`EMAIL_NOT_VERIFIED`). Giriş kartıyla aynı görünümde üç ek ekran (oturum gerektirmez):
- **Parolamı unuttum** (`/forgot-password`): e-posta alanı; her e-postada aynı onay mesajı ("kayıtlıysa bağlantı gönderildi", 30 dk geçerli).
- **Yeni parola** (`/reset-password`): yeni parola ve tekrarı (8–128); başarıda "tüm oturumlar kapatıldı" bilgisi ve Giriş yap; geçersiz bağlantıda **Yeni bağlantı iste**.
- **E-posta doğrulama** (`/verify-email`): sayfa açılınca bağlantı bir kez doğrulanır; sonuç ve girişe dönüş.
Bağlantıdaki token adres çubuğundan hemen silinir. **API:** `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/verify-email`

---

### 3.2 Yönetici paneli (issue #14)
**Rol:** ADMIN · **Çerçeve:** masaüstü (telefon düşük öncelik)

**Menü:** Genel bakış · Kullanıcılar · Departmanlar · Oda ve masalar · Raporlar · Onay bekleyenler · Audit log · Acil durum · KVKK talepleri · Sistem ayarları

**a) Genel bakış**
- KPI kartları: **içerideki çalışan**, **içerideki ziyaretçi**, bugünkü ziyaret sayısı, bekleyen kargo, bugünkü rezervasyon
- Grafik 1: saatlik yoğunluk (çubuk)
- Grafik 2: günlük ziyaretçi sayısı (çizgi, son 14 gün)
- “Son işlemler” kısa listesi (audit log'dan 5 satır)
- Tarih aralığı seçici

*Uygulanan (Hafta 6, #133):* "Şu an binada" kartı (içerideki çalışan, ziyaretçi, toplam ve departman tablosu); "Bugün" kartı (bugünkü ziyaret ve giriş yapan, bekleyen kargo, bugünkü rezervasyon, oda kullanımı); son 7 günün günlük ziyaret grafiği (tek seri, sütun) ve **Raporlara git** bağlantısı. Ekran 30 saniyede bir tazelenir, sekme gizliyken durur; sağ üstte "Son güncelleme". Saatlik yoğunluk grafiği Raporlar › Ziyaret'e taşındı; "Son işlemler" listesi ve tarih seçici genel bakışta yok (tarih aralığı Raporlar'da).

**b) Kullanıcılar** — tablo (ad, e-posta, departman, roller, durum) + arama + filtre (departman, durum) + sayfalama; **Yeni kullanıcı** butonu; satır eylemleri: düzenle, rolleri düzenle, pasife al.
- *Kullanıcı formu (panel/modal):* e-posta, ad, soyad, telefon, departman, rol(ler) (çoklu seçim), geçici parola.
- *Onay penceresi:* “Pasife al” (açıklamalı); kendi `ADMIN` rolünü kaldırma denemesinde **uyarı durumu**.
- *Hafta 7 (#146):* doğrulanmamış hesapta durum sütununda **"E-posta doğrulanmadı"** rozeti ve **Doğrulama gönder** eylemi; yeni kullanıcı oluşturulunca doğrulama bağlantısı gittiği bildirilir.

**c) Departmanlar** — liste (ad, yönetici, üye sayısı, durum) + yeni/düzenle formu + yönetici atama seçimi + üyeler listesi.

**c2) Oda ve masalar** (Hafta 5) — tablo (ad, tür, kapasite, konum, ekipman, durum) + tür / durum filtresi; ekle/düzenle modalı; bakıma alınınca ileri tarihli rezervasyon sayısı uyarısı.

**d) Raporlar** — rapor türü seçimi (ziyaretçi, devam, kargo, rezervasyon), tarih aralığı, departman filtresi, **önizleme tablosu**, **Excel / PDF indir** butonları.
*Uygulanan (Hafta 6, #134):* aralık seçici (Bugün, Son 7 gün, Son 30 gün, Bu ay, Tarih aralığı) ve departman seçimi (yalnızca ADMIN); rapor türleri sekme olarak, rolün kapsamındakiler görünür (`/admin/reports`, `/manager/reports`, `/reception/reports` aynı ekran). Her sekmede sayı kartları, günlük grafik (Ziyaret'te ayrıca yoğun saatler), sayfalı kayıt tablosu ve **Excel** / **PDF** düğmeleri. Grafiklerde "Tablo olarak göster" seçeneği var.

**e) Audit log** — tablo (zaman, kullanıcı, eylem, kaynak, IP) + filtre (kullanıcı, eylem türü, tarih aralığı) + satır detayı paneli (gerekçe, ek bilgi).
*Hafta 6 (#135):* kaynak türü filtresi eklendi; filtreler ve sayfa adres satırında tutulur (bağlantı paylaşılabilir). "Rapor dışa aktarıldı" kaydı tür, biçim, aralık ve satır sayısıyla özetlenir.

**f) Acil durum (P1)** — görünür **sorumluluk reddi bandı** (“Bu modül fiziksel alarm/sensör/turnikeye bağlı değildir…”), **Acil durum başlat** (tehlikeli buton + onay), durum: içeride görünen kişi listesi (ad, tür, durum: kontrol edildi / tahliye edildi / henüz doğrulanmadı), **Olayı sonlandır**, olay raporu.
*Uygulanan (Hafta 7, #145):* sorumluluk reddi bandı her durumda görünür. Olay yokken **Acil durum başlat** (onay penceresi, isteğe bağlı not). Olay sürerken kırmızı başlık kartı (başlangıç, başlatan, not, **Olayı sonlandır**) ve dört sayaç kartı (toplam, henüz doğrulanmadı, kontrol edildi, tahliye edildi; tıklanınca filtreler). Kişi listesi: ad, tür (çalışan/ziyaretçi), departman ya da şirket ve ev sahibi, son işaretleyen ve saat; her satırda **üç büyük işaret düğmesi** (en az 48 px, telefonda tam genişlik); arama ve durum filtresi; 10 saniyede bir tazelenir. Sonlandırma penceresi doğrulanmamış kişi sayısını uyarır. Altta **Geçmiş olaylar** tablosu ve **PDF** olay raporu. Olay sürerken ADMIN ve RECEPTION'a her sayfada kırmızı uyarı şeridi ("Kişi listesini aç").

**g) KVKK talepleri** (Hafta 7, #146) — durum (varsayılan bekleyenler) ve tür filtresi; geciken talep sayısı uyarısı; tablo (kişi ve türü, talep türü, açıklama, son tarih ve **Gecikti** rozeti, durum, karar veren); **Karar ver** penceresi: açıklama, sonucu anlatan uyarı (silmede kırmızı, geri alınamaz), not (retde; düzeltmede onayda da zorunlu), **Reddet / Onayla**; onaylı erişim talebinde **Döküm** indirme.

**API:** `GET/POST/PATCH /users`, `PUT /users/:id/roles`, `GET/POST/PATCH /departments`, `PUT /departments/:id/manager`, `GET /reports/occupancy|summary`, `GET /reports/:type`, `GET /reports/:type/export`, `GET /audit-logs` (Hafta 6), `POST /users/:id/resend-verification`, `/emergencies/*`, `/data-requests/*` (Hafta 7).

---

### 3.3 Resepsiyon (issue #15)
**Rol:** RECEPTION (+ ADMIN) · **Çerçeve:** tablet yatay ve masaüstü

**Menü:** Bugünkü ziyaretler · QR tarama · Davetsiz kayıt · Devam incelemesi · Kargo · Raporlar · Acil durum · Ziyaretçi KVKK talebi

*Hafta 8 (#153):* ADMIN bu bölümü de görür, ama resepsiyonun "Acil durum" bağlantısı ADMIN'in menüsünde gösterilmez (ADMIN kendi Acil durum ekranını kullanır; adresle erişim sürer). "KVKK talebi" menü adı, yönetimin "KVKK talepleri" ekranıyla karışmasın diye "Ziyaretçi KVKK talebi" oldu. Telefonda (640 px altı) **Bugünkü ziyaretler** tablosu kart görünümüne geçer: ziyaretçi adı başlık, şirket, ev sahibi, saat ve durum etiketli satırlar, Giriş/Çıkış düğmesi kartın altında tam genişlikte.

**a) Bugünkü ziyaretler**
- Tablo/kart listesi: ziyaretçi adı, şirket, ev sahibi, planlanan saat, **durum rozeti**, hızlı eylem (**Giriş**, **Çıkış**)
- Üstte arama + durum sekmeleri (Tümü / Bekleyenler / İçeridekiler / Ayrılanlar)
- Satıra tıklayınca **ziyaret detayı:** bilgiler, zaman çizelgesi (davet, giriş, çıkış), tarama kayıtları
- Tablonun üstünde **anlık doluluk kartı** (Hafta 6): içerideki çalışan, içerideki ziyaretçi, toplam, son güncelleme; 30 saniyede bir tazelenir

**b) QR tarama**
- Büyük kamera alanı + **elle QR kodu girme** alanı (kamera çalışmazsa)
- Tür seçici: **Giriş / Çıkış**
- **Sonuç paneli** (ayrı çerçeveler):
  - ✔ Başarılı: ziyaretçi adı, şirket, ev sahibi, “Giriş kaydedildi”
  - ✖ Reddedilen: **süresi doldu / henüz geçerli değil / iptal edilmiş / daha önce kullanıldı / geçersiz QR / geçersiz sıra**, her biri için kısa, anlaşılır mesaj ve “Ne yapmalı?” yönlendirmesi
- Reddedilen sonuçta **Manuel işlem** butonu

**c) Manuel işlem (modal)**
- Ziyaret seçimi, işlem (Giriş/Çıkış), **gerekçe (zorunlu, en az 10 karakter)**, kimlik kontrolü yapıldı onay kutusu, **Kaydet**
- Altta bilgi notu: “Bu işlem denetim kaydına yazılır.”

**d) Davetsiz kayıt** — form: ad soyad, şirket, telefon, ev sahibi (aramalı seçim), amaç; “Doğrudan giriş yap” seçeneği.

**e) Kargo**
- *Bekleyen kargolar* listesi (alıcı, zaman, açıklama, durum) + arama
- *Yeni kargo formu:* alıcı (çalışan seçimi), açıklama, geliş zamanı
- *Teslim modalı:* teslim alan kişi adı, zaman, **Teslim et**; ayrıca iade/iptal eylemi

**f) Acil durum** (Hafta 7, #145) — yöneticinin ekranıyla aynı kişi listesi ve işaret düğmeleri; başlatma, sonlandırma ve geçmiş yok. Olay yoksa "Aktif acil durum yok".

**g) Ziyaretçi KVKK talebi** (Hafta 7, #146) — ziyaretçi arama (ad, e-posta ya da şirket; en az 2 karakter; e-posta maskeli, son ziyaret tarihi); sonuçta **Talep aç** → tür ve açıklama formu; altta "Açtığım ziyaretçi talepleri" (durum, yönetici notu).

**API:** `GET /reception/today`, `POST /reception/scan`, `POST /reception/manual`, `POST /reception/walk-ins`, `POST/GET /parcels`, `POST /parcels/:id/deliver|return|cancel` (Hafta 5), `GET /reports/occupancy`, ziyaret ve kargo raporları (Hafta 6).

---

### 3.4 Ziyaretçi kiosk (issue #15)
**Rol:** ziyaretçi (oturumsuz) · **Çerçeve:** tablet yatay **1024×768**

Büyük yazı, büyük dokunmatik butonlar, **her ekranda tek ana eylem**, **60 saniye hareketsizlikte başa dönme** (geri sayım uyarısı).

| # | Ekran | İçerik |
|---|---|---|
| 1 | Karşılama | Logo, “Hoş geldiniz”, iki büyük buton: **Davetim var** / **Davetim yok**, dil seçici |
| 2 | Davet sorgulama | Kamera alanı (QR göster), geri butonu |
| 3 | Davet sonucu | “Merhaba Mehmet K.”, ev sahibi (Ayşe D.), saat; “Lütfen **resepsiyona** ilerleyin.” (kiosk giriş yapmaz) |
| 4 | Kayıt – bilgiler | Ad soyad, şirket, telefon, amaç (adım göstergesi 1/4) |
| 5 | Kayıt – ev sahibi | Arama kutusu, sonuç listesi (**yalnızca ad ve departman**) (2/4) |
| 6 | Kayıt – bilgilendirme | **KVKK aydınlatma metni** ve **İSG bilgilendirmesi** (kaydırılabilir), onay kutuları (ayrı ayrı), sürüm bilgisi (3/4) |
| 7 | Kayıt – özet | Girilen bilgiler, **Kaydı tamamla** (4/4) |
| 8 | Tamamlandı | “Kaydınız alındı, lütfen resepsiyona başvurun.”, otomatik başa dönüş geri sayımı |
| 9 | Hata/uyarılar | QR bulunamadı, ağ hatası, çok fazla deneme (hız sınırı), zorunlu onay eksik |

**API:** `GET /kiosk/notices`, `GET /kiosk/hosts`, `POST /kiosk/walk-ins`, `POST /kiosk/invitations/lookup`

---

### 3.5 Çalışan portalı (issue #15)
**Rol:** EMPLOYEE (ve diğer roller kendi verileri için) · **Çerçeve:** **telefon öncelikli**, masaüstü uyumlu

**Menü / alt sekmeler:** Ana sayfa · Davetlerim · Devamım · Rezervasyon · Diğer (İzin, Kargolarım, Bildirimler, KVKK taleplerim, Profil)

**a) Ana sayfa** — bugünün özeti: devam durumu (içeride/dışarıda) + **Giriş/Çıkış QR tara** butonu; yaklaşan ziyaretçilerim; kargolarım (bekleyen sayı); bugünkü rezervasyonlarım; son bildirimler.

**b) Davet oluştur (form)** — ziyaretçi adı, e-posta, telefon, şirket, amaç, başlangıç ve bitiş zamanı, **Davet gönder**. Hata durumları: geçmiş tarih, bitiş başlangıçtan önce, e-posta biçimi.

**c) Davetlerim** — liste (ziyaretçi, zaman, durum rozeti) + filtre; detayda **İptal et** (onay + isteğe bağlı gerekçe) ve **Yeniden gönder** (yalnızca `PLANNED`); geçmiş ziyaretler sekmesi.

**d) Devamım** — **QR tara** butonu (kamera), konum izni uyarısı ve konum alınamadığında **alternatif yönlendirme** (“Resepsiyona başvurun”), kayıt tablosu (tarih, giriş, çıkış, çalışma süresi), satırdan **Düzeltme talebi** (eski/yeni değer, gerekçe), talep durumu.

**e) İzin talepleri** — **Yeni talep** (başlangıç, bitiş, açıklama), talep geçmişi (durum rozeti, yönetici notu).

**f) Rezervasyon** — oda/masa seçimi sekmesi, **takvim görünümü** (gün/hafta, dolu saatler kapalı), filtre (kapasite, ekipman), rezervasyon formu (oda, tarih, başlangıç-bitiş, konu), **çakışma hata durumu**, “Rezervasyonlarım” listesi, **İptal** ve **`.ics` indir**.

**g) Kargolarım** — liste (gönderen/açıklama, geliş zamanı, durum).

**h) Bildirimler** — liste (okundu/okunmadı), **tümünü okundu işaretle**, tercih bağlantısı (P2).

**h2) KVKK taleplerim** (Hafta 7, #146) — talep listesi (tür, açıklama, durum rozeti, yönetici notu, son karar tarihi); **Yeni talep** (tür: erişim / düzeltme / silme ve her birinin kısa açıklaması, açıklama 10–1000 karakter); onaylı erişim talebinde **Verilerimi indir** (JSON).

**i) Profil ve oturumlar** — ad/telefon düzenleme, parola değiştirme (P1), **açık oturumlar** listesi (cihaz, IP, zaman) + **Sonlandır**.

**API:** `POST/GET /visits`, `POST /visits/:id/cancel|resend`, devam, izin, rezervasyon, kargo, bildirim uç noktaları (Hafta 4-5), `GET /auth/sessions`.

---

### 3.6 Departman yöneticisi (ek ekranlar, düşük öncelik)
**Rol:** DEPT_MANAGER · Çalışan portalına ek olarak üç sekme:

- **Ekibim:** departman üyeleri tablosu (ad, durum); ziyaretçi bilgisinde yalnızca ad/şirket
- **Onay bekleyenler:** izin ve düzeltme talepleri listesi, her satırda **Onayla / Reddet** (red için gerekçe alanı); kendi talebinde onay butonu **yok**
- **Departman raporları:** devam ve ziyaretçi özeti, tarih aralığı, Excel/PDF (Hafta 6: Raporlar ekranı, yalnızca yönettiği departman, departman seçimi yok)

## 4. Çizim sırası ve süre

| Sıra | İş | Süre |
|---|---|---|
| 1 | Ortak bileşenler (Bölüm 2) | ~1 saat |
| 2 | Giriş (+ hata durumları) | ~20 dk |
| 3 | Çalışan portalı, telefon: ana sayfa, davet, devam | ~1 saat |
| 4 | Resepsiyon: ziyaretler, QR tarama + sonuçlar, manuel işlem | ~1 saat |
| 5 | Kiosk: 9 ekran | ~45 dk |
| 6 | Admin: genel bakış, kullanıcılar (diğerleri aynı tablo kalıbı) | ~45 dk |
| 7 | Yönetici ekranları ve kalanlar | gerektiğinde |

**Tamamlanma ölçütü (issue #14 ve #15):** Beş temel ekran için kutu seviyesinde çizim, durum varyantlarıyla birlikte; Stitch proje bağlantıları README'de.

## 5. Tasarım düzeni (Google Stitch)

Figma aktarımı teknik hata nedeniyle yapılamadığı için tasarımlar Google Stitch üzerinden paylaşılır.

- **Mobil (Çalışan Portalı):** https://stitch.withgoogle.com/projects/16392963363715010478
- **Web (Resepsiyon, Kiosk, Admin):** https://stitch.withgoogle.com/projects/5439068229676821256
- Ekran adları `Giriş / Hata – Kilit`, `Resepsiyon / QR – Başarılı`, `Kiosk / 6 Bilgilendirme` biçiminde verilir
- Paylaşım: bağlantılar `README.md` ve ilgili issue'lara eklenir; ekip üyelerinin projeye erişebildiği kontrol edilir (veriler sentetik de olsa)
- Figma'ya aktarım ileride yapılırsa sayfa düzeni: `00 Bileşenler`, `01 Giriş`, `02 Admin`, `03 Resepsiyon`, `04 Kiosk`, `05 Çalışan`, `06 Yönetici`
