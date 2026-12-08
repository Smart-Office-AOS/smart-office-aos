// #86 — İzinli frontend adresleri ALLOWED_ORIGINS ortam değişkeninden okunur;
// CSRF (refresh/logout) ve CORS aynı listeyi kullanır.
const request = require('supertest');
const { parseAllowedOrigins, DEFAULT_ALLOWED_ORIGINS } = require('../src/config/origins');

describe('parseAllowedOrigins', () => {
  test('boş ya da tanımsızsa varsayılan yerel adres kullanılır', () => {
    expect(parseAllowedOrigins(undefined)).toEqual(DEFAULT_ALLOWED_ORIGINS);
    expect(parseAllowedOrigins('')).toEqual(DEFAULT_ALLOWED_ORIGINS);
    expect(parseAllowedOrigins(' , ')).toEqual(DEFAULT_ALLOWED_ORIGINS);
  });

  test('virgülle ayrılmış listeyi boşlukları ve sondaki "/" işaretini atarak okur', () => {
    expect(parseAllowedOrigins(' http://localhost:5173/ , https://ofis.example.com ')).toEqual([
      'http://localhost:5173',
      'https://ofis.example.com',
    ]);
  });
});

// app ortam değişkeni ayarlandıktan sonra yüklenmeli: her testte modüller sıfırdan yüklenir.
function loadApp(allowedOrigins) {
  const previous = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = allowedOrigins;
  let app;
  jest.isolateModules(() => {
    jest.doMock('../src/services/authService', () => ({
      login: jest.fn(),
      refreshSession: jest.fn(),
      logout: jest.fn().mockResolvedValue(undefined),
    }));
    app = require('../src/app');
  });
  if (previous === undefined) delete process.env.ALLOWED_ORIGINS;
  else process.env.ALLOWED_ORIGINS = previous;
  return app;
}

describe('ALLOWED_ORIGINS ile CSRF ve CORS', () => {
  const PROD = 'https://ofis.example.com';
  let app;

  beforeAll(() => {
    app = loadApp(`http://localhost:5173,${PROD}`);
  });

  test('listedeki adresten logout 200 döner ve CORS başlığı o adresi içerir', async () => {
    const response = await request(app).post('/api/auth/logout').set('Origin', PROD);

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(PROD);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  test('listede olmayan adresten logout 403 döner, CORS başlığı verilmez', async () => {
    const response = await request(app).post('/api/auth/logout').set('Origin', 'http://127.0.0.1:5173');

    expect(response.statusCode).toBe(403);
    expect(response.body.message).toBe('CSRF koruması: Bu isteğe izin verilmiyor.');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('Origin başlığı olmayan refresh isteği 403 döner', async () => {
    const response = await request(app).post('/api/auth/refresh');

    expect(response.statusCode).toBe(403);
  });

  test('değişken tanımsızken yalnızca http://localhost:5173 kabul edilir', async () => {
    const defaultApp = loadApp('');

    const local = await request(defaultApp).post('/api/auth/logout').set('Origin', 'http://localhost:5173');
    const prod = await request(defaultApp).post('/api/auth/logout').set('Origin', PROD);

    expect(local.statusCode).toBe(200);
    expect(prod.statusCode).toBe(403);
  });
});
