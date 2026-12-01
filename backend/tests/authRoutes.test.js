jest.mock('../src/services/authService', () => ({
  login: jest.fn(),
  refreshSession: jest.fn(),
  logout: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const authService = require('../src/services/authService');

describe('Authentication Routes Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/auth/login', () => {
    test('Doğru bilgilerle giriş başarılı olmalı', async () => {
      authService.login.mockResolvedValue({
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        user: {
          id: 'user-123',
          email: 'admin@smartoffice.test',
          firstName: 'Test',
          lastName: 'Admin',
          roles: ['ADMIN'],
          department: 'Genel',
        },
      });

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@smartoffice.test',
          password: 'Admin123!dev',
        });

      expect(response.statusCode).toBe(200);
      expect(response.body.message).toBe('Giriş başarılı.');
      expect(response.body.data.accessToken).toBe('test-access-token');
      expect(response.body.data.user.email).toBe(
        'admin@smartoffice.test'
      );

      expect(response.headers['set-cookie']).toBeDefined();
      expect(response.headers['set-cookie'].join(';')).toContain(
        'HttpOnly'
      );

      expect(authService.login).toHaveBeenCalledTimes(1);
    });

    test('Geçersiz e-posta formatında 400 dönmeli', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'gecersiz-email',
          password: 'Test123!',
        });

      expect(response.statusCode).toBe(400);
      expect(response.body.message).toBe(
        'Geçersiz e-posta veya şifre formatı.'
      );

      expect(authService.login).not.toHaveBeenCalled();
    });

    test('Yanlış bilgilerde 401 dönmeli', async () => {
      authService.login.mockRejectedValue(
        new Error('E-posta veya şifre hatalı.')
      );

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@smartoffice.test',
          password: 'WrongPassword123!',
        });

      expect(response.statusCode).toBe(401);
      expect(response.body.message).toBe(
        'E-posta veya şifre hatalı.'
      );
    });
  });

  describe('POST /api/auth/refresh', () => {
    test('Refresh token olmadan 401 dönmeli', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'http://localhost:5173');

      expect(response.statusCode).toBe(401);
      expect(response.body.message).toBe(
        'Refresh token bulunamadı.'
      );

      expect(authService.refreshSession).not.toHaveBeenCalled();
    });

    test('CSRF kontrolünden geçmeyen istek 403 dönmeli', async () => {
      const response = await request(app)
        .post('/api/auth/refresh');

      expect(response.statusCode).toBe(403);
      expect(response.body.message).toBe(
        'CSRF koruması: Bu isteğe izin verilmiyor.'
      );

      expect(authService.refreshSession).not.toHaveBeenCalled();
    });

    test('Geçerli refresh token ile access token yenilenmeli', async () => {
      authService.refreshSession.mockResolvedValue({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
      });

      const response = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', 'refreshToken=old-refresh-token');

      expect(response.statusCode).toBe(200);
      expect(response.body.message).toBe('Token yenilendi.');
      expect(response.body.data.accessToken).toBe(
        'new-access-token'
      );

      expect(authService.refreshSession).toHaveBeenCalledWith({
        refreshToken: 'old-refresh-token',
      });

      expect(response.headers['set-cookie']).toBeDefined();
    });
    test('Geçersiz veya tekrar kullanılmış refresh token 401 dönmeli ve cookie silinmeli', async () => {
      authService.refreshSession.mockRejectedValue(
        new Error('Geçersiz veya süresi dolmuş oturum.')
      );

      const response = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', 'refreshToken=reused-refresh-token');

      expect(response.statusCode).toBe(401);
      expect(response.body.message).toBe(
        'Oturum geçersiz veya süresi dolmuş.'
      );
      expect(response.headers['set-cookie'].join(';')).toMatch(
        /refreshToken=;/
      );
    });
  });

  describe('POST /api/auth/logout', () => {
    test('Başarılı logout isteği oturumu kapatmalı', async () => {
      authService.logout.mockResolvedValue(undefined);

      const response = await request(app)
        .post('/api/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', 'refreshToken=test-refresh-token');

      expect(response.statusCode).toBe(200);
      expect(response.body.message).toBe('Çıkış başarılı.');

      expect(authService.logout).toHaveBeenCalledWith({
        refreshToken: 'test-refresh-token',
      });

      expect(response.headers['set-cookie']).toBeDefined();
    });

    test('CSRF kontrolünden geçmeyen logout isteği 403 dönmeli', async () => {
      const response = await request(app)
        .post('/api/auth/logout');

      expect(response.statusCode).toBe(403);

      expect(authService.logout).not.toHaveBeenCalled();
    });
  });

  describe('Hesap kilidi (#36)', () => {
    test('Kilitli hesap 429, Retry-After başlığı ve kalan süre dönmeli', async () => {
      const lockError = new Error(
        'Çok fazla hatalı giriş denemesi. 13 dakika sonra tekrar deneyin.'
      );
      lockError.statusCode = 429;
      lockError.retryAfterSeconds = 780;
      authService.login.mockRejectedValue(lockError);

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'admin@smartoffice.test',
          password: 'WrongPassword123!',
        });

      expect(response.statusCode).toBe(429);
      expect(response.headers['retry-after']).toBe('780');
      expect(response.body).toEqual({
        message: 'Çok fazla hatalı giriş denemesi. 13 dakika sonra tekrar deneyin.',
        retryAfterSeconds: 780,
      });
      expect(response.headers['set-cookie']).toBeUndefined();
    });
  });
});
