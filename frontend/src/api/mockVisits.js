// Mock (sahte) ziyaret API'si — yalnızca VITE_USE_MOCK=true iken yüklenir.
// Yanıt biçimleri ve kurallar backend ile aynıdır: backend/src/services/visitService.js
// Veriler bellekte tutulur; sayfa yenilenince başa döner.

import { ApiError } from './client'
import { getMockSessionUser } from './auth'

function wait(ms = 350) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fail(status, message) {
  throw new ApiError(message, { status })
}

let idCounter = 0
function newId(prefix) {
  idCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`
}

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function currentUser() {
  const user = getMockSessionUser()
  if (!user) fail(401, 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.')
  return user
}

function hostOf(user) {
  return { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, departmentId: null }
}

function makeVisit({ hostId, visitorName, visitorEmail, company = null, purpose, startOffset, durationHours = 1, status }) {
  const start = new Date(Date.now() + startOffset)
  start.setMinutes(0, 0, 0)
  const createdAt = new Date().toISOString()
  return {
    id: newId('visit'),
    hostId,
    purpose,
    scheduledStart: start.toISOString(),
    scheduledEnd: new Date(start.getTime() + durationHours * HOUR).toISOString(),
    source: 'INVITED',
    status,
    createdAt,
    visitor: { id: newId('visitor'), fullName: visitorName, email: visitorEmail, phone: null, company, createdAt },
    invitation: {
      id: newId('inv'),
      status: status === 'CANCELLED' ? 'CANCELLED' : status === 'EXPIRED' ? 'EXPIRED' : 'SENT',
      sentAt: createdAt,
      resendCount: 0,
      cancelledAt: status === 'CANCELLED' ? createdAt : null,
      createdAt,
    },
  }
}

// Örnek veriler giriş yapan kullanıcı için ilk istekte oluşturulur.
const visitsByHost = new Map()

function visitsFor(user) {
  if (!visitsByHost.has(user.id)) {
    const samples = [
      ['Mehmet Kaya', 'mehmet.kaya@ornek.com', 'Kaya Danışmanlık', 'Proje toplantısı', DAY, 'PLANNED'],
      ['Zeynep Demir', 'zeynep@tedarik.com', 'Demir Tedarik', 'Sözleşme görüşmesi', 2 * DAY, 'PLANNED'],
      ['Can Şahin', 'can.sahin@ornek.com', null, 'Mülakat', 3 * HOUR, 'PLANNED'],
      ['Elif Çelik', 'elif@celikyazilim.com', 'Çelik Yazılım', 'Demo sunumu', -2 * HOUR, 'CHECKED_IN'],
      ['Burak Yıldız', 'burak@ornek.com', null, 'Teknik destek', -DAY, 'CHECKED_OUT'],
      ['Selin Aydın', 'selin@aydin.com', 'Aydın Hukuk', 'Danışmanlık', -2 * DAY, 'CANCELLED'],
      ['Deniz Öztürk', 'deniz@ornek.com', null, 'Tanışma', -3 * DAY, 'EXPIRED'],
      ['Ayşe Arslan', 'ayse@arslan.com', 'Arslan Lojistik', 'Teslimat planı', 4 * DAY, 'PLANNED'],
      ['Mert Doğan', 'mert@ornek.com', null, 'Eğitim', -5 * DAY, 'CHECKED_OUT'],
      ['Ece Koç', 'ece@koc.com', 'Koç Mimarlık', 'Ofis turu', 6 * DAY, 'PLANNED'],
      ['Okan Yılmaz', 'okan@ornek.com', null, 'Bakım', -7 * DAY, 'CHECKED_OUT'],
      ['İpek Kurt', 'ipek@kurt.com', 'Kurt Medya', 'Röportaj', 8 * DAY, 'PLANNED'],
    ]
    visitsByHost.set(
      user.id,
      samples.map(([visitorName, visitorEmail, company, purpose, startOffset, status]) =>
        makeVisit({ hostId: user.id, visitorName, visitorEmail, company, purpose, startOffset, status }),
      ),
    )
  }
  return visitsByHost.get(user.id)
}

function withHost(visit, user) {
  return { ...visit, host: hostOf(user) }
}

function includesText(value, search) {
  return (value || '').toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR'))
}

export async function listVisits({ page = 1, limit = 20, search, status, from, to } = {}) {
  await wait()
  const user = currentUser()
  let items = [...visitsFor(user)]
  if (status) items = items.filter((visit) => visit.status === status)
  if (from) items = items.filter((visit) => visit.scheduledStart >= new Date(from).toISOString())
  if (to) items = items.filter((visit) => visit.scheduledStart <= new Date(to).toISOString())
  if (search) {
    items = items.filter(
      (visit) =>
        includesText(visit.visitor.fullName, search) ||
        includesText(visit.visitor.email, search) ||
        includesText(visit.purpose, search),
    )
  }
  items.sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart))
  const total = items.length
  const start = (page - 1) * limit
  return {
    data: items.slice(start, start + limit).map((visit) => withHost(visit, user)),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  }
}

export async function createVisit(input) {
  await wait()
  const user = currentUser()
  const start = new Date(input.scheduledStart)
  const end = new Date(input.scheduledEnd)
  const now = new Date()
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start <= now || end <= now || end <= start) {
    fail(400, 'Ziyaret tarihleri geçersiz veya geçmişte olamaz.')
  }
  const createdAt = now.toISOString()
  const visit = {
    id: newId('visit'),
    hostId: user.id,
    purpose: input.purpose.trim(),
    scheduledStart: start.toISOString(),
    scheduledEnd: end.toISOString(),
    source: 'INVITED',
    status: 'PLANNED',
    createdAt,
    visitor: {
      id: newId('visitor'),
      fullName: input.visitorName.trim(),
      email: input.visitorEmail.trim().toLowerCase(),
      phone: input.visitorPhone || null,
      company: input.visitorCompany || null,
      createdAt,
    },
    invitation: { id: newId('inv'), status: 'PENDING', sentAt: null, resendCount: 0, cancelledAt: null, createdAt },
  }
  visitsFor(user).push(visit)
  return { message: 'Ziyaret daveti başarıyla oluşturuldu.', data: withHost(visit, user) }
}

function findOwn(id) {
  const user = currentUser()
  const visit = visitsFor(user).find((item) => item.id === id)
  if (!visit) fail(404, 'Ziyaret bulunamadı.')
  return { user, visit }
}

export async function cancelVisit(id) {
  await wait()
  const { user, visit } = findOwn(id)
  if (visit.status !== 'PLANNED') fail(409, 'Yalnızca planlanmış ziyaretler iptal edilebilir.')
  visit.status = 'CANCELLED'
  visit.invitation = { ...visit.invitation, status: 'CANCELLED', cancelledAt: new Date().toISOString() }
  return { message: 'Ziyaret başarıyla iptal edildi.', data: withHost(visit, user) }
}

export async function resendInvitation(id) {
  await wait()
  const { visit } = findOwn(id)
  if (visit.status !== 'PLANNED') fail(409, 'Yalnızca planlanmış ziyaretlerin daveti yeniden gönderilebilir.')
  if (visit.invitation.status === 'CANCELLED') fail(409, 'İptal edilmiş davet yeniden gönderilemez.')
  visit.invitation = {
    ...visit.invitation,
    status: 'PENDING',
    sentAt: null,
    resendCount: visit.invitation.resendCount + 1,
  }
  return {
    message: 'Ziyaret daveti yeniden gönderim için kuyruğa alındı.',
    data: { visitId: visit.id, invitation: visit.invitation },
  }
}
