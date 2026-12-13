process.env.JWT_SECRET =
  'test-only-secret-key-at-least-32-characters-long';

// Birim testlerde veritabanı yok: belirteç sahibinin hesabı aktif, rolleri de belirteçtekiyle
// aynı sayılır (rol değişmemiş kararlı durum). authMiddleware rolleri accountStatus.activeRoles
// ile veritabanından okur; burada son doğrulanan belirtecin rolleri döner. Çağrı belirteç
// doğrulamasının hemen ardından, aynı adımda yapıldığı için eşzamanlı isteklerde karışmaz.
// Pasif hesap ve rol değişikliği authMiddleware.test.js ve securityEdges.int.test.js içinde sınanır.
jest.mock('../src/services/accountStatus', () => {
  const jsonwebtoken = require('jsonwebtoken');
  const verify = jsonwebtoken.verify;
  let lastRoles = [];
  jsonwebtoken.verify = (...args) => {
    const decoded = verify(...args);
    lastRoles = decoded?.roles ?? [];
    return decoded;
  };
  return { activeRoles: jest.fn(() => Promise.resolve(lastRoles)) };
});
