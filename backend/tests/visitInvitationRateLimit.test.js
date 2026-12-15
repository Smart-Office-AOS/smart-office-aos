// Davet gönderimi koruması (güvenlik taraması M5): davet oluşturma ve yeniden gönderme
// kullanıcı başına 15 dakikalık tek sayaçla sınırlanır. Servis taklit edilir; sınır gerçek
// ara katmandan geçer.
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
const { INVITATION_RATE_LIMIT } = require('../src/config/visits');

const VISIT_ID = '55555555-5555-4555-8555-555555555555';
const VISIT = {
  visitorName: 'Örnek Ziyaretçi',
  visitorEmail: 'ziyaretci@ornek.test',
  hostId: '66666666-6666-4666-8666-666666666666',
  purpose: 'Toplantı',
  scheduledStart: '2030-12-01T10:00:00+03:00',
  scheduledEnd: '2030-12-01T11:00:00+03:00',
};

function bearer(userId) {
  const token = jwt.sign({ sub: userId, email: `${userId}@ornek.test`, roles: ['EMPLOYEE'] }, process.env.JWT_SECRET, {
    expiresIn: '15m',
  });
  return `Bearer ${token}`;
}

const create = (userId) => request(app).post('/api/visits').set('Authorization', bearer(userId)).send(VISIT);
const resend = (userId) => request(app).post(`/api/visits/${VISIT_ID}/resend`).set('Authorization', bearer(userId));

beforeEach(() => {
  visitService.createVisit.mockReset().mockResolvedValue({ id: VISIT_ID });
  visitService.resendInvitation.mockReset().mockResolvedValue({ id: VISIT_ID });
  visitService.listVisits.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
});

test('oluşturma ve yeniden gönderme aynı sayaçtadır; sınır aşılınca 429 RATE_LIMITED ve Retry-After döner', async () => {
  const userId = '81111111-1111-4111-8111-111111111111';
  const half = Math.floor(INVITATION_RATE_LIMIT / 2);

  for (let i = 0; i < half; i += 1) {
    expect((await create(userId)).status).toBe(201);
  }
  for (let i = half; i < INVITATION_RATE_LIMIT; i += 1) {
    expect((await resend(userId)).status).toBe(200);
  }

  for (const limited of [await create(userId), await resend(userId)]) {
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
    const retryAfter = Number(limited.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
  }
  expect(visitService.createVisit).toHaveBeenCalledTimes(half);
  expect(visitService.resendInvitation).toHaveBeenCalledTimes(INVITATION_RATE_LIMIT - half);

  // Sınır kullanıcıya özeldir ve yalnızca davet gönderimini kapsar.
  expect((await create('82222222-2222-4222-8222-222222222222')).status).toBe(201);
  expect((await request(app).get('/api/visits').set('Authorization', bearer(userId))).status).toBe(200);
});
