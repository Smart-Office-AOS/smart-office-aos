// #123 — Resepsiyon › Kargo ve Kişisel › Kargolarım
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

afterEach(() => vi.unstubAllGlobals())

function parcel(overrides = {}) {
  return {
    id: 'p1',
    carrier: 'Hızlı Kargo',
    trackingNumber: 'HK-1',
    description: 'Küçük paket',
    arrivedAt: '2026-12-21T07:05:00.000Z',
    status: 'WAITING',
    deliveredAt: null,
    deliveredToName: null,
    note: null,
    recipient: { id: 'u-ayse', firstName: 'Ayşe', lastName: 'Yılmaz', departmentName: 'İK' },
    ...overrides,
  }
}

function receptionApi(handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, USERS.RECEPTION)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    return handler(request)
  })
}

describe('Resepsiyon › Kargo', () => {
  it('bekleyen kargo yoksa boş durum gösterir', async () => {
    receptionApi((request) => (request.path.startsWith('/parcels') ? json(200, { data: [] }) : undefined))
    renderApp('/reception/packages')
    expect(await screen.findByText('Bekleyen kargo yok')).toBeInTheDocument()
  })

  it('alıcı seçilmeden kaydetmez; seçilince kargo kaydedilir', async () => {
    const created = []
    receptionApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/parcels')) return json(200, { data: [] })
      if (request.path.startsWith('/reception/hosts')) {
        return json(200, { data: { hosts: [{ id: 'u-ayse', firstName: 'Ayşe', lastName: 'Yılmaz', departmentName: 'İK' }] } })
      }
      if (request.method === 'POST' && request.path === '/parcels') {
        created.push(request.body)
        return json(201, { data: parcel() })
      }
      return undefined
    })
    const { user } = renderApp('/reception/packages')
    await user.click(await screen.findByRole('button', { name: 'Yeni kargo' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni kargo' })

    await user.click(within(dialog).getByRole('button', { name: 'Kargoyu kaydet' }))
    expect(within(dialog).getByText('Alıcıyı seçin.')).toBeInTheDocument()
    expect(created).toHaveLength(0)

    await user.type(within(dialog).getByRole('searchbox', { name: /^Alıcı/ }), 'Ay')
    await user.click(await within(dialog).findByRole('button', { name: /Ayşe Yılmaz/ }))
    await user.type(within(dialog).getByLabelText('Kargo firması'), 'Hızlı Kargo')
    await user.click(within(dialog).getByRole('button', { name: 'Kargoyu kaydet' }))

    expect(await screen.findByText(/Kargo kaydedildi; Ayşe Yılmaz bilgilendirildi/)).toBeInTheDocument()
    expect(created[0]).toMatchObject({ recipientId: 'u-ayse', carrier: 'Hızlı Kargo' })
    expect(created[0].arrivedAt).toMatch(/Z$/)
  })

  it('teslim modalı alıcı adıyla dolu gelir ve teslim alanı gönderir', async () => {
    const deliveries = []
    receptionApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/parcels')) return json(200, { data: [parcel()] })
      if (request.method === 'POST' && request.path === '/parcels/p1/deliver') {
        deliveries.push(request.body)
        return json(200, { data: parcel({ status: 'DELIVERED' }) })
      }
      return undefined
    })
    const { user } = renderApp('/reception/packages')
    const row = (await screen.findByText('Hızlı Kargo · HK-1')).closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Teslim et' }))

    const dialog = await screen.findByRole('dialog', { name: 'Kargoyu teslim et' })
    const name = within(dialog).getByLabelText(/Teslim alan kişi/)
    expect(name).toHaveValue('Ayşe Yılmaz')
    await user.clear(name)
    await user.type(name, 'Mehmet Demir')
    await user.click(within(dialog).getByRole('button', { name: 'Teslim et' }))

    expect(await screen.findByText('Kargo teslim edildi.')).toBeInTheDocument()
    expect(deliveries[0].deliveredToName).toBe('Mehmet Demir')
  })

  it('zaten teslim edilmiş kargoda sunucu hatası pencerede gösterilir', async () => {
    receptionApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/parcels')) return json(200, { data: [parcel()] })
      if (request.method === 'POST' && request.path === '/parcels/p1/return') {
        return json(409, { code: 'PARCEL_NOT_WAITING', message: 'Bu kargo artık beklemede değil; teslim, iade ya da iptal edilmiş.' })
      }
      return undefined
    })
    const { user } = renderApp('/reception/packages')
    const row = (await screen.findByText('Hızlı Kargo · HK-1')).closest('tr')
    await user.click(within(row).getByRole('button', { name: 'İade' }))
    const dialog = await screen.findByRole('dialog', { name: 'Kargo iade edilsin mi?' })
    await user.click(within(dialog).getByRole('button', { name: 'İade et' }))
    expect(await within(dialog).findByText(/artık beklemede değil/)).toBeInTheDocument()
  })
})

describe('Kişisel › Kargolarım', () => {
  it('bekleyen sayısını ve teslim bilgisini gösterir', async () => {
    mockApi((request) => {
      const session = sessionResponse(request, USERS.EMPLOYEE)
      if (session) return session
      if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
      if (request.path === '/parcels/me') {
        return json(200, {
          data: [
            parcel(),
            parcel({ id: 'p2', carrier: 'Yavaş Kargo', status: 'DELIVERED', deliveredAt: '2026-12-21T09:00:00.000Z', deliveredToName: 'Ayşe Yılmaz' }),
          ],
        })
      }
      return undefined
    })
    renderApp('/portal/packages')
    expect(await screen.findByText('Resepsiyonda sizi bekleyen 1 kargo var.')).toBeInTheDocument()
    expect(screen.getByText('Bekliyor')).toBeInTheDocument()
    expect(screen.getByText(/Teslim: .* · Ayşe Yılmaz/)).toBeInTheDocument()
  })
})
