// #125 — Kişisel › Rezervasyon: takvim, oluşturma, çakışma mesajı, Rezervasyonlarım
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'
import { istanbulToday } from '../../utils/requests'

afterEach(() => vi.unstubAllGlobals())

const tomorrow = (() => {
  const value = new Date(`${istanbulToday()}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + 1)
  return value.toISOString().slice(0, 10)
})()

const at = (date, time) => new Date(`${date}T${time}:00+03:00`).toISOString()

function calendar(date, slots = []) {
  return {
    data: {
      date,
      resources: [
        { id: 'room-1', name: 'Toplantı Odası 1', type: 'ROOM', capacity: 8, location: '1. kat', equipment: ['projeksiyon'], status: 'AVAILABLE', slots },
        { id: 'room-2', name: 'Toplantı Odası 2', type: 'ROOM', capacity: 4, location: '2. kat', equipment: [], status: 'MAINTENANCE', slots: [] },
      ],
    },
  }
}

function employeeApi(handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, USERS.EMPLOYEE)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    return handler(request)
  })
}

describe('Rezervasyon › Takvim', () => {
  it('kaynakları, dolu saatleri ve bakımdaki odayı gösterir; filtre uygular', async () => {
    const requested = []
    employeeApi((request) => {
      if (request.path.startsWith('/reservations/calendar')) {
        requested.push(request.path)
        return json(200, calendar(istanbulToday(), [{ id: 's1', startAt: at(istanbulToday(), '10:00'), endAt: at(istanbulToday(), '11:00'), isMine: false }]))
      }
      return undefined
    })
    const { user } = renderApp('/portal/reservations')
    expect(await screen.findByText('Toplantı Odası 1')).toBeInTheDocument()
    expect(screen.getByText('Dolu: 10:00–11:00')).toBeInTheDocument()
    expect(screen.getByText('Bakımda')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Toplantı Odası 2 rezerve et' })).not.toBeInTheDocument()
    expect(requested[0]).toContain(`date=${istanbulToday()}`)
    expect(requested[0]).toContain('type=ROOM')

    await user.selectOptions(screen.getByLabelText('En az kapasite'), '6')
    expect(screen.queryByText('Toplantı Odası 2')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Masalar' }))
    expect(requested.at(-1)).toContain('type=DESK')
  })

  it('rezervasyon oluşturur; çakışmada mesaj gösterir ve takvimi yeniler', async () => {
    const bodies = []
    let calendarCalls = 0
    employeeApi((request) => {
      if (request.path.startsWith('/reservations/calendar')) {
        calendarCalls += 1
        const date = new URLSearchParams(request.path.split('?')[1]).get('date')
        return json(200, calendar(date))
      }
      if (request.method === 'POST' && request.path === '/reservations') {
        bodies.push(request.body)
        if (bodies.length === 1) {
          return json(409, { code: 'RESERVATION_CONFLICT', message: 'Seçtiğiniz saat aralığında bu oda/masa dolu. Başka bir saat ya da kaynak seçin.' })
        }
        return json(201, { data: { id: 'res-1' } })
      }
      return undefined
    })
    const { user } = renderApp('/portal/reservations')
    await screen.findByText('Toplantı Odası 1')
    await user.click(screen.getByRole('button', { name: 'Sonraki gün' }))
    await user.click(await screen.findByRole('button', { name: 'Toplantı Odası 1 rezerve et' }))

    const dialog = await screen.findByRole('dialog', { name: 'Yeni rezervasyon' })
    expect(within(dialog).getByLabelText(/^Tarih/)).toHaveValue(tomorrow)
    await user.type(within(dialog).getByLabelText(/^Konu/), 'Sprint planlama')
    const before = calendarCalls
    await user.click(within(dialog).getByRole('button', { name: 'Rezerve et' }))

    expect(await within(dialog).findByText(/bu oda\/masa dolu/)).toBeInTheDocument()
    expect(calendarCalls).toBeGreaterThan(before)
    expect(bodies[0]).toMatchObject({
      resourceId: 'room-1',
      startAt: at(tomorrow, '09:00'),
      endAt: at(tomorrow, '10:00'),
      title: 'Sprint planlama',
    })

    await user.click(within(dialog).getByRole('button', { name: 'Rezerve et' }))
    expect(await screen.findByText('Toplantı Odası 1 için rezervasyonunuz alındı.')).toBeInTheDocument()
  })

  it('ters saat aralığını göndermeden reddeder', async () => {
    const posts = []
    employeeApi((request) => {
      if (request.path.startsWith('/reservations/calendar')) return json(200, calendar(tomorrow))
      if (request.method === 'POST') posts.push(request.body)
      return undefined
    })
    const { user } = renderApp('/portal/reservations')
    await screen.findByText('Toplantı Odası 1')
    await user.click(screen.getByRole('button', { name: 'Sonraki gün' }))
    await user.click(await screen.findByRole('button', { name: 'Toplantı Odası 1 rezerve et' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni rezervasyon' })
    const end = within(dialog).getByLabelText(/^Bitiş/)
    await user.clear(end)
    await user.type(end, '08:00')
    await user.click(within(dialog).getByRole('button', { name: 'Rezerve et' }))
    expect(within(dialog).getByText('Bitiş başlangıçtan sonra olmalı.')).toBeInTheDocument()
    expect(posts).toHaveLength(0)
  })
})

describe('Rezervasyon › Rezervasyonlarım', () => {
  function mine(overrides = {}) {
    return {
      id: 'res-1',
      title: 'Müşteri görüşmesi',
      startAt: at(tomorrow, '10:00'),
      endAt: at(tomorrow, '11:00'),
      status: 'ACTIVE',
      checkedInAt: null,
      cancelReason: null,
      cancelledByOther: false,
      resource: { id: 'room-1', name: 'Toplantı Odası 1', type: 'ROOM', location: '1. kat' },
      ...overrides,
    }
  }

  it('yaklaşan rezervasyonu iptal eder; kullanım onayı henüz kapalı', async () => {
    const cancels = []
    employeeApi((request) => {
      if (request.path.startsWith('/reservations/calendar')) return json(200, calendar(istanbulToday()))
      if (request.path.startsWith('/reservations/me')) {
        return json(200, { data: cancels.length ? [] : [mine()] })
      }
      if (request.method === 'POST' && request.path === '/reservations/res-1/cancel') {
        cancels.push(request.body)
        return json(200, { data: mine({ status: 'CANCELLED' }) })
      }
      return undefined
    })
    const { user } = renderApp('/portal/reservations')
    await user.click(await screen.findByRole('tab', { name: 'Rezervasyonlarım' }))
    expect(await screen.findByText('Müşteri görüşmesi')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kullanım onayı' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'İptal et' }))
    const dialog = await screen.findByRole('dialog', { name: 'Rezervasyon iptal edilsin mi?' })
    await user.click(within(dialog).getByRole('button', { name: 'Rezervasyonu iptal et' }))
    expect(await screen.findByText('Rezervasyon iptal edildi.')).toBeInTheDocument()
    expect(await screen.findByText('Yaklaşan rezervasyonunuz yok')).toBeInTheDocument()
  })

  it('başlamak üzere olan rezervasyonda kullanım onayı verilir', async () => {
    const soon = mine({ startAt: new Date(Date.now() + 5 * 60000).toISOString(), endAt: new Date(Date.now() + 65 * 60000).toISOString() })
    const checkIns = []
    employeeApi((request) => {
      if (request.path.startsWith('/reservations/calendar')) return json(200, calendar(istanbulToday()))
      if (request.path.startsWith('/reservations/me')) return json(200, { data: [checkIns.length ? { ...soon, checkedInAt: new Date().toISOString() } : soon] })
      if (request.method === 'POST' && request.path === '/reservations/res-1/check-in') {
        checkIns.push(1)
        return json(200, { data: soon })
      }
      return undefined
    })
    const { user } = renderApp('/portal/reservations')
    await user.click(await screen.findByRole('tab', { name: 'Rezervasyonlarım' }))
    await user.click(await screen.findByRole('button', { name: 'Kullanım onayı' }))
    expect(await screen.findByText('Kullanım onayı verildi.')).toBeInTheDocument()
    expect(checkIns).toHaveLength(1)
  })
})
