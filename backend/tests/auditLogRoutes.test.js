jest.mock('../src/services/auditService', () => {
  const actual = jest.requireActual('../src/services/auditService');
  return { ...actual, listAuditLogs: jest.fn() };
});

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const auditService = require('../src/services/auditService');

const USER_ID = '44444444-4444-4444-8444-444444444444';

function auth(roles) {
  const token = jwt.sign(
    { sub: USER_ID, email: 't@smartoffice.test', roles },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );
  return `Bearer ${token}`;
}

function list(query, roles = ['ADMIN']) {
  return request(app).get('/api/audit-logs').query(query).set('Authorization', auth(roles));
}

describe('GET /api/audit-logs (#61)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    auditService.listAuditLogs.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  test('ADMIN varsayılan sayfalama ile listeleyebilmeli', async () => {
    const response = await list({});

    expect(response.statusCode).toBe(200);
    expect(response.body.pagination).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    expect(auditService.listAuditLogs).toHaveBeenCalledWith({ page: 1, limit: 20 });
  });

  test('Süzgeçler doğrulanıp servise geçirilmeli', async () => {
    const response = await list({
      page: '2',
      limit: '50',
      actorId: USER_ID,
      action: 'USER_ROLES_CHANGED',
      entityType: 'USER',
      entityId: 'user-2',
      from: '2026-12-01T00:00:00+03:00',
      to: '2026-12-01T23:59:59+03:00',
    });

    expect(response.statusCode).toBe(200);
    expect(auditService.listAuditLogs).toHaveBeenCalledWith({
      page: 2,
      limit: 50,
      actorId: USER_ID,
      action: 'USER_ROLES_CHANGED',
      entityType: 'USER',
      entityId: 'user-2',
      from: new Date('2026-11-30T21:00:00Z'),
      to: new Date('2026-12-01T20:59:59Z'),
    });
  });

  test.each(['RECEPTION', 'DEPT_MANAGER', 'EMPLOYEE'])('%s rolü 403 almalı', async (role) => {
    const response = await list({}, [role]);

    expect(response.statusCode).toBe(403);
    expect(auditService.listAuditLogs).not.toHaveBeenCalled();
  });

  test('Token olmadan 401 dönmeli', async () => {
    const response = await request(app).get('/api/audit-logs');

    expect(response.statusCode).toBe(401);
  });

  test.each([
    ['bilinmeyen eylem', { action: 'DROP_TABLE' }],
    ['bilinmeyen varlık türü', { entityType: 'SESSION' }],
    ['uuid olmayan actorId', { actorId: '123' }],
    ['geçersiz tarih', { from: 'dun' }],
    ['başlangıç bitişten sonra', { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' }],
    ['100 den büyük limit', { limit: '101' }],
    ['bilinmeyen parametre', { search: 'x' }],
  ])('%s 400 dönmeli', async (_, query) => {
    const response = await list(query);

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({ message: 'Geçersiz istek.' });
    expect(auditService.listAuditLogs).not.toHaveBeenCalled();
  });

  test('Servis hatası merkezi hata yönetimine gitmeli', async () => {
    auditService.listAuditLogs.mockRejectedValue(new Error('db kapalı'));

    const response = await list({});

    expect(response.statusCode).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('db kapalı');
  });
});
