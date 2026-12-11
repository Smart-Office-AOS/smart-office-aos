// #145 — Yönetim › Acil durum ve Resepsiyon › Acil durum
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

afterEach(() => vi.unstubAllGlobals())

function person(overrides = {}) {
  return {
    id: 'p1',
    personType: 'EMPLOYEE',
    userId: 'u-ayse',
    name: 'Ayşe Yılmaz',
    department: 'İK',
    status: 'UNVERIFIED',
    markedAt: null,
    markedBy: null,
    changeCount: 0,
    ...overrides,
  }
}

function event(people = [person(), person({ id: 'p2', personType: 'VISITOR', visitId: 'v1', name: 'Mehmet Demir', company: 'Örnek Ltd.', hostName: 'Ayşe Yılmaz', department: 'İK' })]) {
  const counts = { total: people.length, UNVERIFIED: 0, CHECKED: 0, EVACUATED: 0 }
  people.forEach((item) => { counts[item.status] += 1 })
  return {
    id: 'e1',
    status: 'ACTIVE',
    note: 'Yangın tatbikatı',
    startedAt: '2026-12-11T07:00:00.000Z',
    startedBy: 'Sistem Yöneticisi',
    endedAt: null,
    endedBy: null,
    endNote: null,
    counts,
    people,
  }
}

function api(user, handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, user)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    return handler(request)
  })
}

const emptyHistory = json(200, { data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } })

describe('Acil durum ekranı', () => {
  it('sorumluluk reddi her zaman görünür; ADMIN onayla olayı başlatır', async () => {
    const started = []
    api(USERS.ADMIN, (request) => {
      if (request.path === '/emergencies/active') return json(200, { data: started.length ? event() : null })
      if (request.method === 'GET' && request.path.startsWith('/emergencies?')) return emptyHistory
      if (request.method === 'POST' && request.path === '/emergencies') {
        started.push(request.body)
        return json(201, { data: event() })
      }
      return undefined
    })
    const { user } = renderApp('/admin/emergency')

    expect(await screen.findByRole('note')).toHaveTextContent('fiziksel alarm, sensör ya da turnikeye bağlı değildir')
    await user.click(await screen.findByRole('button', { name: 'Acil durum başlat' }))
    const dialog = await screen.findByRole('dialog', { name: 'Acil durum başlatılsın mı?' })
    await user.type(within(dialog).getByLabelText('Not'), 'Yangın tatbikatı')
    await user.click(within(dialog).getByRole('button', { name: 'Acil durumu başlat' }))

    expect(await screen.findByRole('heading', { name: 'Acil durum sürüyor' })).toBeInTheDocument()
    expect(started[0]).toEqual({ note: 'Yangın tatbikatı' })
    expect(screen.getByText(/listede 2 kişi var/)).toBeInTheDocument()
    expect(screen.getByRole('note')).toBeInTheDocument()
  })

  it('kişi işaretlenir, arama ve durum filtresi çalışır', async () => {
    const marks = []
    let current = event()
    api(USERS.RECEPTION, (request) => {
      if (request.path === '/emergencies/active') return json(200, { data: current })
      if (request.method === 'PATCH' && request.path === '/emergencies/e1/people/p2') {
        marks.push(request.body)
        current = event([person(), person({ id: 'p2', personType: 'VISITOR', name: 'Mehmet Demir', company: 'Örnek Ltd.', hostName: 'Ayşe Yılmaz', status: 'EVACUATED', markedBy: 'Resepsiyon Görevlisi', markedAt: '2026-12-11T07:05:00.000Z' })])
        return json(200, { data: current })
      }
      return undefined
    })
    const { user } = renderApp('/reception/emergency')

    const group = await screen.findByRole('group', { name: 'Mehmet Demir için durum' })
    // Resepsiyon olayı sonlandıramaz, geçmişi görmez.
    expect(screen.queryByRole('button', { name: 'Olayı sonlandır' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Geçmiş olaylar' })).not.toBeInTheDocument()

    await user.click(within(group).getByRole('button', { name: 'Tahliye edildi' }))
    expect(marks).toEqual([{ status: 'EVACUATED' }])
    expect(await within(group).findByRole('button', { name: 'Tahliye edildi', pressed: true })).toBeInTheDocument()
    expect(screen.getByText(/Resepsiyon Görevlisi ·/)).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Kişi ara' }), 'örnek')
    expect(screen.queryByRole('group', { name: 'Ayşe Yılmaz için durum' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Mehmet Demir için durum' })).toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox', { name: 'Kişi ara' }))
    await user.click(screen.getByRole('button', { name: /Henüz doğrulanmadı/ }))
    expect(screen.getByRole('group', { name: 'Ayşe Yılmaz için durum' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Mehmet Demir için durum' })).not.toBeInTheDocument()
  })

  it('resepsiyon aktif olay yoksa boş durum görür', async () => {
    api(USERS.RECEPTION, (request) => (request.path === '/emergencies/active' ? json(200, { data: null }) : undefined))
    renderApp('/reception/emergency')
    expect(await screen.findByText('Aktif acil durum yok')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acil durum başlat' })).not.toBeInTheDocument()
  })

  it('ADMIN sonlandırırken doğrulanmayan kişi sayısı uyarısı görür', async () => {
    const ended = []
    api(USERS.ADMIN, (request) => {
      if (request.path === '/emergencies/active') return json(200, { data: ended.length ? null : event() })
      if (request.method === 'GET' && request.path.startsWith('/emergencies?')) return emptyHistory
      if (request.method === 'POST' && request.path === '/emergencies/e1/end') {
        ended.push(request.body)
        return json(200, { data: { ...event(), status: 'ENDED' } })
      }
      return undefined
    })
    const { user } = renderApp('/admin/emergency')

    await user.click(await screen.findByRole('button', { name: 'Olayı sonlandır' }))
    const dialog = await screen.findByRole('dialog', { name: 'Olay sonlandırılsın mı?' })
    expect(within(dialog).getByText(/Henüz doğrulanmamış 2 kişi var/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Olayı sonlandır' }))

    expect(await screen.findByText(/Acil durum sonlandırıldı/)).toBeInTheDocument()
    expect(ended).toHaveLength(1)
    expect(await screen.findByRole('button', { name: 'Acil durum başlat' })).toBeInTheDocument()
  })

  it('olay sürerken başka sayfada uyarı şeridi görünür', async () => {
    api(USERS.RECEPTION, (request) => {
      if (request.path === '/emergencies/active') return json(200, { data: event() })
      if (request.path.startsWith('/parcels')) return json(200, { data: [] })
      return undefined
    })
    renderApp('/reception/packages')
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('Acil durum sürüyor')
    expect(within(banner).getByRole('link', { name: 'Kişi listesini aç' })).toHaveAttribute('href', '/reception/emergency')
  })
})
