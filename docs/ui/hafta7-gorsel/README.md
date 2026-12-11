# Hafta 7 görsel iyileştirme: önce / sonra (#149)

Her görselde solda değişiklikten önceki, sağda sonraki ekran var. Veri sentetiktir (Hafta 7 demosuyla aynı veritabanı); acil durum şeridi karşılaştırma için başlatılan tatbikat olayından geliyor. Masaüstü 1280×860, telefon iPhone 13 görünümü.

Tasarım yönü "yumuşak arayüz": ince çerçeveler kalır, gölge biraz belirginleşir, geçişler kısa ve sakindir. Ana renk mavi (`#2563eb`) kaldı; koyu tema yok. Dışarıdan yazı tipi yüklenmedi.

| Görsel | Ne değişti |
|---|---|
| `01-giris.jpg` | Arka planda hafif mavi ışık, kartta daha derin gölge |
| `02-genel-bakis.jpg` | Seçili menü öğesi dolu mavi yerine açık mavi zemin ve soldan çizgi; sayı kartlarında daha büyük rakam ve hafif degrade; "Raporlara git" bağlantısının alt çizgisi kalktı |
| `02-genel-bakis-telefon.jpg` | Aynı kartlar telefonda |
| `04-kiosk.jpg` | Seçim kartlarında simge açık mavi daire içinde; üzerine gelince ya da odaklanınca kart hafifçe yükselir |
| `05-resepsiyon-telefon.jpg` | Sekmeler telefonda kartın dışına taşmak yerine yatay kayar |
| `07-kullanicilar.jpg` | İşlem sütunu artık kesilmiyor; dar alanda "Pasife al" alt satıra iner |

Erişilebilirlik:
- Uyarı ve tehlike rozetlerinin yazı rengi açık zeminde 4.5:1'in altındaydı (`#d97706`, `#dc2626`). Artık `--color-warning` (≈4.8:1) ve `--color-danger` (≈5.9:1) kullanılıyor.
- Form alanlarındaki odak halkası daha görünür (%12 yerine %20 opaklık).
- `prefers-reduced-motion` açıksa bütün geçişler kapanıyor.
- Sekmeler en az 44 px yüksek.

Yeni değişkenler (`frontend/src/index.css`): `--radius-sm|--radius|--radius-lg|--radius-xl`, `--duration-fast|--duration`, `--ease`, `--shadow-primary`.
