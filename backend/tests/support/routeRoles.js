// Uç noktaların rol katmanındaki beklenen yetkileri (API sözleşmesi §21 ve rol-yetki matrisi).
// Yetki taraması (integration/routeAccess.int.test.js) bunu uygulamanın gerçek davranışıyla,
// OpenAPI testi (openapi.test.js) docs/api/openapi.yaml'daki x-roles alanıyla karşılaştırır (#150, #168).

// Oturum gerektirmeyen uç noktalar. Kiosk uç noktaları cihaz anahtarı ister (yoksa 401).
const PUBLIC = new Set([
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  'POST /api/auth/verify-email',
]);
const KIOSK = (route) => route.includes('/api/kiosk/') || route === 'GET /api/attendance/display-qr';

const ROLES = ['EMPLOYEE', 'DEPT_MANAGER', 'RECEPTION', 'ADMIN'];
const ALL = ['ADMIN', 'DEPT_MANAGER', 'EMPLOYEE', 'RECEPTION'];
const A = ['ADMIN'];
const AR = ['ADMIN', 'RECEPTION'];
const AM = ['ADMIN', 'DEPT_MANAGER'];
const ARM = ['ADMIN', 'DEPT_MANAGER', 'RECEPTION'];

// Rol katmanında hangi rollerin geçtiği (API sözleşmesi §20 yetki özeti ve rol-yetki matrisi).
// Kaynak sahipliği (başkasının kaydı) bunun üstüne servislerde ayrıca denetlenir ve
// ilgili modülün entegrasyon testinde kontrol edilir.
const EXPECTED = {
  'GET /api/users/me': ALL,
  'GET /api/users/admin': A,
  'GET /api/users': A,
  'GET /api/users/:id': A,
  'POST /api/users': A,
  'PATCH /api/users/:id': A,
  'PATCH /api/users/:id/status': A,
  'PUT /api/users/:id/roles': A,
  'POST /api/users/:id/resend-verification': A,
  'GET /api/departments': ALL,
  'GET /api/departments/:id': AM,
  'POST /api/departments': A,
  'PATCH /api/departments/:id': A,
  'PUT /api/departments/:id/manager': A,
  'GET /api/audit-logs': A,
  'POST /api/visits': ALL,
  'GET /api/visits': ALL,
  'GET /api/visits/:id': ALL,
  'POST /api/visits/:id/cancel': ALL,
  'POST /api/visits/:id/resend': ALL,
  'POST /api/reception/scan': AR,
  'POST /api/reception/manual': AR,
  'POST /api/reception/walk-ins': AR,
  'GET /api/reception/today': AR,
  'GET /api/reception/hosts': AR,
  'GET /api/notifications': ALL,
  'GET /api/notifications/unread-count': ALL,
  'POST /api/notifications/read-all': ALL,
  'POST /api/notifications/:id/read': ALL,
  'POST /api/attendance/scan': ALL,
  'GET /api/attendance/me': ALL,
  'GET /api/attendance': AM,
  'GET /api/attendance/reviews': AR,
  'GET /api/attendance/corrections/me': ALL,
  'GET /api/attendance/corrections': AM,
  'POST /api/attendance/corrections/:id/decision': AM,
  'POST /api/attendance/:id/review': AR,
  'POST /api/attendance/:id/corrections': ALL,
  'POST /api/leave-requests': ALL,
  'GET /api/leave-requests/me': ALL,
  'GET /api/leave-requests': AM,
  'POST /api/leave-requests/:id/decision': AM,
  'POST /api/leave-requests/:id/cancel': ALL,
  'POST /api/parcels': AR,
  'GET /api/parcels/me': ALL,
  'GET /api/parcels': AR,
  'POST /api/parcels/:id/deliver': AR,
  'POST /api/parcels/:id/return': AR,
  'POST /api/parcels/:id/cancel': AR,
  'GET /api/resources': ALL,
  'GET /api/resources/:id': ALL,
  'GET /api/resources/:id/availability': ALL,
  'POST /api/resources': A,
  'PATCH /api/resources/:id': A,
  'POST /api/reservations': ALL,
  'GET /api/reservations/calendar': ALL,
  'GET /api/reservations/me': ALL,
  'GET /api/reservations': A,
  'POST /api/reservations/:id/cancel': ALL,
  'POST /api/reservations/:id/check-in': ALL,
  'GET /api/reservations/:id/ics': ALL,
  'GET /api/reports/occupancy': ARM,
  'GET /api/reports/summary': ARM,
  'GET /api/reports/:type/export': ARM,
  'GET /api/reports/:type': ARM,
  'POST /api/emergencies': A,
  'GET /api/emergencies/active': AR,
  'GET /api/emergencies': A,
  'GET /api/emergencies/:id/report': A,
  'GET /api/emergencies/:id': AR,
  'PATCH /api/emergencies/:id/people/:personId': AR,
  'POST /api/emergencies/:id/end': A,
  'POST /api/data-requests': ALL,
  'GET /api/data-requests/me': ALL,
  'GET /api/data-requests/visitors': AR,
  'GET /api/data-requests': A,
  'GET /api/data-requests/:id/export': ALL,
  'GET /api/data-requests/:id': ALL,
  'POST /api/data-requests/:id/decide': A,
};

module.exports = { PUBLIC, KIOSK, ROLES, EXPECTED };
