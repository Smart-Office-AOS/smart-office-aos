// #105 / #106 — Devamım (konum izni yok), Onay bekleyenler (kendi talebi kapalı), Bildirimler
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

afterEach(() => vi.unstubAllGlobals())

function record(overrides = {}) {
  return {
    id: 'r1',
    workDate: '2026-12-08',
    checkInAt: '2026-12-08T06:05:00.000Z',
    checkOutAt: null,
    checkInMethod: 'QR_LOCATION',
    reviewStatus: 'NOT_REQUIRED',
    workMinutes: null,
    isLate: false,
    pendingCorrection: false,
    ...overrides,
  }
}

describe('Devamım', () => {
  it('konum izni verilmezse kayıt location=null ile gider ve incelemeye düştüğü söylenir', async () => {
    const scans = []
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) },
    })
    mockApi((request) => {
      const session = sessionResponse(request, USERS.EMPLOYEE)
      if (session) return session
      if (request.path.startsWith('/attendance/me')) return json(200, { data: [], summary: { totalWorkMinutes: 0, lateDays: 0, openRecord: null } })
      if (request.path === '/attendance/corrections/me') return json(200, { data: [] })
      if (request.path === '/attendance/scan') {
        scans.push(request.body)
        return json(201, {
          data: { action: 'CHECK_IN', locationStatus: 'MISSING', needsReview: true, record: record({ checkInMethod: 'QR_ONLY', reviewStatus: 'PENDING' }) },
        })
      }
      return undefined
    })
    const { user } = renderApp('/portal/attendance')
    await user.click(await screen.findByRole('button', { name: 'Giriş için QR tara' }))
    await user.type(screen.getByLabelText('Devam QR kodu'), 'att1.k.1.imza')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))

    expect(await screen.findByText(/Giriş kaydedildi/)).toBeInTheDocument()
    expect(screen.getByText(/resepsiyon incelemesine gönderildi/)).toBeInTheDocument()
    expect(scans).toEqual([{ qr: 'att1.k.1.imza', location: null }])
  })
})

describe('Onay bekleyenler', () => {
  it('kendi talebinde ve canDecide=false iken düğmeler kapalı; onay notla gönderilir', async () => {
    const decisions = []
    const leave = (id, firstName, canDecide) => ({
      id,
      type: 'ANNUAL',
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      days: 3,
      status: 'PENDING',
      createdAt: '2026-12-08T07:00:00.000Z',
      user: { id: `u-${id}`, firstName, lastName: 'Kişi', department: 'Bilgi İşlem' },
      canDecide,
    })
    mockApi((request) => {
      const session = sessionResponse(request, USERS.DEPT_MANAGER)
      if (session) return session
      if (request.method === 'GET' && request.path.startsWith('/leave-requests')) {
        return json(200, { data: [leave('l1', 'Ayşe', true), leave('l2', 'Departman', false)] })
      }
      if (request.method === 'GET' && request.path.startsWith('/attendance/corrections')) return json(200, { data: [] })
      if (request.method === 'POST' && request.path === '/leave-requests/l1/decision') {
        decisions.push(request.body)
        return json(200, { data: { ...leave('l1', 'Ayşe', false), status: 'APPROVED' } })
      }
      if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
      return undefined
    })
    const { user } = renderApp('/manager/approvals')
    const panel = await screen.findByRole('tabpanel')
    await within(panel).findByText(/Ayşe/)
    const items = within(panel).getAllByRole('listitem')
    const own = items.find((item) => within(item).queryByText(/Departman Kişi/))
    const other = items.find((item) => within(item).queryByText(/Ayşe Kişi/))
    expect(within(own).getByRole('button', { name: 'Onayla' })).toBeDisabled()

    await user.click(within(other).getByRole('button', { name: 'Onayla' }))
    await user.type(screen.getByLabelText(/Not/), 'İyi tatiller')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Onayla' }))
    await waitFor(() => expect(decisions).toEqual([{ decision: 'APPROVED', note: 'İyi tatiller' }]))
  })
})

describe('Bildirimler', () => {
  it('tıklanan bildirim okundu işaretlenir ve bağlantısına gider', async () => {
    const read = []
    mockApi((request) => {
      const session = sessionResponse(request, USERS.EMPLOYEE)
      if (session) return session
      if (request.method === 'GET' && request.path === '/notifications/unread-count') return json(200, { data: { count: 1 } })
      if (request.method === 'GET' && request.path.startsWith('/notifications')) {
        return json(200, {
          data: [{ id: 'n1', type: 'LEAVE_DECIDED', title: 'İzin talebiniz onaylandı', body: '21 Ara – 23 Ara', link: '/portal/leave', readAt: null, createdAt: '2026-12-08T07:00:00.000Z' }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        })
      }
      if (request.method === 'POST' && request.path === '/notifications/n1/read') {
        read.push('n1')
        return json(200, { data: { id: 'n1' } })
      }
      if (request.path === '/leave-requests/me') return json(200, { data: [] })
      return undefined
    })
    const { user } = renderApp('/portal/notifications')
    expect(await screen.findByRole('link', { name: /1 okunmamış/ })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /İzin talebiniz onaylandı/ }))
    await waitFor(() => expect(read).toEqual(['n1']))
    expect(await screen.findByRole('heading', { name: 'İzin taleplerim' })).toBeInTheDocument()
  })
})
