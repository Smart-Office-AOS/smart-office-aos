// H3-8 (#64) ziyaret ve QR senaryoları. QR servisi (H3-1), durum makinesi (H3-2),
// davet (H3-3) ve resepsiyon (H3-4) API'leri birleştirildikçe test.todo satırları
// gerçek testlere çevrilir. Eşzamanlılık deseni için users.int.test.js'e bakın.
describe('Ziyaret ve QR, gerçek veritabanı', () => {
  test.todo('Aynı QR 10 paralel taramada tam olarak 1 kez kabul edilmeli');
  test.todo('Süresi dolmuş QR QR_EXPIRED vermeli');
  test.todo('Henüz geçerli olmayan QR QR_NOT_YET_VALID vermeli');
  test.todo('İptal edilmiş davetin QR ı QR_REVOKED vermeli');
  test.todo('Yeniden gönderme sonrası eski QR QR_REVOKED vermeli');
  test.todo('Değiştirilmiş QR QR_INVALID vermeli ve qr_scan_logs a yazılmalı');
  test.todo('Girişsiz çıkış INVALID_STATE vermeli');
  test.todo('İkinci giriş INVALID_STATE vermeli');
  test.todo('EMPLOYEE ve DEPT_MANAGER resepsiyon uç noktalarında 403 almalı');
  test.todo('Çalışan başka çalışanın davetini okuyamamalı ve iptal edememeli (404)');
});
