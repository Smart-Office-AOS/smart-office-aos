
jest.mock('../src/services/visitService', () => ({
  checkIn: jest.fn(),
  checkOut: jest.fn(),
  manualOverride: jest.fn(),
  createWalkIn: jest.fn(),
}));

jest.mock('../src/config/prisma', () => ({
  visit: {
    findMany: jest.fn(),
  },
  user: {
    findMany: jest.fn(),
  },
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const visitService = require('../src/services/visitService');
const prisma = require('../src/config/prisma');

const USER_ID = '44444444-4444-4444-8444-444444444444';
const VISIT_ID = '55555555-5555-4555-8555-555555555555';
const HOST_ID = '66666666-6666-4666-8666-666666666666';

function auth(roles = ['ADMIN']) {
  const token = jwt.sign(
    {
      sub: USER_ID,
      email: 'reception@smartoffice.test',
      roles,
    },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );

  return `Bearer ${token}`;
}

function api(roles = ['ADMIN']) {
  const authorization = auth(roles);

  return {
    get(path) {
      return request(app)
        .get(path)
        .set('Authorization', authorization);
    },

    post(path) {
      return request(app)
        .post(path)
        .set('Authorization', authorization);
    },
  };
}

describe('Reception Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    visitService.checkIn.mockResolvedValue({
      id: VISIT_ID,
      status: 'CHECKED_IN',
    });

    visitService.checkOut.mockResolvedValue({
      id: VISIT_ID,
      status: 'CHECKED_OUT',
    });

    visitService.manualOverride.mockResolvedValue({
      id: VISIT_ID,
      status: 'CHECKED_IN',
    });

    visitService.createWalkIn.mockResolvedValue({
      id: VISIT_ID,
      source: 'WALK_IN',
      status: 'PLANNED',
    });

    prisma.visit.findMany.mockResolvedValue([]);
  });

  describe('POST /api/reception/scan', () => {
    test('ADMIN QR check-in yapabilmeli', async () => {
      const response = await api()
        .post('/api/reception/scan')
        .send({
          qr: 'test-qr-token',
          scanType: 'CHECK_IN',
        });

      expect(response.statusCode).toBe(200);
      expect(response.body.data.visit.status).toBe('CHECKED_IN');
      expect(visitService.checkIn).toHaveBeenCalled();
    });

    test('Geçersiz scanType 400 dönmeli', async () => {
      const response = await api()
        .post('/api/reception/scan')
        .send({
          qr: 'test-qr-token',
          scanType: 'INVALID',
        });

      expect(response.statusCode).toBe(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /api/reception/manual', () => {
    test('Geçerli manuel işlem yapılabilmeli', async () => {
      const response = await api()
        .post('/api/reception/manual')
        .send({
          visitId: VISIT_ID,
          action: 'CHECK_IN',
          reason: 'Visitor identity verified',
        });

      expect(response.statusCode).toBe(200);
      expect(visitService.manualOverride).toHaveBeenCalled();
    });

    test('10 karakterden kısa reason 400 dönmeli', async () => {
      const response = await api()
        .post('/api/reception/manual')
        .send({
          visitId: VISIT_ID,
          action: 'CHECK_IN',
          reason: 'short',
        });

      expect(response.statusCode).toBe(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(visitService.manualOverride).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/reception/walk-ins', () => {
    test('Walk-in ziyaret oluşturabilmeli', async () => {
      const response = await api(['RECEPTION'])
        .post('/api/reception/walk-ins')
        .send({
          visitorName: 'Test Visitor',
          visitorEmail: 'visitor@smartoffice.test',
          hostId: HOST_ID,
          purpose: 'Business meeting',
          immediateCheckIn: false,
        });

      expect(response.statusCode).toBe(201);
      expect(response.body.data.visit.source).toBe('WALK_IN');
      expect(visitService.createWalkIn).toHaveBeenCalled();
    });

    test('Ziyaretçi adı eksikse 400 dönmeli', async () => {
      const response = await api(['RECEPTION'])
        .post('/api/reception/walk-ins')
        .send({
          hostId: HOST_ID,
          purpose: 'Business meeting',
        });

      expect(response.statusCode).toBe(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(visitService.createWalkIn).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/reception/today', () => {
    test('ADMIN bugünkü ziyaretleri listeleyebilmeli', async () => {
      const response = await api()
        .get('/api/reception/today');

      expect(response.statusCode).toBe(200);
      expect(response.body.data.visits).toEqual([]);
      expect(prisma.visit.findMany).toHaveBeenCalled();
    });

    test('Geçersiz status 400 dönmeli', async () => {
      const response = await api()
        .get('/api/reception/today')
        .query({ status: 'UNKNOWN' });

      expect(response.statusCode).toBe(400);
      expect(response.body.code).toBe('INVALID_STATUS');
      expect(prisma.visit.findMany).not.toHaveBeenCalled();
    });
  });

  describe('Role authorization', () => {
    test.each(['EMPLOYEE', 'DEPT_MANAGER'])(
      '%s reception endpointlerine erişememeli',
      async (role) => {
        const response = await api([role])
          .get('/api/reception/today');

        expect(response.statusCode).toBe(403);
      }
    );
  });

  test('Token olmadan 401 dönmeli', async () => {
    const response = await request(app)
      .get('/api/reception/today');

    expect(response.statusCode).toBe(401);
  });

  describe('GET /api/reception/hosts', () => {
    test('aktif çalışanları dar alanlarla döndürür', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: HOST_ID, firstName: 'Ayşe', lastName: 'Demir', department: { name: 'Yazılım' } },
      ]);

      const response = await api(['RECEPTION']).get('/api/reception/hosts?search=ay');

      expect(response.statusCode).toBe(200);
      expect(response.body.data.hosts).toEqual([
        { id: HOST_ID, firstName: 'Ayşe', lastName: 'Demir', departmentName: 'Yazılım' },
      ]);
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where.status).toBe('ACTIVE');
      expect(args.where.OR).toHaveLength(2);
      expect(args.take).toBe(20);
      expect(args.select).not.toHaveProperty('email');
    });

    test('EMPLOYEE erişemez', async () => {
      const response = await api(['EMPLOYEE']).get('/api/reception/hosts');

      expect(response.statusCode).toBe(403);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });
  });
});
