// Rollerin ve kiosk bilgilendirme metinlerinin tek kaynağı. Hem geliştirme seed'i
// (prisma/seed.js) hem üretim kurulum betiği (scripts/bootstrap.js) buradan okur;
// böylece iki ortamın rol listesi ayrışmaz. Göçler bu kayıtları oluşturmaz.

const ROLES = [
  { name: 'ADMIN', description: 'Sistem yoneticisi' },
  { name: 'RECEPTION', description: 'Resepsiyon' },
  { name: 'DEPT_MANAGER', description: 'Departman yoneticisi' },
  { name: 'EMPLOYEE', description: 'Calisan' },
];

const PARAGRAPH = '\n\n';

// KVKK ve ISG metinlerinin ilk surumu. Ornek metinlerdir, hukuki metin degildir;
// gercek metin KVKK danismaninin onayiyla yeni surum olarak eklenir.
const NOTICES = [
  {
    type: 'KVKK',
    version: '2026-12',
    title: 'Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni',
    body: [
      'Ziyaretiniz sırasında adınız, soyadınız, şirketiniz, telefon numaranız ve ziyaret bilgileriniz; bina güvenliğinin sağlanması ve ziyaretinizin ev sahibinize bildirilmesi amacıyla işlenir.',
      'Verileriniz yalnızca yetkili resepsiyon ve yönetici personel tarafından görüntülenir, üçüncü kişilerle paylaşılmaz ve saklama süresi sonunda silinir ya da anonimleştirilir.',
      'Kişisel verilerinize ilişkin erişim, düzeltme ve silme taleplerinizi resepsiyona iletebilirsiniz.',
      '(Bu metin geliştirme ortamı için örnektir.)',
    ].join(PARAGRAPH),
  },
  {
    type: 'ISG',
    version: '2026-12',
    title: 'İş Sağlığı ve Güvenliği Bilgilendirmesi',
    body: [
      'Bina içinde ev sahibinizle birlikte hareket edin ve yalnızca izin verilen alanlara girin.',
      'Acil durum alarmında en yakın çıkış işaretlerini izleyerek toplanma alanına gidin; asansör kullanmayın.',
      'Ziyaretiniz bitince resepsiyona uğrayarak çıkış yapın.',
      '(Bu metin geliştirme ortamı için örnektir.)',
    ].join(PARAGRAPH),
  },
];


module.exports = { ROLES, NOTICES };
