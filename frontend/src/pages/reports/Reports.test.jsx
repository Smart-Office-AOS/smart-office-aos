// Hafta 6 — Genel bakış (#133), resepsiyon doluluk kartı (#133) ve Raporlar ekranı (#134)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'
import { istanbulToday } from '../../utils/requests'
import { addDays, presetRange } from './reportFormat'

const SECTIONS_BY_ROLE = {
  ADMIN: ['visits', 'attendance', 'parcels', 'reservations'],
  DEPT_MANAGER: ['visits', 'attendance'],
  RECEPTION: ['visits', 'parcels'],
}

const OCCUPANCY = {
  employeesInside: 7,
  visitorsInside: 3,
  total: 10,
  byDepartment: [
    { departmentId: 'd-1', name: 'Bilgi İşlem', employees: 5, visitors: 2 },
    { departmentId: 'd-2', name: 'Muhasebe', employees: 2, visitors: 1 },
  ],
  updatedAt: '2026-12-11T09:30:00.000Z',
}

function dates(from, to) {
  const list = []
  for (let day = from; day <= to; day = addDays(day, 1)) list.push(day)
  return list
}

function summaryFor(sections, from, to) {
  const days = dates(from, to)
  const kpis = {
    visits: {
      total: 14,
      walkIns: 3,
      checkedIn: 9,
      byStatus: { PLANNED: 2, CHECKED_IN: 1, CHECKED_OUT: 8, CANCELLED: 2, EXPIRED: 1 },
      averageDurationMinutes: 75,
      peakHours: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hour === 10 ? 4 : 0 })),
    },
    attendance: { employees: 6, presentDays: 20, totalWorkMinutes: 9000, averageWorkMinutes: 450, lateDays: 4, openRecords: 1 },
    parcels: { total: 5, byStatus: { WAITING: 2, DELIVERED: 3, RETURNED: 0, CANCELLED: 0 }, averageWaitMinutes: 90, waitingNow: 2 },
    reservations: {
      total: 8,
      byStatus: { ACTIVE: 6, CANCELLED: 1, AUTO_CANCELLED: 1 },
      checkedIn: 4,
      roomUtilization: { rate: 0.125, reservedMinutes: 750, capacityMinutes: 6000 },
    },
  }
  return {
    range: { from, to, days: days.length },
    departmentId: null,
    sections,
    ...Object.fromEntries(sections.map((section) => [section, kpis[section]])),
    daily: days.map((date, index) => ({ date, ...Object.fromEntries(sections.map((section) => [section, index + 1])) })),
  }
}

function reportsApi(role, { forbidden = false } = {}) {
  const state = { summaries: [], rows: [], exports: [], occupancy: 0 }
  mockApi((request) => {
    const [path, search = ''] = request.path.split('?')
    const params = Object.fromEntries(new URLSearchParams(search))
    if (request.method === 'GET' && path === '/reports/occupancy') {
      state.occupancy += 1
      return json(200, { data: OCCUPANCY })
    }
    if (request.method === 'GET' && path === '/reports/summary') {
      state.summaries.push(params)
      if (forbidden) return json(403, { success: false, code: 'FORBIDDEN', message: 'Bu işlem için yetkiniz yok.' })
      return json(200, { data: summaryFor(SECTIONS_BY_ROLE[role], params.from, params.to) })
    }
    const exportMatch = path.match(/^\/reports\/(\w+)\/export$/)
    if (request.method === 'GET' && exportMatch) {
      state.exports.push({ type: exportMatch[1], ...params })
      return new Response('x', { status: 200, headers: { 'Content-Type': 'application/octet-stream' } })
    }
    const rowsMatch = path.match(/^\/reports\/(\w+)$/)
    if (request.method === 'GET' && rowsMatch) {
      state.rows.push({ type: rowsMatch[1], ...params })
      const data =
        rowsMatch[1] === 'parcels'
          ? [{ id: 'p-1', date: params.from, arrivedAt: `${params.from}T07:00:00.000Z`, recipientName: 'Ayşe Örnek', department: 'Muhasebe', carrier: 'Örnek Kargo', status: 'WAITING', deliveredAt: null, waitMinutes: null }]
          : [{ id: 'v-1', date: params.from, scheduledStart: `${params.from}T07:00:00.000Z`, visitorName: 'Deniz Misafir', visitorCompany: 'Örnek AŞ', hostName: 'Örnek Çalışan', department: 'Bilgi İşlem', purpose: 'Toplantı', source: 'INVITATION', status: 'CHECKED_OUT', checkedInAt: `${params.from}T07:05:00.000Z`, checkedOutAt: `${params.from}T08:05:00.000Z`, durationMinutes: 60 }]
      return json(200, { data, pagination: { page: Number(params.page ?? 1), limit: Number(params.limit ?? 20), total: 1, totalPages: 1 }, truncated: false })
    }
    if (request.method === 'GET' && path === '/departments') {
      return json(200, { data: [{ id: 'd-1', name: 'Bilgi İşlem' }, { id: 'd-2', name: 'Muhasebe' }], pagination: { page: 1, limit: 100, total: 2, totalPages: 1 } })
    }
    if (request.method === 'GET' && path === '/reception/today') {
      return json(200, { data: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } })
    }
    return sessionResponse(request, USERS[role])
  })
  return state
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Genel bakış (#133)', () => {
  it('doluluk, bugünün sayıları ve son 7 günün grafiğini gösterir', async () => {
    const state = reportsApi('ADMIN')
    renderApp('/admin')

    const occupancy = await screen.findByRole('region', { name: 'Şu an binada' })
    await waitFor(() => expect(occupancy).toHaveTextContent('İçerideki çalışan7'))
    expect(occupancy).toHaveTextContent('İçerideki ziyaretçi3')
    expect(within(occupancy).getByRole('table')).toHaveTextContent('Bilgi İşlem52')

    const today = istanbulToday()
    const todayRegion = screen.getByRole('region', { name: 'Bugün' })
    await waitFor(() => expect(todayRegion).toHaveTextContent('Bugünkü ziyaret14'))
    expect(todayRegion).toHaveTextContent('Bekleyen kargo2')
    expect(todayRegion).toHaveTextContent('%12,5')
    expect(state.summaries).toContainEqual({ from: today, to: today })
    expect(state.summaries).toContainEqual({ from: addDays(today, -6), to: today })

    const chart = await screen.findByRole('figure', { name: 'Günlük ziyaret (planlanan gün)' })
    expect(within(chart).getAllByRole('button')).toHaveLength(7)
  })

  it('30 saniyede bir tazelenir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const state = reportsApi('ADMIN')
    renderApp('/admin')
    await screen.findByRole('region', { name: 'Şu an binada' })
    await waitFor(() => expect(state.occupancy).toBe(1))

    vi.advanceTimersByTime(30000)
    await waitFor(() => expect(state.occupancy).toBe(2))
  })
})

describe('Resepsiyon doluluk kartı (#133)', () => {
  it('bugünkü ziyaretler ekranının üstünde içerideki kişi sayılarını gösterir', async () => {
    reportsApi('RECEPTION')
    renderApp('/reception')
    const card = await screen.findByRole('region', { name: 'Anlık doluluk' })
    expect(card).toHaveTextContent('7 çalışan içeride')
    expect(card).toHaveTextContent('3 ziyaretçi içeride')
    expect(card).toHaveTextContent('10 toplam')
  })
})

describe('Raporlar ekranı (#134)', () => {
  it('yönetici tüm sekmeleri görür; sekme değişince sayılar ve satırlar değişir', async () => {
    const state = reportsApi('ADMIN')
    const { user } = renderApp('/admin/reports')

    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Ziyaret', 'Devam', 'Kargo', 'Rezervasyon'])
    const panel = screen.getByRole('tabpanel')
    expect(panel).toHaveTextContent('Ziyaret14')
    expect(await screen.findByRole('figure', { name: 'Yoğun saatler (giriş saatine göre)' })).toBeInTheDocument()
    expect(await screen.findByText('Deniz Misafir')).toBeInTheDocument()

    const range = presetRange('7d', istanbulToday())
    expect(state.summaries[0]).toEqual(range)
    expect(state.rows[0]).toMatchObject({ type: 'visits', ...range, page: '1', limit: '20' })

    await user.click(screen.getByRole('tab', { name: 'Kargo' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Şu an bekleyen2')
    expect(await screen.findByText('Ayşe Örnek')).toBeInTheDocument()
    expect(state.rows.at(-1)).toMatchObject({ type: 'parcels' })
  })

  it('aralık ve departman filtresi özete gider; ters aralıkta istek atılmaz', async () => {
    const state = reportsApi('ADMIN')
    const { user } = renderApp('/admin/reports')
    await screen.findAllByRole('tab')

    await user.selectOptions(screen.getByLabelText('Departman'), 'd-2')
    await waitFor(() => expect(state.summaries.at(-1)).toMatchObject({ departmentId: 'd-2' }))

    await user.selectOptions(screen.getByLabelText('Aralık'), 'custom')
    const count = state.summaries.length
    const from = screen.getByLabelText('Başlangıç')
    await user.clear(from)
    await user.type(from, '2099-01-01')
    expect(await screen.findByRole('alert')).toHaveTextContent('Başlangıç bitişten sonra olamaz.')
    expect(state.summaries.filter((query) => query.from === '2099-01-01')).toHaveLength(0)
    expect(state.summaries.length).toBeGreaterThanOrEqual(count)
  })

  it('Excel düğmesi dışa aktarma isteğini filtrelerle atar', async () => {
    const state = reportsApi('ADMIN')
    URL.createObjectURL = vi.fn(() => 'blob:rapor')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { user } = renderApp('/admin/reports')
    await screen.findByText('Deniz Misafir')

    await user.click(screen.getByRole('button', { name: 'Excel' }))
    await waitFor(() => expect(state.exports).toHaveLength(1))
    const range = presetRange('7d', istanbulToday())
    expect(state.exports[0]).toEqual({ type: 'visits', format: 'xlsx', ...range })
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(await screen.findByText('Excel dosyası indirildi.')).toBeInTheDocument()
    click.mockRestore()
  })

  it('departman yöneticisi yalnızca ziyaret ve devam sekmelerini görür, departman seçimi yoktur', async () => {
    reportsApi('DEPT_MANAGER')
    renderApp('/manager/reports')
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Ziyaret', 'Devam'])
    expect(screen.queryByLabelText('Departman')).not.toBeInTheDocument()
  })

  it('resepsiyon menüsünde Raporlar vardır; ziyaret ve kargo sekmelerini görür', async () => {
    reportsApi('RECEPTION')
    renderApp('/reception/reports')
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Ziyaret', 'Kargo'])
    const nav = screen.getAllByRole('navigation', { name: 'Ana menü' })[0]
    expect(within(nav).getByRole('link', { name: /Raporlar/ })).toHaveAttribute('href', '/reception/reports')
  })

  it('sunucu 403 dönerse yetkisiz durumunu gösterir', async () => {
    reportsApi('DEPT_MANAGER', { forbidden: true })
    renderApp('/manager/reports')
    expect(await screen.findByText('Bu sayfaya erişim yetkiniz yok')).toBeInTheDocument()
  })
})
