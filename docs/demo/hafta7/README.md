# Hafta 7 uçtan uca demo ve kabul (#148)

**Tarih:** 12 Aralık 2026, 01:33–01:42 (İstanbul)  
**Ortam:** Yerel geliştirme (`docs/kurulum.md`): PostgreSQL 16, `NODE_ENV=development node src/index.js` ile API (SMTP ayarsız), `npm run dev` ile arayüz. Tarayıcı 1280×860; 2. adımın bir görüntüsü iPhone 13 görünümünde.  
**Kod:** `claude/relaxed-mayer-nvlott` dalı (#139–#147)  
**Veri:** Sentetik. Hafta 6 demosunun verisine ek olarak bugün için uydurma devam kayıtları, üç uydurma ziyaretçi (`*@ornek.test`) ve son ziyareti 400 gün önce olan bir ziyaretçi. Yeni hesap `demo-defne@smartoffice.test` da uydurmadır.

## Sonuç

Kabul adımlarının hepsi tarayıcıda çalıştı. Acil durum listesi aynı anda çalıştırılan SQL sorgusuyla karşılaştırıldı ve kişi kişi tuttu. Demo sırasında beş sorun bulundu ve bu dalda düzeltildi (aşağıda). Açık hata kalmadı. K20–K24 kararları hâlâ ekip onayı bekliyor.

| # | Adım | Sonuç |
|---|---|---|
| 1 | Admin acil durumu başlatır; o anda içeride görünen çalışan ve ziyaretçiler listelenir | ✅ |
| 2 | Resepsiyon başka ekrandayken kırmızı uyarı şeridini görür, kişileri işaretler; ekran telefonda kullanılabilir | ✅ |
| 3 | Admin olayı sonlandırır ve olay raporunu PDF olarak indirir | ✅ |
| 4 | Çalışan "Parolamı unuttum" ile parolasını sıfırlar; eski parola ve aynı bağlantı bir daha çalışmaz | ✅ |
| 5 | Admin yeni hesap açar; kişi e-postasını doğrulamadan giriş yapamaz, doğruladıktan sonra yapar | ✅ |
| 6 | Çalışan erişim talebi, resepsiyon ziyaretçi adına silme talebi açar; admin onaylar; çalışan verilerini indirir, ziyaretçi anonimleşir | ✅ |
| 7 | Saklama görevi elle çalıştırılır; süresi dolmuş ziyaretçi anonimleşir; her adım audit log'a düşer | ✅ |

## Hazırlık

- `smart_office` veritabanına Hafta 7 migration'ı uygulanmıştı (`npx prisma migrate deploy`).
- Demo gece yarısından sonra yapıldı. "Bugün" 12 Aralık olduğu için sentetik veri bir betikle doğrudan veritabanına yazıldı:
  - 12 Aralık için 5 devam kaydı. 4'ü açık; resepsiyon görevlisininki 00:40'ta kapanmış.
  - 3 davetsiz ziyaret. 2'si içeride; Ceren Uydurmaca 00:45'te çıkmış.
  - Son ziyareti 7 Kasım 2025'te olan "Eski Ziyaretçi Örnek".
  - 11 Aralık'tan açık kalmış 4 sentetik devam kaydı 18:05'te kapatıldı. Çalışan başına tek açık kayıt kuralı yüzünden gerekiyordu.
- SMTP ayarlı olmadığı için parola sıfırlama ve doğrulama bağlantıları backend konsoluna yazıldı (`docs/kurulum.md` §2.9). Demo betiği bağlantıyı oradan aldı.
- Ekran görüntüleri Playwright ile alındı. Görüntüler düzeltmelerden sonra yeniden çekildi. Bu yüzden audit log'da parola sıfırlama ve KVKK kayıtları iki kez görünüyor. Önceki deneme olayları silindiği için geçmişte tek olay var.

## Acil durum listesinin veritabanıyla karşılaştırılması (EMG-02, K18)

Sorgu, olay başlangıcında (01:40:59) içeride olanları arar:
- İstanbul gününün başından sonra açılmış, o ana kadar kapanmamış, reddedilmemiş devam kaydı.
- Aynı aralıkta giriş yapmış, o anda çıkmamış ziyaret.

| Tür | Ekrandaki liste | SQL |
|---|---|---|
| Çalışan | Can Arslan, Elif Kaya, Selin Yıldız, Test Calisan (4) | Can Arslan, Elif Kaya, Selin Yıldız, Test Calisan (4) |
| Ziyaretçi | Arda Denemeci, Deniz Örnekoğlu (2) | Arda Denemeci, Deniz Örnekoğlu (2) |
| Listeye girmemesi gerekenler | Test Resepsiyon (çıkış yapmış), Ceren Uydurmaca (ayrılmış) | Sonuçta yok |

Resepsiyonun **Bugünkü ziyaretler** ekranındaki doluluk kartı da aynı anda "4 çalışan, 2 ziyaretçi içeride" gösterdi (2a).

## Adımlar

### 1. Acil durumu başlatma
`admin` → **Acil durum** → **Acil durum başlat**. Onay penceresine isteğe bağlı not yazılıyor.

![Başlatma onayı](1a-acil-durum-baslatma-onayi.jpg)

Liste olay başladığı anın görüntüsü. Sorumluluk reddi her zaman görünüyor. Kişiler önce doğrulanmayanlar olacak şekilde sıralı; sayaç kartları aynı zamanda filtre.

![Acil durum listesi](1b-acil-durum-listesi.jpg)

### 2. Resepsiyon: uyarı şeridi ve işaretleme
`resepsiyon` → **Bugünkü ziyaretler**: üstte kırmızı şerit ve **Kişi listesini aç** düğmesi. Şerit 15 saniyede bir yenileniyor.

![Uyarı şeridi](2a-resepsiyon-banner.jpg)

Resepsiyon iki ziyaretçiyi ve iki çalışanı işaretledi. Her satırda kimin hangi saatte işaretlediği görünüyor. Resepsiyon olayı sonlandıramıyor ve geçmişi görmüyor.

![İşaretleme](2b-resepsiyon-isaretleme.jpg)

Telefonda üç durum düğmesi yan yana sığıyor ve dokunma hedefleri 48 px.

![Telefonda acil durum](2c-telefonda-acil-durum.jpg)

### 3. Sonlandırma ve olay raporu
`admin` → **Olayı sonlandır**, kapanış notuyla. Olay geçmişe düşüyor; doğrulanmayan kişi sayısı rozetle görünüyor.

![Olay geçmişi](3a-olay-gecmisi.jpg)

**PDF** düğmesi `acil-durum-2026-12-12.pdf` dosyasını indirdi. Dosyada 6 kişi, son durumları, işaretleyen ve değişiklik sayısı var; sayılar ekranla aynı (3 tahliye, 1 kontrol, 2 doğrulanmadı).

### 4. Parola sıfırlama
Giriş ekranı → **Parolamı unuttum** → `demo-elif@smartoffice.test`. Yanıt, adres kayıtlı olsa da olmasa da aynı.

![Parolamı unuttum](4a-parolami-unuttum.jpg)

Konsoldaki bağlantı açıldı. Sayfa token'ı okuduktan sonra adres satırından siliyor (`/reset-password`).

![Yeni parola](4b-yeni-parola.jpg)

![Parola değişti](4c-parola-degisti.jpg)

Ardından:
- Eski parola "E-posta veya şifre hatalı." yanıtını aldı.
- Yeni parolayla giriş yapıldı.
- Aynı bağlantı ikinci kez `400 TOKEN_INVALID` döndü.

### 5. Yeni hesap ve e-posta doğrulama
`admin` → **Kullanıcılar** → **Yeni kullanıcı** (Defne Örnekçi, Muhasebe). Listede "E-posta doğrulanmadı" rozeti ve **Doğrulama gönder** işlemi var.

![Yeni kullanıcı](5a-yeni-kullanici-dogrulanmadi.jpg)

Doğrulamadan giriş denemesi `403 EMAIL_NOT_VERIFIED` ile açıklayıcı mesaj aldı.

![Doğrulanmamış giriş](5b-dogrulanmamis-giris.jpg)

Konsoldaki doğrulama bağlantısı açıldı. Ardından aynı parolayla giriş yapıldı ve `/portal` açıldı.

![E-posta doğrulandı](5c-e-posta-dogrulandi.jpg)

### 6. KVKK talepleri
`calisan` → **KVKK taleplerim** → **Yeni talep**, tür **Erişim**.

![Çalışan erişim talebi](6a-calisan-erisim-talebi.jpg)

`resepsiyon` → **Ziyaretçi KVKK talebi** (Hafta 8'de "KVKK talebi" adından değişti). Ziyaretçi aranıyor; e-posta maskeli. **Talep aç** → **Silme**.

![Ziyaretçi arama](6b-resepsiyon-ziyaretci-arama.jpg)

`admin` → **KVKK talepleri**: bekleyenler son karar tarihine göre sıralı.

![Bekleyen talepler](6c-admin-bekleyen-talepler.jpg)

Silme kararında geri alınamayacağı kırmızıyla yazıyor. Erişim ve silme talepleri onaylandı.

![Silme kararı](6d-silme-karari.jpg)

![Karara bağlanan talepler](6e-karara-baglanan-talepler.jpg)

Sonuçlar:
- Ziyaretçinin adı "Anonim ziyaretçi" oldu; e-postası ve telefonu boşaldı. Şirket adı ve ziyaret kaydı kaldı (K23).
- Çalışan **Verilerimi indir** ile `kvkk-veri-dokumu-….json` dosyasını aldı. Dosyada profil, devam, rezervasyon, kargo, ev sahibi olduğu ziyaretler, bildirimler, giriş denemeleri, oturumlar ve KVKK talepleri var. Parola özeti ve token yok.

![Verilerimi indir](6f-calisan-verilerimi-indir.jpg)

### 7. Saklama görevi ve audit log
Görev sunucu açılınca ve günde bir kez kendiliğinden çalışıyor. Demoda elle çağrıldı:

```bash
cd backend
node -e "require('./src/services/retentionService').applyRetention().then(r => { console.log(r); process.exit(0) })"
```

Sonuç `{ visitors: 1, loginAttempts: 0, notifications: 0, sessions: 0, accountTokens: 0, changed: true }` oldu. "Eski Ziyaretçi Örnek" anonimleşti. İkinci çalıştırma hiçbir şey değiştirmedi ve denetime yeni satır yazmadı.

`admin` → **Audit log**: Hafta 7'nin bütün eylemleri Türkçe adlarıyla ve özetiyle listeleniyor. Örnekler: "Tahliye durumu işaretlendi · Doğrulanmadı → Tahliye edildi", "KVKK talebi karara bağlandı · Silme · Ziyaretçi · Onaylandı", "Saklama süresi uygulandı · 1 ziyaretçi anonimleşti".

![Audit log](7-audit-log.jpg)

## Demoda bulunan ve düzeltilen sorunlar

| # | Sorun | Düzeltme |
|---|---|---|
| 1 | Resepsiyon ya da admin bir kişiyi işaretleyince ekran "Aktif acil durum yok"a dönüyordu. `PATCH /emergencies/:id/people/:personId` belgedeki gibi güncel olayı değil, yalnızca kişiyi döndürüyordu. | Backend güncel olayı döndürüyor (API §17). Entegrasyon testi yanıtın olay olduğunu ve sayaçları kontrol ediyor. |
| 2 | Olay raporunun dosya adı UTC gününü kullanıyordu: 12 Aralık 01:35'teki olay `acil-durum-2026-12-11.pdf` olarak iniyordu. | Arayüz İstanbul gününü kullanıyor (`istanbulDateKey`, birim testli). |
| 3 | Audit log'da Hafta 7 eylemleri ve kaynakları ham kodla görünüyordu (`EMERGENCY_ENDED`, `DATA_REQUEST`). | Türkçe etiketler ve tablo özetleri eklendi (`utils/auditActions.js`, birim testli). |
| 4 | Telefonda "Doğrulanmadı" düğmesinin yazısı kutudan taşıyordu. "Giriş yap" ve "Giriş sayfasına git" bağlantıları düğme gibi görünmüyordu. | Dar ekran kuralı eklendi; 320 px'te de taşma yok. Bağlantılara `btn-link` eklendi. |
| 5 | Erişim onayında döküm karar yanıtıyla admin'e de iniyor, ama denetimde bunun izi yoktu. KVKK karar penceresinde "retde" yazım hatası vardı. | `DATA_REQUEST_DECIDED` kaydına `exported` alanı eklendi. Metin "reddederken" olarak düzeltildi. |

## Bu demoda kontrol edilmeyenler

- Gerçek SMTP ile e-posta gönderimi denenmedi; e-posta içeriği `tests/mailService.test.js`'te, gönderim ve yeniden deneme birim testlerinde var.
- Hız sınırları (`429 RATE_LIMITED`), süresi dolmuş bağlantı ve eşzamanlı iki işaretleme tarayıcıda denenmedi; entegrasyon testlerinde var.
- Çalışan silme talebi (hesap önce pasife alınmalı) ve düzeltme talebi tarayıcıda denenmedi; entegrasyon testlerinde var.
- 15 saniyelik şerit yenilemesi beklenmedi; şerit olay başladıktan sonra açılan sayfada görüldü.

Görsel notlar:
- **Kullanıcılar** tablosunda 1280 px'te işlem sütunu sağa taşıyor ve "Doğrulama gönder" kesik görünüyordu (5a). H7-11'de (#149) işlem düğmeleri alt satıra geçebilir hâle getirildi; H7-12 kontrolünde (#150) tablo 1280 px'te kaymadan sığıyor.
- ADMIN'in menüsünde resepsiyon bölümünden gelen ikinci "Acil durum" ve "KVKK talebi" bağlantıları var. Bunun nedeni Hafta 2'den beri resepsiyon bölümünün ADMIN'e de açık olması.
- Tarih-saat alanları headless Chromium'da ABD biçiminde görünüyor; bu, tarayıcının yerel ayarından geliyor.
