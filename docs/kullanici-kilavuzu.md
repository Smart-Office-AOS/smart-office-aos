# Kullanıcı kılavuzu

Bu kılavuz Smart Office (AOS) uygulamasını kullanan kişiler içindir: çalışan, departman yöneticisi, resepsiyon görevlisi, sistem yöneticisi (admin) ve kiosku kullanan ziyaretçi. Kurulum için [Kurulum rehberi](kurulum.md), teknik ayrıntılar için [API sözleşmesi](api/api-sozlesmesi.md) kullanılır.

Kılavuz H9-6 ([#170](https://github.com/Smart-Office-AOS/smart-office-aos/issues/170)) kapsamında yazıldı. Düğme ve ekran adları uygulamadaki adlarla aynıdır; uçtan uca testlerden ve Hafta 3–7 demolarından doğrulanmıştır. Ekran görüntüleri 13 Aralık 2026'da yerel kurulumda, boş bir veritabanında ve yalnızca sentetik veriyle alındı (masaüstü 1280×860, telefon iPhone 13 görünümü). Kişi adları, şirketler ve e-posta adresleri uydurmadır. Görüntüler `e2e/kilavuz/goruntuler.spec.js` betiğiyle yeniden üretilebilir; çalıştırma adımları betiğin başındadır.

## İçindekiler

1. [Başlarken](#1-başlarken)
2. [Herkes: Kişisel menü](#2-herkes-kişisel-menü)
3. [Departman yöneticisi](#3-departman-yöneticisi)
4. [Resepsiyon](#4-resepsiyon)
5. [Sistem yöneticisi (admin)](#5-sistem-yöneticisi-admin)
6. [Ziyaretçi: kiosk](#6-ziyaretçi-kiosk)
7. [Sık karşılaşılan mesajlar](#7-sık-karşılaşılan-mesajlar)
8. [Sınırlar](#8-sınırlar)
9. [Menü ve kılavuz eşleşmesi](#9-menü-ve-kılavuz-eşleşmesi)

## 1. Başlarken

### 1.1 Giriş

1. Tarayıcıda kurumunuzun Smart Office adresini açın.
2. **E-posta** ve parolanızı yazıp **Giriş yap** düğmesine basın.
3. Girişten sonra açılan ilk ekran rolünüze göre değişir: çalışan ve departman yöneticisinde **Davetlerim**, resepsiyonda **Bugünkü ziyaretler**, adminde **Genel bakış**.

![Giriş ekranı](kilavuz/01-giris.jpg)

Hesabınız yeni açıldıysa önce e-posta adresinizi doğrulamanız gerekir: size gelen doğrulama bağlantısını açın. Bağlantı 24 saat geçerlidir; süresi geçtiyse yöneticinizden yeni bağlantı isteyin.

Menü sol taraftadır. Telefonda ekranın altında, ana bölümünüzün ilk dört ekranını gösteren bir sekme çubuğu vardır; menünün tamamı en sağdaki **Menü** sekmesiyle açılır. Uzun adlar sekmede kısaltılır: **Oda/masa** (Oda ve masalar), **Ziyaretler** (Bugünkü ziyaretler), **İnceleme** (Devam incelemesi). Birden fazla rolünüz varsa her rolün bölümü menüde ayrı başlık altında görünür (ör. **Yönetim**, **Kişisel**).

### 1.2 Parolamı unuttum

1. Giriş ekranında **Parolamı unuttum** bağlantısına basın.
2. E-posta adresinizi yazıp gönderin. Ekranda "Bu e-posta adresi kayıtlıysa parola sıfırlama bağlantısı gönderildi." mesajı görünür. Mesaj, adres kayıtlı olsa da olmasa da aynıdır.
3. E-postadaki bağlantıyı açın ve yeni parolanızı iki kez yazıp **Parolayı değiştir** düğmesine basın. Bağlantı 30 dakika geçerlidir ve bir kez kullanılır.
4. "Parolanız değiştirildi" ekranından giriş sayfasına dönün. Parola değişince açık olan bütün oturumlarınız kapanır.

### 1.3 Çıkış

Sağ üstteki kullanıcı menüsünden çıkış yapın. Ortak kullanılan bir bilgisayarda işiniz bitince mutlaka çıkış yapın.

## 2. Herkes: Kişisel menü

**Kişisel** bölümü her rolde vardır ve yalnızca sizin kayıtlarınızı gösterir.

### 2.1 Davetlerim: ziyaretçi davet etme

1. **Davetlerim** → **Yeni davet**.
2. **Ziyaretçi adı**, **E-posta** ve **Ziyaret amacı** zorunludur; telefon ve şirket isteğe bağlıdır. **Başlangıç** İstanbul saatiyle yazılır; **Bitiş** boş bırakılırsa bir saat sonrası olur. Ziyaret en fazla 30 gün sonrası için planlanabilir ve en fazla 24 saat sürebilir.
3. **Davet gönder** ile kaydedin. Davet listede **Planlandı** olarak görünür. Ziyaretçiye giriş ve çıkış QR kodlarını içeren bir e-posta gider.
4. Gerekirse listedeki daveti **Yeniden gönder** ile tekrar gönderin (bir davet en fazla 5 kez) ya da **İptal et** ile iptal edin. İptal edilen davetin QR kodları geçersiz olur.

![Davetlerim](kilavuz/03-davetlerim.jpg)

Liste **Yaklaşan** ve **Geçmiş** sekmelerine ayrılır; filtrelerle aranabilir. Ziyaretçiniz resepsiyondan geçince size "Ziyaretçiniz geldi" bildirimi gelir.

**QR kodlarının geçerlilik süresi:** giriş QR'ı başlangıçtan 30 dakika önce açılır; çıkış QR'ı başlangıç saatinde açılır. Her kod bir kez kullanılır.

### 2.2 Devamım: işe giriş ve çıkış

1. Ofise geldiğinizde **Devamım** → **Giriş için QR tara**.
2. Tarayıcı kamera ve konum izni isterse izin verin.
3. Girişteki ekranda gösterilen devam QR kodunu okutun. "Giriş kaydedildi" mesajı görünür.
4. Çıkarken **Çıkış için QR tara** ile aynı adımları izleyin.

![Devamım: giriş kaydedildi](kilavuz/02-devamim.jpg)

Konumunuz alınamazsa, yeterince kesin değilse ya da ofis çevresinde görünmüyorsa kayıt yine alınır ama **resepsiyon incelemesine** gönderilir. Ekranda nedeni yazar (bkz. §7).

**Düzeltme talebi:** bir kayıt yanlışsa (ör. çıkışı okutmayı unuttunuz) **Son 30 gün** tablosundaki kaydın yanında **Düzeltme talebi** düğmesine basın. Doğru saatleri ve gerekçeyi yazıp gönderin; talep yöneticinize gider. Talebin durumu **Düzeltme taleplerim** bölümünde görünür. Bir kayıt için bekleyen talep varken ikincisi açılamaz.

### 2.3 Rezervasyon: oda ve masa

1. **Rezervasyon** → takvim görünümünde tarihi ve kaynak türünü (oda ya da masa) seçin.
2. Uygun kaynakta **Rezerve et** düğmesine basın; **Yeni rezervasyon** penceresinde başlangıç, bitiş ve konuyu yazın.
3. Kaydettiğinizde "… için rezervasyonunuz alındı." mesajı görünür. Seçtiğiniz saatte kaynak doluysa rezervasyon alınmaz (bkz. §7). Aynı anda en fazla 10 etkin rezervasyonunuz olabilir; yenisi için kullanmayacağınız birini iptal edin.
4. **Rezervasyonlarım** sekmesinde yaklaşan ve geçmiş rezervasyonlarınızı görürsünüz. Buradan takviminize eklemek için **.ics** dosyasını indirebilir ya da **İptal et** ile iptal edebilirsiniz.
5. **Kullanım onayı:** toplantıya geldiğinizde **Kullanım onayı** düğmesine basın. Düğme başlangıçtan 15 dakika önce açılır. Başlangıçtan 15 dakika sonra onay verilmemişse rezervasyon otomatik iptal edilir ve size bildirim gelir.

![Rezervasyonlarım](kilavuz/04-rezervasyon.jpg)

En kısa rezervasyon 15 dakikadır.

### 2.4 İzin taleplerim

1. **İzin taleplerim** → yeni talep düğmesi → **Yeni izin talebi** penceresi.
2. İzin türünü (yıllık, hastalık, mazeret), başlangıç ve bitiş tarihini ve isteğe bağlı açıklamayı yazın.
3. **Talebi gönder**. Talep **Bekliyor** durumunda listeye eklenir ve yöneticinize gider.
4. Karar verilince "İzin talebiniz onaylandı" ya da "İzin talebiniz reddedildi" bildirimi gelir; yöneticinin notu talepte görünür.
5. Bekleyen bir talebi **İptal et** ile geri çekebilirsiniz.

![İzin taleplerim](kilavuz/05-izin-taleplerim.jpg)

Aynı tarihlerle çakışan bekleyen ya da onaylı bir izniniz varsa yeni talep alınmaz.

### 2.5 Kargolarım

Adınıza kargo geldiğinde resepsiyon kaydeder ve size "Resepsiyonda sizi bekleyen 1 kargo var." gibi bir bildirim gelir. **Kargolarım** ekranı bekleyen kargoları üstte gösterir. Kargonuzu resepsiyondan teslim aldığınızda durum **Teslim edildi** olur.

![Kargolarım](kilavuz/06-kargolarim.jpg)

### 2.6 Bildirimler

Sağ üstteki zil simgesi okunmamış bildirim sayısını gösterir. **Bildirimler** ekranında bir bildirime basınca ilgili ekran açılır ve bildirim okundu sayılır. **Tümünü okundu işaretle** hepsini birden okundu yapar. Okunmuş bildirimler 180 gün sonra silinir.

### 2.7 KVKK taleplerim

Kişisel verileriniz için talep açabilirsiniz:

![KVKK taleplerim](kilavuz/07-kvkk-taleplerim.jpg)

1. **KVKK taleplerim** → **Yeni talep**.
2. Talep türünü seçin: **Erişim** (verilerimin dökümü), **Düzeltme** ya da **Silme**. Açıklama yazıp gönderin.
3. Talep yöneticiye (admin) gider; son karar tarihi talepten 30 gün sonradır.
4. Erişim talebiniz onaylanınca **Verilerimi indir** düğmesiyle JSON biçimindeki dökümü indirebilirsiniz.

Aynı türde bekleyen bir talebiniz varsa yenisi açılamaz. Silme talebi onaylanırsa hesabınız anonimleştirilir; bunun için hesabın önce pasife alınmış olması gerekir.

## 3. Departman yöneticisi

Yönetici, **Kişisel** menüye ek olarak şu ekranları görür.

### 3.1 Onay bekleyenler

1. **Onay bekleyenler** ekranında iki sekme vardır: izin talepleri ve **Devam düzeltmesi**.
2. Durum filtresinden **Bekleyenler**, **Onaylananlar**, **Reddedilenler** ya da **Tümü**'nü seçin.
3. Bir talepte **Onayla** ya da **Reddet** düğmesine basın. Reddederken kısa bir not yazmak zorunludur.
4. Karar talep sahibine bildirim olarak gider.

![Departman yöneticisi: onay bekleyenler](kilavuz/08-onay-bekleyenler.jpg)

Yalnızca kendi departmanınızdaki çalışanların taleplerini görürsünüz. Kendi talebinize ve başka bir yöneticinin talebine karar veremezsiniz; bunlar admine gider.

### 3.2 Departman raporları

**Departman raporları** ekranı yalnızca departmanınızın **Ziyaret** ve **Devam** raporlarını gösterir. Kullanım §5.4'teki raporlarla aynıdır.

## 4. Resepsiyon

### 4.1 Bugünkü ziyaretler

Günün ziyaretleri ve tablonun üstünde binadaki anlık doluluk (içerideki çalışan ve ziyaretçi sayısı) görünür. Ziyaretçi adıyla arama yapılabilir.

![Resepsiyon: bugünkü ziyaretler](kilavuz/09-bugunku-ziyaretler.jpg)

Telefonda liste kart görünümündedir; alttaki sekmelerle ekranlar arasında geçilir:

<img src="kilavuz/17-telefon-resepsiyon.jpg" alt="Telefonda bugünkü ziyaretler" width="320">

**QR'sız giriş ya da çıkış (manuel işlem):** ziyaretçinin QR kodu yoksa satırdaki **Manuel işlem** düğmesine basın, işlem türünü seçin, gerekçe yazın ve kimlik kontrolünü işaretleyin. Gerekçe denetim kaydına yazılır.

Acil durum açıldığında resepsiyon ve admin ekranlarının üstünde kırmızı şerit ve **Kişi listesini aç** bağlantısı görünür (bkz. §4.6).

### 4.2 QR tarama

1. **QR tarama** → ekrandaki seçiciden giriş ya da çıkışı seçin.
2. Ziyaretçinin QR kodunu kamerayla okutun ya da kod okuyucuyla **QR kodu** alanına yazın.
3. Sonuç ekranda görünür: girişte "Giriş kaydedildi" ve ziyaret **İçeride**; çıkışta "Çıkış kaydedildi" ve ziyaret **Ayrıldı**. Ev sahibine bildirim gider.

Kod reddedilirse nedeni yazar (kullanılmış, iptal edilmiş, henüz geçerli değil, süresi dolmuş; bkz. §7).

### 4.3 Davetsiz kayıt

Randevusuz gelen ziyaretçi için:

![Davetsiz kayıt formu](kilavuz/10-davetsiz-kayit.jpg)

1. **Davetsiz kayıt** → **Ad soyad** ve **Ziyaret amacı** zorunludur; şirket, telefon ve e-posta isteğe bağlıdır.
2. Ev sahibini adıyla arayıp seçin.
3. Ziyaretçi hemen içeri girecekse ilgili kutuyu işaretleyip **Kaydet ve giriş yap**; yalnızca kayıt için **Kaydet**.
4. Ev sahibine "Davetsiz ziyaretçiniz var" bildirimi gider.

### 4.4 Devam incelemesi

Konumu doğrulanamayan devam kayıtları burada listelenir; en eski kayıt önce gelir. Kayıtta **Onayla** ya da **Reddet** düğmesine basın; açılan pencerede not yazılabilir. Karar çalışanın kaydında görünür. Kendi kaydınıza karar veremezsiniz.

### 4.5 Kargo

1. **Kargo** → **Yeni kargo**.
2. Alıcıyı adıyla arayın (yalnızca ad ve departman görünür), kargo firmasını, takip numarasını ve açıklamayı yazın, kaydedin. Alıcıya bildirim gider.
3. Çalışan kargosunu almaya geldiğinde satırdaki **Teslim et** düğmesine basın.
4. Kargo geri gönderilecekse **İade et**, yanlış kaydedildiyse **İptal** kullanılır; ikisinde de not yazılabilir.

![Resepsiyon: kargo](kilavuz/11-kargo.jpg)

Liste durum filtresi ve aramayla daraltılabilir; varsayılan görünüm bekleyen kargolardır.

### 4.6 Acil durum (resepsiyon)

Acil durumu admin başlatır. Resepsiyon kişi listesini yönetir:

1. Ekranın üstündeki kırmızı şeritte **Kişi listesini aç** bağlantısına basın.
2. Listede o anda binada olan çalışan ve ziyaretçiler vardır. Her kişi için **Tahliye edildi** ya da **Kontrol edildi** işaretleyin; işaretlenmeyenler "Doğrulanmadı" olarak kalır.
3. Liste 10 saniyede bir kendini yeniler; birden fazla görevli aynı anda çalışabilir.

### 4.7 Raporlar ve ziyaretçi KVKK talebi

- **Raporlar:** resepsiyon **Ziyaret** ve **Kargo** raporlarını görür (§5.4).
- **Ziyaretçi KVKK talebi:** ziyaretçi kendi verisi için talepte bulunursa, kimliğini doğruladıktan sonra ziyaretçiyi adıyla arayın (e-posta maskeli görünür) ve **Talep aç** ile türünü seçerek talebi açın. Kimlik doğrulamasının nasıl yapılacağı kurum prosedürüdür. Talebin durumu aynı ekranda izlenir.

## 5. Sistem yöneticisi (admin)

Admin **Yönetim** bölümünü görür. Resepsiyon ekranları da adminin menüsünde yer alır.

### 5.1 Genel bakış

Binada şu an kim olduğu (departman kırılımıyla), bugünün sayıları ve son 7 günün ziyaret grafiği. Ekran 30 saniyede bir kendini yeniler.

![Admin: genel bakış](kilavuz/12-genel-bakis.jpg)

### 5.2 Kullanıcılar ve departmanlar

- **Kullanıcılar** → **Yeni kullanıcı**: ad, soyad, e-posta, departman ve roller. Yeni kullanıcıya e-posta doğrulama bağlantısı gider; listede "E-posta doğrulanmadı" rozeti görünür, gerekirse **Doğrulama gönder** ile yeniden gönderilir.
- Kullanıcı satırından bilgileri düzenleyebilir, rolleri değiştirebilir (**Rolleri düzenle**), hesabı **Pasife al** ya da **Aktifleştir** ile yönetebilirsiniz. Pasife alınan kullanıcının oturumu hemen geçersiz olur; ev sahibi olduğu planlanmış ziyaretler iptal edilir ve QR kodları geçersiz olur. Rol değişikliği bir sonraki istekte etkilidir; kullanıcının menüsü sayfa yenilenince güncellenir.
- **Departmanlar** → **Yeni departman**. Yönetici, departmana üye eklendikten sonra satırdaki **Yönetici ve üyeler** düğmesinden atanır.

### 5.3 Oda ve masalar

**Oda ve masalar** → **Yeni oda / masa**: ad, tür, kapasite, konum ve donanım. Mevcut kaynaklar düzenlenebilir. **Durum** alanından bakıma alınan kaynağa yeni rezervasyon alınmaz; kullanım dışı kaynak da rezerve edilemez.

### 5.4 Raporlar

1. **Raporlar** → dönemi seçin: **Bugün**, **Son 7 gün**, **Son 30 gün**, **Bu ay** ya da **Tarih aralığı** (en çok 92 gün).
2. Sekmeler: **Ziyaret**, **Devam**, **Kargo**, **Rezervasyon**. Her sekmede sayı kartları, grafikler ve sayfalı kayıt tablosu vardır. Admin departmana göre süzebilir.
3. **Excel** ya da **PDF** düğmesiyle tabloyu indirin. Her indirme denetim kaydına yazılır.

![Raporlar](kilavuz/13-raporlar.jpg)

### 5.5 Onay bekleyenler

Departman yöneticisinin ekranıyla aynıdır (§3.1). Admin bütün departmanların taleplerini ve yöneticilerin kendi taleplerini görür.

### 5.6 Audit log

Bütün önemli işlemler (kullanıcı ve rol değişiklikleri, giriş-çıkışlar, manuel işlemler, kararlar, dışa aktarmalar, acil durum, KVKK talepleri) Türkçe adlarıyla listelenir. İşlem, kaynak ve tarihe göre süzülebilir; filtre adres çubuğuna yazıldığı için bağlantı paylaşılabilir. Denetim kaydı silinmez.

### 5.7 Acil durum

1. **Acil durum** → **Acil durum başlat**. İsteğe bağlı bir not yazıp onaylayın. "Acil durum başlatıldı; listede N kişi var." mesajı görünür ve admin ile resepsiyon ekranlarında acil durum şeridi çıkar.
2. Kişi listesi resepsiyondaki gibi işaretlenir (§4.6).
3. Bittiğinde **Olayı sonlandır** düğmesine basıp kapanış notu yazın. Olay **Geçmiş olaylar** listesine düşer.
4. Olay raporu geçmiş listesinden **PDF** olarak indirilir. Raporda kişiler, son durumları, işaretleyen ve değişiklik sayısı vardır.

![Acil durum sürüyor: kişi listesi](kilavuz/15-acil-durum.jpg)

Aynı anda yalnızca bir acil durum açık olabilir.

### 5.8 KVKK talepleri

1. **KVKK talepleri** ekranında bekleyen talepler son karar tarihine göre sıralıdır; geciken talepler işaretlidir.
2. Bir talepte **Karar ver** → onay ya da ret. Retde not zorunludur; düzeltme talebinde onayda da not yazılır.
3. **Erişim** onayında veri dökümü indirilir ve talep sahibine bildirilir.
4. **Silme** onayı kaydı anonimleştirir: ziyaretçide ad "Anonim ziyaretçi" olur, e-posta ve telefon silinir. Aynı e-postayı ya da telefonu taşıyan öteki ziyaretçi kayıtları da birlikte anonimleşir. Çalışan için hesap önce pasife alınmış olmalıdır; çalışanın kendi kayıtlarındaki açıklama ve not alanları da boşaltılır. Ziyaret, devam ve izin kayıtları kalır, ancak artık kimseyle eşleşmez. Farklı e-posta ve telefonla açılmış kayıtlar eşleşmez; onlar için ayrı silme talebi açın ([Güvenlik ve gizlilik §14](guvenlik-ve-gizlilik.md#14-bilinen-sınırlar)).
5. **Düzeltme** onayından sonra düzeltmeyi ilgili ekrandan (ör. **Kullanıcılar**) elle yapın; uygulama kaydı kendisi değiştirmez.

![Admin: KVKK talepleri](kilavuz/14-kvkk-talepleri.jpg)

## 6. Ziyaretçi: kiosk

Kiosk, giriş holündeki tablette açık duran ekrandır. İlk açılışta cihaz anahtarı ister; bunu admin bir kez girer (bkz. [Kurulum rehberi](kurulum.md)).

![Kiosk karşılama ekranı](kilavuz/16-kiosk.jpg)

**Davetiniz varsa:**

1. **Davetim var** → e-postanızdaki giriş QR kodunu tablete gösterin.
2. Ekranda adınız ve ziyaret saatiniz görünür; resepsiyona yönlendirilirsiniz. Girişinizi resepsiyon yapar.

**Davetiniz yoksa:**

1. **Davetim yok** → **Ad soyad**, firma ve **Ziyaret amacı** alanlarını doldurun.
2. Görüşmek istediğiniz kişiyi adıyla arayıp seçin (yalnızca ad ve departman görünür).
3. **Aydınlatma Metni** ve **İş Sağlığı ve Güvenliği** metinlerini okuyup onaylayın.
4. "Kaydınız alındı" ekranı görünür. Ev sahibinize bildirim gider; resepsiyon girişinizi yapar.

Kiosk bir süre kullanılmazsa açılış ekranına döner.

## 7. Sık karşılaşılan mesajlar

| Mesaj | Nerede | Ne yapılmalı |
|---|---|---|
| E-posta veya şifre hatalı. | Giriş | Bilgileri kontrol edin. Aynı IP adresinden 15 dakikada 5 hatalı denemeden sonra giriş o IP adresi için 15 dakika kilitlenir; başka bir ağdan giriş yapabilirsiniz (ofis ağındaki cihazlar genellikle aynı IP'yi paylaşır). Parolanızı sıfırlarsanız kilit hemen kalkar. |
| Çok fazla giriş denemesi yaptınız. 15 dakika sonra tekrar deneyin. | Giriş | 15 dakika bekleyin ya da **Parolamı unuttum** ile parolanızı sıfırlayın. |
| E-posta adresiniz doğrulanmamış. … | Giriş | Doğrulama e-postasındaki bağlantıyı açın; süresi geçtiyse yöneticinizden yeni bağlantı isteyin. |
| Bağlantı geçersiz ya da süresi dolmuş. Lütfen yeni bir bağlantı isteyin. | Parola sıfırlama, e-posta doğrulama | Bağlantılar bir kez kullanılır; parola bağlantısı 30 dakika, doğrulama bağlantısı 24 saat geçerlidir. **Yeni bağlantı iste** ile yenisini alın. |
| QR kodu daha önce kullanılmış. | QR tarama | Her kod bir kez kullanılır. Ziyaretçinin durumu zaten değişmiştir; listeden kontrol edin. |
| QR kodu iptal edilmiş. | QR tarama | Davet iptal edilmiştir. Ev sahibiyle görüşün ya da **Davetsiz kayıt** yapın. |
| QR kodu henüz geçerli değil. | QR tarama | Giriş kodu başlangıçtan 30 dakika önce, çıkış kodu başlangıç saatinde açılır. Erken ayrılan ziyaretçi için **Manuel işlem** kullanın. |
| QR kodunun süresi dolmuş. | QR tarama | Ziyaret penceresi geçmiştir. Gerekirse **Manuel işlem** ile gerekçeli işlem yapın. |
| Kodun süresi doldu. Ekrandaki yeni kodu okutun. | Devamım | Devam kodu kısa aralıklarla yenilenir; ekrandaki güncel kodu okutun. |
| Bu QR devam kodu değil. Giriş ekranındaki kodu okutun. | Devamım | Ziyaretçi QR'ı ya da başka bir kod okutulmuştur. |
| Konumunuz alınamadı / yeterince kesin değil / ofis çevresinde görünmüyor. Kaydınız resepsiyon incelemesine gönderildi. | Devamım | Kaydınız alınmıştır; resepsiyon inceler. Tarayıcının konum iznini açık tutun. |
| Girişiniz az önce kaydedildi. | Devamım | Aynı işlem kısa sürede iki kez yapılmıştır; tekrar gerekmez. |
| Seçtiğiniz saat aralığında bu oda/masa dolu. Başka bir saat ya da kaynak seçin. | Rezervasyon | Takvimden boş bir saat ya da başka kaynak seçin. |
| Bu tarihlerle çakışan bekleyen ya da onaylı bir izniniz var. | İzin | Mevcut talebi iptal edin ya da tarihleri değiştirin. |
| Yalnızca bekleyen talepler iptal edilebilir. | İzin | Karar verilmiş talep iptal edilemez; yöneticinizle görüşün. |
| Aynı türde bekleyen bir talep zaten var. | KVKK | Mevcut talebin sonuçlanmasını bekleyin. |
| Çalışanın hesabı aktif; silme için önce hesabı pasife alın. | KVKK (admin) | **Kullanıcılar** ekranında hesabı **Pasife al**, sonra kararı verin. |
| Ziyaretçinin planlı ya da süren ziyareti var; önce ziyaret kapanmalı. | KVKK (admin) | Ziyaret bitince ya da iptal edilince kararı verin. |
| Zaten açık bir acil durum var. | Acil durum | Açık olayı sonlandırmadan yenisi başlatılamaz. |
| Liste N kayıtla sınırlı; tüm kayıtlar gösterilmiyor. | Uzun listeler | Filtreyi daraltın. Kişisel listelerde en eski kayıtlar gösterilmez. |
| Bu sayfaya erişim yetkiniz yok | Herhangi bir sayfa | Rolünüz bu sayfayı kapsamıyor. Rolünüz yeni değiştiyse sayfayı yenileyin. |

## 8. Sınırlar

- Sistem idari kayıt platformudur; fiziksel güvenlik ekipmanının ya da resmi acil durum sistemlerinin yerine geçmez.
- **Acil durum modülü** yangın alarmına, sensöre ya da turnikeye bağlı değildir. Kişi listesi uygulamadaki giriş kayıtlarından oluşur; gerçek zamanlı fiziksel konum garantisi vermez. QR ile giriş yapmamış biri listede görünmez.
- **Konum tek başına kanıt değildir.** Devam kaydında QR, konum ve gerektiğinde resepsiyon incelemesi birlikte değerlendirilir. Biyometrik veri ve yüz tanıma kullanılmaz; çalışanlar giriş-çıkış dışında izlenmez.
- Sabit sınırlı listeler sınır aşıldığında uyarı gösterir; tüm kayıtlar için raporlar ve filtreler kullanılır.
- KVKK aydınlatma metinleri ve saklama süreleri yetkili bir danışmanca doğrulanmalıdır. Ayrıntılar: [Güvenlik ve gizlilik](guvenlik-ve-gizlilik.md).

## 9. Menü ve kılavuz eşleşmesi

Menüdeki her ekran ([`frontend/src/navigation.js`](../frontend/src/navigation.js)) ve menü dışındaki genel ekranlar:

| Menü bölümü | Ekran | Kim görür | Kılavuz |
|---|---|---|---|
| Kişisel | Davetlerim | Herkes | §2.1 |
| Kişisel | Devamım | Herkes | §2.2 |
| Kişisel | Rezervasyon | Herkes | §2.3 |
| Kişisel | İzin taleplerim | Herkes | §2.4 |
| Kişisel | Kargolarım | Herkes | §2.5 |
| Kişisel | Bildirimler | Herkes | §2.6 |
| Kişisel | KVKK taleplerim | Herkes | §2.7 |
| Departmanım | Onay bekleyenler | Departman yöneticisi | §3.1 |
| Departmanım | Departman raporları | Departman yöneticisi | §3.2 |
| Resepsiyon | Bugünkü ziyaretler | Resepsiyon, admin | §4.1 |
| Resepsiyon | QR tarama | Resepsiyon, admin | §4.2 |
| Resepsiyon | Davetsiz kayıt | Resepsiyon, admin | §4.3 |
| Resepsiyon | Devam incelemesi | Resepsiyon, admin | §4.4 |
| Resepsiyon | Kargo | Resepsiyon, admin | §4.5 |
| Resepsiyon | Raporlar | Resepsiyon, admin | §4.7, §5.4 |
| Resepsiyon | Acil durum | Resepsiyon (adminde Yönetim bölümünde) | §4.6 |
| Resepsiyon | Ziyaretçi KVKK talebi | Resepsiyon, admin | §4.7 |
| Yönetim | Genel bakış | Admin | §5.1 |
| Yönetim | Kullanıcılar | Admin | §5.2 |
| Yönetim | Departmanlar | Admin | §5.2 |
| Yönetim | Oda ve masalar | Admin | §5.3 |
| Yönetim | Raporlar | Admin | §5.4 |
| Yönetim | Onay bekleyenler | Admin | §5.5 |
| Yönetim | Audit log | Admin | §5.6 |
| Yönetim | Acil durum | Admin | §5.7 |
| Yönetim | KVKK talepleri | Admin | §5.8 |
| Menü dışı | Giriş, Parolamı unuttum, parola sıfırlama, e-posta doğrulama | Herkes | §1 |
| Menü dışı | Kiosk (`/kiosk`) | Ziyaretçi | §6 |
| Menü dışı | Devam QR ekranı (`/kiosk/devam`) | Girişteki ekran | §2.2 |
