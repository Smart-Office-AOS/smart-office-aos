# Kurulum provası: başka bir bilgisayarda

**Issue:** [#161](https://github.com/Smart-Office-AOS/smart-office-aos/issues/161) · **Kabul kriteri:** "Kurulum ve demo başka bir bilgisayarda tekrarlanabilir" · **Durum:** Şablon hazır, bulut ön kontrolü yapıldı (Bölüm 0), ekip provası yapılmadı.

> Prova bir ekip üyesi tarafından kendi bilgisayarında yapılır. Bulut oturumunda ya da geliştirme yapılan makinede yapılan deneme sayılmaz. Aşağıdaki tablolar prova sırasında doldurulur; doldurulmamış bir satır "yapıldı" sayılmaz.

## 0. Ön kontrol (bulut oturumu; kabul ölçütüne sayılmaz)

Ekip provasından önce belgedeki hatalı adımları ayıklamak için Claude Code bulut oturumunda (Linux konteyneri) bir ön kontrol yapıldı. Kural 1'e göre bu deneme **prova sayılmaz**; aşağıdaki tablolar boş kalır ve kabul ölçütü işaretlenmez.

| Alan | Değer |
|---|---|
| Tarih | 13.12.2026 |
| Ortam | Linux konteyneri, Node 22.23.5, npm 10.9.9, Docker 29.9.3 |
| Commit | `d18843a` (`claude/relaxed-mayer-nvlott`), temiz klon |
| Yöntem | §2.1–2.6 komutları sırayla; giriş, kiosk, ziyaretçi ve acil durum adımları Playwright ile tarayıcıdan |

| Adım | Sonuç | Not |
|---|---|---|
| §2.2 `docker compose up -d` | ⚠️ | Konteynerde 5432'yi başka bir PostgreSQL tutuyordu; §4.1'deki gibi dış port 5434 yapıldı. Mailpit imajı Docker Hub sınırına takıldı (`429 Too Many Requests`), yalnızca `db` başlatıldı ve Mailpit yerel olarak çalıştırıldı. Belgeye §4.4.1 eklendi |
| §2.3 backend: `npm install`, `prisma generate`, `migrate deploy`, seed, `npm run dev` | ✅ | Dört migration uygulandı. Seed çıktısının sırası ve "Oda ve masalar" satırı belgede yanlıştı; düzeltildi |
| §2.4 frontend | ✅ | `http://localhost:5173` 200 döndü |
| §2.5 dört rolle giriş | ✅ | Admin `/admin`, resepsiyon `/reception`, yönetici ve çalışan `/portal/invitations` |
| §2.6 kiosk | ✅ | Geliştirme anahtarıyla "Hoş geldiniz" ekranı açıldı |
| Ziyaretçi akışı | ✅ | Davet → Mailpit'teki QR kodu → resepsiyonda QR ile giriş ve çıkış |
| §2.9 acil durum | ✅ | Başlatma, sonlandırma, PDF raporu (`%PDF` başlığı doğrulandı) |

Belgede düzeltilenler:
- Node sürümü "20 veya üzeri" yazıyordu; frontend'deki Vite 8, Node 20.19 ya da 22.12'den eskisinde çalışmaz. `kurulum.md` §1 ve `README.md` düzeltildi.
- Seed'in beklenen çıktısı gerçek sırayla yazıldı.
- Hafta 8'de adı değişen menü öğesi ("KVKK talebi" → "Ziyaretçi KVKK talebi") `kurulum.md` §2.9 ve Hafta 7 demosunda güncellendi.

Windows ya da macOS'ta Docker Desktop, Git Bash ve PowerShell'e özgü adımlar bu ön kontrolde denenmedi; ekip provası bunları kapsar.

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
