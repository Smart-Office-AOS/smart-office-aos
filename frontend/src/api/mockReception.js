// Mock (sahte) resepsiyon API'si — yalnızca VITE_USE_MOCK=true iken yüklenir.
// Kurallar backend ile aynıdır: backend/src/services/visitService.js, qrTokenService.js
// Veriler bellekte tutulur; sayfa yenilenince başa döner.
//
// Denemek için QR kodları (QR tarama ekranına elle yazın):
//   GIRIS-1 … GIRIS-8   ilgili ziyaretin giriş kodu      CIKIS-1 … CIKIS-8   çıkış kodu
//   Aynı kodu ikinci kez okutmak            -> QR_USED (daha önce kullanıldı)
//   Giriş kodunu "Çıkış" türünde okutmak    -> QR_INVALID (tür eşleşmiyor)
//   Henüz giriş yapmamış kişinin çıkış kodu -> INVALID_STATE (geçersiz sıra)
//   SURESI-DOLMUS -> QR_EXPIRED · ERKEN -> QR_NOT_YET_VALID · IPTAL -> QR_REVOKED · başka her şey -> QR_INVALID

import { ApiError } from './client'
import { getMockSessionUser } from './auth'

function wait(ms = 300) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fail(status, message, code) {
  throw new ApiError(message, { status, code })
}

function requireReception() {
  const user = getMockSessionUser()
  if (!user) fail(401, 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.')
  if (!user.roles.some((role) => role === 'RECEPTION' || role === 'ADMIN')) {
    fail(403, 'Bu işlem için yetkiniz bulunmuyor.', 'FORBIDDEN')
  }
  return user
}

const HOSTS = [
  { id: 'mock-employee', firstName: 'Örnek', lastName: 'Çalışan', departmentName: 'Yazılım' },
  { id: 'mock-manager', firstName: 'Departman', lastName: 'Yöneticisi', departmentName: 'Yazılım' },
  { id: 'h-ayse', firstName: 'Ayşe', lastName: 'Yılmaz', departmentName: 'İnsan Kaynakları' },
  { id: 'h-mehmet', firstName: 'Mehmet', lastName: 'Kaya', departmentName: 'Muhasebe' },
  { id: 'h-zeynep', firstName: 'Zeynep', lastName: 'Demir', departmentName: 'Yazılım' },
  { id: 'h-can', firstName: 'Can', lastName: 'Şahin', departmentName: 'Muhasebe' },
]

function hostRef(host) {
  return { id: host.id, firstName: host.firstName, lastName: host.lastName, email: null }
}

// İstanbul'da bugünün verilen saati (UTC+3, yaz saati yok).
function todayAt(hour, minute = 0) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date())
  return new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+03:00`).toISOString()
}

let counter = 0
const visits = [
  ['Mehmet Kaya', 'Kaya Danışmanlık', 2, 9, 'PLANNED'],
  ['Zeynep Arslan', 'Arslan Tedarik', 0, 10, 'PLANNED'],
  ['Can Öztürk', null, 3, 10, 'CHECKED_IN'],
  ['Elif Çelik', 'Çelik Yazılım', 4, 11, 'PLANNED'],
  ['Burak Yıldız', null, 5, 9, 'CHECKED_OUT'],
  ['Selin Aydın', 'Aydın Hukuk', 0, 14, 'CANCELLED'],
  ['Deniz Koç', 'Koç Mimarlık', 1, 15, 'PLANNED'],
  ['İpek Kurt', 'Kurt Medya', 2, 16, 'CHECKED_IN'],
].map(([fullName, company, hostIndex, hour, status]) => {
  counter += 1
  const n = counter
  return {
    id: `today-${n}`,
    status,
    source: 'INVITED',
    purpose: 'Toplantı',
    scheduledStart: todayAt(hour),
    scheduledEnd: todayAt(hour + 1),
    checkedInAt: status === 'CHECKED_IN' || status === 'CHECKED_OUT' ? todayAt(hour, 5) : null,
    checkedOutAt: status === 'CHECKED_OUT' ? todayAt(hour, 50) : null,
    visitor: { id: `vis-${n}`, fullName, company, email: null, phone: null },
    host: hostRef(HOSTS[hostIndex]),
    // Kodların durumu: ACTIVE | USED | REVOKED
    codes: { [`GIRIS-${n}`]: 'CHECK_IN', [`CIKIS-${n}`]: 'CHECK_OUT' },
    used: new Set(status === 'CHECKED_IN' ? [`GIRIS-${n}`] : status === 'CHECKED_OUT' ? [`GIRIS-${n}`, `CIKIS-${n}`] : []),
  }
})

// İç alanlar (codes, used) yanıta girmez.
function publicVisit(visit) {
  const copy = { ...visit }
  delete copy.codes
  delete copy.used
  return copy
}

function includesText(value, term) {
  return (value || '').toLocaleLowerCase('tr-TR').includes(term.toLocaleLowerCase('tr-TR'))
}

export async function listTodayVisits({ search, status } = {}) {
  await wait()
  requireReception()
  const term = search?.trim()
  const items = visits
    .filter((visit) => !status || visit.status === status)
    .filter(
      (visit) =>
        !term ||
        includesText(visit.visitor.fullName, term) ||
        includesText(visit.visitor.company, term) ||
        includesText(visit.host.firstName, term) ||
        includesText(visit.host.lastName, term),
    )
    .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
  return { success: true, data: { visits: items.map(publicVisit) } }
}

const TRANSITIONS = {
  CHECK_IN: { from: 'PLANNED', to: 'CHECKED_IN', field: 'checkedInAt' },
  CHECK_OUT: { from: 'CHECKED_IN', to: 'CHECKED_OUT', field: 'checkedOutAt' },
}

function invalidState() {
  fail(409, 'Ziyaret mevcut durumundan bu işleme geçirilemez.', 'INVALID_STATE')
}

export async function scanQr({ qr, scanType }) {
  await wait()
  requireReception()
  const code = qr.trim().toUpperCase()
  if (code === 'SURESI-DOLMUS') fail(422, 'QR kodunun süresi dolmuş.', 'QR_EXPIRED')
  if (code === 'ERKEN') fail(422, 'QR kodu henüz geçerli değil.', 'QR_NOT_YET_VALID')
  if (code === 'IPTAL') fail(422, 'QR kodu iptal edilmiş.', 'QR_REVOKED')

  const visit = visits.find((item) => code in item.codes)
  if (!visit) fail(422, 'QR kodu geçersiz.', 'QR_INVALID')
  if (visit.codes[code] !== scanType) fail(422, 'QR kodu işlem türüyle eşleşmiyor.', 'QR_INVALID')
  if (visit.status === 'CANCELLED') fail(422, 'QR kodu iptal edilmiş.', 'QR_REVOKED')
  if (visit.used.has(code)) fail(409, 'QR kodu daha önce kullanılmış.', 'QR_USED')

  // Backend'de kod tüketme ve durum geçişi aynı işlemdedir: geçersiz sırada kod tüketilmez.
  const transition = TRANSITIONS[scanType]
  if (visit.status !== transition.from) invalidState()
  visit.used.add(code)
  visit.status = transition.to
  visit[transition.field] = new Date().toISOString()
  return { success: true, data: { visit: publicVisit(visit) } }
}

export async function manualAction({ visitId, action, reason }) {
  await wait()
  requireReception()
  if (typeof reason !== 'string' || reason.trim().length < 10) {
    fail(400, 'Manuel işlem gerekçesi en az 10 karakter olmalıdır.', 'MANUAL_REASON_REQUIRED')
  }
  const visit = visits.find((item) => item.id === visitId)
  if (!visit) fail(404, 'Ziyaret bulunamadı.', 'VISIT_NOT_FOUND')
  const transition = TRANSITIONS[action]
  if (visit.status !== transition.from) invalidState()
  visit.status = transition.to
  visit[transition.field] = new Date().toISOString()
  return { success: true, data: { visit: publicVisit(visit) } }
}

export async function createWalkIn(input) {
  await wait()
  requireReception()
  const host = HOSTS.find((item) => item.id === input.hostId)
  if (!host) fail(400, 'Aktif ev sahibi kullanıcı bulunamadı.', 'INVALID_HOST')
  counter += 1
  const now = new Date().toISOString()
  const visit = {
    id: `today-${counter}`,
    status: input.immediateCheckIn ? 'CHECKED_IN' : 'PLANNED',
    source: 'WALK_IN',
    purpose: input.purpose.trim(),
    scheduledStart: now,
    scheduledEnd: now,
    checkedInAt: input.immediateCheckIn ? now : null,
    checkedOutAt: null,
    visitor: {
      id: `vis-${counter}`,
      fullName: input.visitorName.trim(),
      company: input.visitorCompany || null,
      email: input.visitorEmail || null,
      phone: input.visitorPhone || null,
    },
    host: hostRef(host),
    codes: {},
    used: new Set(),
  }
  visits.push(visit)
  return { success: true, data: { visit: publicVisit(visit) } }
}

export async function searchHosts(search) {
  await wait(200)
  requireReception()
  const term = search?.trim()
  const hosts = HOSTS.filter((host) => !term || includesText(host.firstName, term) || includesText(host.lastName, term))
  return { success: true, data: { hosts: hosts.slice(0, 20) } }
}
