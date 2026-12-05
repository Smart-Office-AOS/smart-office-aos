
jest.mock('../src/services/visitService', () => ({
  createVisit: jest.fn(),
  listVisits: jest.fn(),
  getVisitById: jest.fn(),
  cancelVisit: jest.fn(),
  resendInvitation: jest.fn(),
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const visitService = require('../src/services/visitService');

const USER_ID = '44444444-4444-4444-8444-444444444444';
const VISIT_ID = '55555555-5555-4555-8555-555555555555';
const HOST_ID = '66666666-6666-4666-8666-666666666666';

function auth(roles = ['ADMIN']) {
  const token = jwt.sign(
    {
      sub: USER_ID,
      email: 't@smartoffice.test',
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

const validVisit = {
  visitorName: 'Test Visitor',
  visitorEmail: 'visitor@smartoffice.test',
  visitorPhone: '5551234567',
  visitorCompany: 'Test Company',
  hostId: HOST_ID,
  purpose: 'Business meeting',
  scheduledStart: '2030-12-01T10:00:00+03:00',
  scheduledEnd: '2030-12-01T11:00:00+03:00',
};

describe('Visit Routes (#H3-3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    visitService.createVisit.mockResolvedValue({
      id: VISIT_ID,
      status: 'PLANNED',
    });

    visitService.listVisits.mockResolvedValue({
      data: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      },
    });

    visitService.getVisitById.mockResolvedValue({
      id: VISIT_ID,
      status: 'PLANNED',
    });

    visitService.cancelVisit.mockResolvedValue({
      id: VISIT_ID,
      status: 'CANCELLED',
    });

    visitService.resendInvitation.mockResolvedValue({
      visitId: VISIT_ID,
      invitation: {
        status: 'PENDING',
      },
      qrCodes: {
        checkIn: 'test-check-in-qr',
        checkOut: 'test-check-out-qr',
      },
    });
  });

  describe('POST /api/visits', () => {
    test('ADMIN yeni ziyaret oluşturabilmeli', async () => {
      const response = await api()
        .post('/api/visits')
        .send(validVisit);

      expect(response.statusCode).toBe(201);
      expect(response.body.data.id).toBe(VISIT_ID);

      expect(visitService.createVisit).toHaveBeenCalledWith(
        {
          ...validVisit,
          hostId: USER_ID,
        },
        expect.objectContaining({
          id: USER_ID,
        })
      );
    });

    test('EMPLOYEE ziyaret oluşturabilmeli', async () => {
      const response = await api(['EMPLOYEE'])
        .post('/api/visits')
        .send(validVisit);

      expect(response.statusCode).toBe(201);
      expect(visitService.createVisit).toHaveBeenCalled();
    });

    test('EMPLOYEE ziyaret oluştururken hostId giriş yapan kullanıcı olmalı', async () => {
      await api(['EMPLOYEE'])
        .post('/api/visits')
        .send(validVisit);

      const [body] = visitService.createVisit.mock.calls[0];

      expect(body.hostId).toBe(USER_ID);
    });

    test('Zorunlu alan eksikse 400 dönmeli', async () => {
      const response = await api()
        .post('/api/visits')
        .send({
          visitorName: 'Test Visitor',
        });

      expect(response.statusCode).toBe(400);
      expect(visitService.createVisit).not.toHaveBeenCalled();
    });

    test('Geçersiz e-posta adresi 400 dönmeli', async () => {
      const response = await api()
        .post('/api/visits')
        .send({
          ...validVisit,
          visitorEmail: 'invalid-email',
        });

      expect(response.statusCode).toBe(400);
      expect(visitService.createVisit).not.toHaveBeenCalled();
    });

    test('Geçersiz hostId 400 dönmeli', async () => {
      const response = await api()
        .post('/api/visits')
        .send({
          ...validVisit,
          hostId: '123',
        });

      expect(response.statusCode).toBe(400);
      expect(visitService.createVisit).not.toHaveBeenCalled();
    });

    test('Bilinmeyen alan 400 dönmeli', async () => {
      const response = await api()
        .post('/api/visits')
        .send({
          ...validVisit,
          unexpectedField: 'test',
        });

      expect(response.statusCode).toBe(400);
      expect(visitService.createVisit).not.toHaveBeenCalled();
    });

    test('Token olmadan 401 dönmeli', async () => {
      const response = await request(app)
        .post('/api/visits')
        .send(validVisit);

      expect(response.statusCode).toBe(401);
    });
  });

  describe('GET /api/visits', () => {
    test('ADMIN varsayılan sayfalama ile listeleyebilmeli', async () => {
      const response = await api().get('/api/visits');

      expect(response.statusCode).toBe(200);

      expect(response.body.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });

      expect(visitService.listVisits).toHaveBeenCalledWith(
        {
          page: 1,
          limit: 20,
        },
        expect.objectContaining({
          id: USER_ID,
          roles: ['ADMIN'],
        })
      );
    });

    test('Filtreler doğrulanıp servise gönderilmeli', async () => {
      const response = await api()
        .get('/api/visits')
        .query({
          page: '2',
          limit: '50',
          search: 'visitor',
          status: 'PLANNED',
          from: '2030-12-01T00:00:00+03:00',
          to: '2030-12-02T00:00:00+03:00',
        });

      expect(response.statusCode).toBe(200);

      expect(visitService.listVisits).toHaveBeenCalledWith(
        {
          page: 2,
          limit: 50,
          search: 'visitor',
          status: 'PLANNED',
          from: '2030-12-01T00:00:00+03:00',
          to: '2030-12-02T00:00:00+03:00',
        },
        expect.objectContaining({
          id: USER_ID,
        })
      );
    });

    test.each([
      ['geçersiz durum', { status: 'UNKNOWN' }],
      ['geçersiz sayfa', { page: '0' }],
      ['100 den büyük limit', { limit: '101' }],
      ['geçersiz tarih', { from: 'yesterday' }],
      ['bilinmeyen parametre', { unknown: 'test' }],
    ])('%s 400 dönmeli', async (_, query) => {
      const response = await api()
        .get('/api/visits')
        .query(query);

      expect(response.statusCode).toBe(400);
      expect(visitService.listVisits).not.toHaveBeenCalled();
    });

    test('Token olmadan 401 dönmeli', async () => {
      const response = await request(app).get('/api/visits');

      expect(response.statusCode).toBe(401);
    });
  });

  describe('GET /api/visits/:id', () => {
    test('Ziyaret detayını döndürmeli', async () => {
      const response = await api().get(`/api/visits/${VISIT_ID}`);

      expect(response.statusCode).toBe(200);
      expect(response.body.data.id).toBe(VISIT_ID);

      expect(visitService.getVisitById).toHaveBeenCalledWith(
        VISIT_ID,
        expect.objectContaining({
          id: USER_ID,
        })
      );
    });

    test('Servis 404 hatası döndürürse merkezi hata yönetimi çalışmalı', async () => {
      const error = new Error('Ziyaret bulunamadı.');
      error.statusCode = 404;
      error.code = 'VISIT_NOT_FOUND';

      visitService.getVisitById.mockRejectedValue(error);

      const response = await api().get(`/api/visits/${VISIT_ID}`);

      expect(response.statusCode).toBe(404);
    });

    test('Geçersiz ID için 404 dönmeli', async () => {
      const response = await api().get('/api/visits/invalid-id');

      expect(response.statusCode).toBe(404);
      expect(visitService.getVisitById).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/visits/:id/cancel', () => {
    test('Ziyareti iptal etmeli', async () => {
      const response = await api()
        .post(`/api/visits/${VISIT_ID}/cancel`);

      expect(response.statusCode).toBe(200);
      expect(response.body.data.status).toBe('CANCELLED');

      expect(visitService.cancelVisit).toHaveBeenCalledWith(
        VISIT_ID,
        expect.objectContaining({
          id: USER_ID,
        }),
        expect.objectContaining({
          id: USER_ID,
        })
      );
    });

    test('Geçersiz UUID için 404 dönmeli', async () => {
      const response = await api()
        .post('/api/visits/invalid-id/cancel');

      expect(response.statusCode).toBe(404);
      expect(visitService.cancelVisit).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/visits/:id/resend', () => {
    test('Daveti tekrar göndermeli', async () => {
      const response = await api()
        .post(`/api/visits/${VISIT_ID}/resend`);

      expect(response.statusCode).toBe(200);
      expect(response.body.data.invitation.status).toBe('PENDING');

      expect(visitService.resendInvitation).toHaveBeenCalledWith(
        VISIT_ID,
        expect.objectContaining({
          id: USER_ID,
        }),
        expect.objectContaining({
          id: USER_ID,
        })
      );
    });

    test('Geçersiz UUID için 404 dönmeli', async () => {
      const response = await api()
        .post('/api/visits/invalid-id/resend');

      expect(response.statusCode).toBe(404);
      expect(visitService.resendInvitation).not.toHaveBeenCalled();
    });
  });
});
