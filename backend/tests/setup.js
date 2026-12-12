process.env.JWT_SECRET =
  'test-only-secret-key-at-least-32-characters-long';

// Birim testlerde veritabanı yok: belirteç sahibinin hesabı aktif sayılır (authMiddleware, AUTH-10).
// Pasif hesap davranışı authMiddleware.test.js ve securityEdges.int.test.js içinde sınanır.
jest.mock('../src/services/accountStatus', () => ({ isActive: jest.fn().mockResolvedValue(true) }));
