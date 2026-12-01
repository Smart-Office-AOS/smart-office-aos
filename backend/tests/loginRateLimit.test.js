// IP bazlı giriş sınırı. Sınırlayıcının sayacı uygulama içinde tutulduğu için
// diğer login testlerinden etkilenmemesi amacıyla ayrı dosyada test edilir.
jest.mock('../src/services/authService', () => ({
  login: jest.fn(),
  refreshSession: jest.fn(),
  logout: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');

const body = { email: 'calisan@smartoffice.test', password: 'Sifre123!' };

function login() {
  return request(app).post('/api/auth/login').send(body);
}

describe('Login IP sınırı', () => {
  test('Başarılı girişler sınıra sayılmamalı (aynı IP’yi paylaşan ofis)', async () => {
    authService.login.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'u1', email: body.email, roles: ['EMPLOYEE'] },
    });

    for (let i = 0; i < 25; i++) {
      const response = await login();
      expect(response.statusCode).toBe(200);
    }
  });

  test('Aynı IP’den 20 başarısız denemeden sonra 21. istek 429 dönmeli', async () => {
    authService.login.mockRejectedValue(new Error('E-posta veya şifre hatalı.'));

    for (let i = 0; i < 20; i++) {
      const response = await login();
      expect(response.statusCode).toBe(401);
    }

    const response = await login();

    expect(response.statusCode).toBe(429);
    expect(response.body.message).toContain('Çok fazla giriş denemesi');
  });
});
