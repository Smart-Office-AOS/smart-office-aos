// QR tarama sonucunun 7 durumu (issue #66, docs/ui/ekran-icerik-listesi.md 3.3 b).
// Eşleme sunucunun `code` alanına göredir (API sözleşmesi K5), mesaj metnine göre değil.
// Her ret durumunda "Ne yapmalı?" yönlendirmesi ve Manuel işlem butonu gösterilir.

export const REJECTIONS = {
  QR_EXPIRED: {
    title: 'QR kodunun süresi dolmuş',
    description: 'Giriş kodu bitişten 30 dakika, çıkış kodu 4 saat sonra kapanır.',
    advice: 'Ev sahibinden daveti yeniden göndermesini isteyin ya da kimlik kontrolüyle manuel işlem yapın.',
  },
  QR_NOT_YET_VALID: {
    title: 'QR kodu henüz geçerli değil',
    description: 'Kodlar ziyaretin başlangıcından 30 dakika önce açılır.',
    advice: 'Ziyaretçi çok erken geldi. Beklemesini isteyin ya da kimlik kontrolüyle manuel işlem yapın.',
  },
  QR_REVOKED: {
    title: 'QR kodu iptal edilmiş',
    description: 'Ziyaret iptal edildi ya da davet yeniden gönderildiği için bu kod geçersiz oldu.',
    advice: 'Ziyaretçiden en son gelen davet e-postasındaki kodu isteyin; yoksa ev sahibiyle görüşün.',
  },
  QR_USED: {
    title: 'QR kodu daha önce kullanılmış',
    description: 'Her kod yalnızca bir kez okutulabilir.',
    advice: 'Bugünkü ziyaretler listesinden kişinin durumunu kontrol edin. Gerekirse manuel işlem yapın.',
  },
  QR_INVALID: {
    title: 'Geçersiz QR kodu',
    description: 'Kod tanınmadı ya da seçili işlem türüyle (Giriş/Çıkış) eşleşmiyor.',
    advice: 'İşlem türünü kontrol edip tekrar okutun. Sorun sürerse kimlik kontrolüyle manuel işlem yapın.',
  },
  INVALID_STATE: {
    title: 'Geçersiz sıra',
    description: 'Ziyaretin mevcut durumu bu işleme izin vermiyor (ör. giriş yapmadan çıkış).',
    advice: 'Bugünkü ziyaretler listesinden durumu kontrol edin; eksik adımı manuel işlemle tamamlayın.',
  },
}

export const SCAN_TYPES = [
  { value: 'CHECK_IN', label: 'Giriş' },
  { value: 'CHECK_OUT', label: 'Çıkış' },
]

export function scanTypeLabel(value) {
  return SCAN_TYPES.find((item) => item.value === value)?.label ?? value
}

// Sunucu hatasını sonuca çevirir: bilinen ret kodu -> { kind: 'rejected', code },
// diğerleri (ağ, 403, 500) -> { kind: 'error', message }.
export function outcomeFromError(error) {
  if (error?.code && REJECTIONS[error.code]) return { kind: 'rejected', code: error.code }
  return { kind: 'error', message: error?.message || 'Tarama tamamlanamadı. Lütfen tekrar deneyin.' }
}
