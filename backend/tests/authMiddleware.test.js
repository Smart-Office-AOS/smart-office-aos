
jest.mock('../src/config/jwt', () => ({
  jwt: {
    verify: jest.fn(),
  },
  JWT_SECRET: 'test-secret',
}));

const { jwt } = require('../src/config/jwt');
const accountStatus = require('../src/services/accountStatus');

const {
  authenticateToken,
  authorizeRoles,
} = require('../src/middleware/authMiddleware');

describe('Authentication Middleware Tests', () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    jest.clearAllMocks();

    req = { headers: {} };

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    next = jest.fn();
  });

  describe('authenticateToken', () => {
    test('Token yoksa 401 dönmeli', async () => {
      await authenticateToken(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('Bearer formatı yoksa 401 dönmeli', async () => {
      req.headers.authorization = 'InvalidToken';

      await authenticateToken(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('Geçerli token kabul edilmeli', async () => {
      req.headers.authorization = 'Bearer valid-token';

      jwt.verify.mockReturnValue({
        sub: 'user-123',
        email: 'admin@test.com',
        roles: ['ADMIN'],
      });
      accountStatus.activeRoles.mockResolvedValueOnce(['ADMIN']);

      await authenticateToken(req, res, next);

      expect(accountStatus.activeRoles).toHaveBeenCalledWith('user-123');
      expect(req.user).toEqual({
        id: 'user-123',
        email: 'admin@test.com',
        roles: ['ADMIN'],
      });

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('Geçersiz token 401 dönmeli', async () => {
      req.headers.authorization = 'Bearer invalid-token';

      jwt.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await authenticateToken(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        message: 'Geçersiz veya süresi dolmuş token.',
      });

      expect(next).not.toHaveBeenCalled();
    });

    test('Roller belirteçten değil veritabanından alınmalı (H9-8)', async () => {
      req.headers.authorization = 'Bearer valid-token';

      jwt.verify.mockReturnValue({
        sub: 'user-456',
        email: 'employee@test.com',
        roles: ['ADMIN'],
      });
      accountStatus.activeRoles.mockResolvedValueOnce(['EMPLOYEE']);

      await authenticateToken(req, res, next);

      expect(req.user.roles).toEqual(['EMPLOYEE']);
      expect(next).toHaveBeenCalledTimes(1);
    });

    test('Veritabanında rolü olmayan aktif kullanıcı boş rol listesiyle geçmeli', async () => {
      req.headers.authorization = 'Bearer valid-token';

      jwt.verify.mockReturnValue({ sub: 'user-457', email: 'rolsuz@test.com', roles: ['EMPLOYEE'] });
      accountStatus.activeRoles.mockResolvedValueOnce([]);

      await authenticateToken(req, res, next);

      expect(req.user.roles).toEqual([]);
      expect(next).toHaveBeenCalledTimes(1);
    });
    test('Pasif ya da silinmiş kullanıcının geçerli tokenı 401 dönmeli (AUTH-10)', async () => {
      req.headers.authorization = 'Bearer valid-token';
      jwt.verify.mockReturnValue({ sub: 'user-789', email: 'pasif@test.com', roles: ['EMPLOYEE'] });
      accountStatus.activeRoles.mockResolvedValueOnce(null);

      await authenticateToken(req, res, next);

      expect(accountStatus.activeRoles).toHaveBeenCalledWith('user-789');
      expect(res.status).toHaveBeenCalledWith(401);
      expect(req.user).toBeUndefined();
      expect(next).not.toHaveBeenCalled();
    });

    test('Hesap durumu okunamazsa hata bir sonraki katmana iletilmeli, istek geçmemeli', async () => {
      req.headers.authorization = 'Bearer valid-token';
      jwt.verify.mockReturnValue({ sub: 'user-789', roles: [] });
      const failure = new Error('veritabanı yok');
      accountStatus.activeRoles.mockRejectedValueOnce(failure);

      await authenticateToken(req, res, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(req.user).toBeUndefined();
    });
  });

  describe('authorizeRoles', () => {
    test('ADMIN rolü erişebilmeli', () => {
      req.user = { roles: ['ADMIN'] };

      authorizeRoles('ADMIN')(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('DEPT_MANAGER rolü erişebilmeli', () => {
      req.user = { roles: ['DEPT_MANAGER'] };

      authorizeRoles('DEPT_MANAGER')(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('RECEPTION rolü erişebilmeli', () => {
      req.user = { roles: ['RECEPTION'] };

      authorizeRoles('RECEPTION')(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('EMPLOYEE rolü erişebilmeli', () => {
      req.user = { roles: ['EMPLOYEE'] };

      authorizeRoles('EMPLOYEE')(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('Yetkisiz rol 403 dönmeli', () => {
      req.user = { roles: ['EMPLOYEE'] };

      authorizeRoles('ADMIN')(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);

      expect(res.json).toHaveBeenCalledWith({
        message: 'Bu işlem için yetkiniz bulunmuyor.',
      });

      expect(next).not.toHaveBeenCalled();
    });

    test('Birden fazla izin verilen rolden biri yeterli olmalı', () => {
      req.user = { roles: ['RECEPTION'] };

      authorizeRoles('ADMIN', 'RECEPTION')(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });

    test('Boş rol listesi 403 dönmeli', () => {
      req.user = { roles: [] };

      authorizeRoles('ADMIN')(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    test('Kullanıcı doğrulanmamışsa 401 dönmeli', () => {
      authorizeRoles('ADMIN')(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });
});
