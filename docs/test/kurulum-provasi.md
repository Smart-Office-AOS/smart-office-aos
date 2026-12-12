# Kurulum provası: başka bir bilgisayarda

**Issue:** [#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161) · **Kabul kriteri:** "Kurulum ve demo başka bir bilgisayarda tekrarlanabilir" · **Durum:** Şablon hazır, prova yapılmadı.

> Prova bir ekip üyesi tarafından kendi bilgisayarında yapılır. Bulut oturumunda ya da geliştirme yapılan makinede yapılan deneme sayılmaz. Aşağıdaki tablolar prova sırasında doldurulur; doldurulmamış bir satır "yapıldı" sayılmaz.

## 1. Kurallar

- Projeyi daha önce kurmamış bir bilgisayar ya da yeni bir işletim sistemi kullanıcı hesabı kullanılır. Eski `node_modules`, Docker birimi ya da `.env` kalmamalıdır.
- Yalnızca [`docs/kurulum.md`](../kurulum.md) izlenir. Belgede yazmayan bir adım gerekirse yapılır, ama "Takılınan adımlar" tablosuna yazılır.
- Dışarıdan yardım alınırsa (sohbet, ekip arkadaşı, arama) bu da tabloya yazılır. Kabul ölçütü yardımsız tamamlamadır.
- Mümkünse geliştirmede kullanılmayan işletim sistemi seçilir (Windows ya da macOS).
- Kronometre ilk komuttan (`git clone`) başlar, dört rolle giriş yapılınca durur.
- Gerçek kişi verisi girilmez; seed hesapları ve `@ornek.test` uzantılı uydurma ziyaretçiler kullanılır.

## 2. Makine bilgisi

| Alan | Değer |
|---|---|
| Provayı yapan (rol kodu) | — |
| Tarih | — |
| İşletim sistemi ve sürüm | — |
| İşlemci / RAM | — |
| Node.js sürümü (`node -v`) | — |
| npm sürümü (`npm -v`) | — |
| Docker sürümü (`docker --version`) | — |
| Git sürümü | — |
| Kabuk (PowerShell, Git Bash, zsh…) | — |
| Kurulan commit (`git rev-parse --short HEAD`) | — |

## 3. Adımlar

Her satır `docs/kurulum.md` içindeki bölüme karşılık gelir. Sonuç: ✅ belgeyle çalıştı, ⚠️ belgede olmayan bir şey gerekti, ❌ tamamlanamadı.

| # | Adım | Belge | Süre (dk) | Sonuç | Not |
|---|---|---|---|---|---|
| 1 | Repoyu indirme | §2.1 | — | — | — |
| 2 | Docker ile veritabanını başlatma | §2.2 | — | — | — |
| 3 | Backend: `npm install`, `.env`, `prisma migrate deploy`, seed | §2.3 | — | — | — |
| 4 | Backend'i çalıştırma | §2.3 | — | — | — |
| 5 | Frontend: `npm install`, `npm run dev` | §2.4 | — | — | — |
| 6 | Dört rolle giriş (admin, resepsiyon, yönetici, çalışan) | §2.5 | — | — | — |
| 7 | Kiosk ekranını açma ve davetsiz kayıt | §2.6 | — | — | — |
| 8 | Ziyaretçi akışı: davet, QR ile giriş, çıkış | §2.3, Hafta 3–4 demoları | — | — | — |
| 9 | Acil durum: başlatma, işaretleme, sonlandırma, PDF | §2.9, [Hafta 7 demosu](../demo/hafta7/README.md) | — | — | — |
| 10 | (İsteğe bağlı) Uçtan uca testler | §5 | — | — | — |

**Toplam süre (adım 1–6):** — dakika

## 4. Takılınan adımlar

| # | Adım | Ne oldu (hata metni aynen) | Nasıl çözüldü | Yardım alındı mı | Belge düzeltmesi |
|---|---|---|---|---|---|
| T1 | — | — | — | — | — |

Her satır için `docs/kurulum.md` düzeltilir ya da "Sorun giderme" bölümüne eklenir. Düzeltmenin commit'i son sütuna yazılır.

## 5. Sonuç

| Kabul ölçütü | Durum |
|---|---|
| En az bir ekip üyesi kurulumu belgeye dışarıdan yardım almadan tamamladı | — |
| Seed, dört rolle giriş, acil durum ve ziyaretçi akışı çalıştı | — |
| Takılınan adımlar belgeye işlendi | — |
| README'deki kabul kriteri işaretlendi | — |
