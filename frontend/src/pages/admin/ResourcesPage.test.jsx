// #124 — Admin › Oda ve masalar
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

afterEach(() => vi.unstubAllGlobals())

const ROOM = {
  id: 'r1',
  name: 'Toplantı Odası 1',
  type: 'ROOM',
  capacity: 8,
  location: '1. kat',
  equipment: ['projeksiyon', 'beyaz tahta'],
  status: 'AVAILABLE',
}

function adminApi(handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, USERS.ADMIN)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    return handler(request)
  })
}

describe('Admin › Oda ve masalar', () => {
  it('menüde görünür ve listeyi gösterir', async () => {
    adminApi((request) => (request.path.startsWith('/resources') ? json(200, { data: [ROOM] }) : undefined))
    renderApp('/admin/resources')
    expect(await screen.findByText('Toplantı Odası 1')).toBeInTheDocument()
    expect(screen.getByText('projeksiyon, beyaz tahta')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Oda ve masalar/ }).length).toBeGreaterThan(0)
  })

  it('yeni kayıt: ekipman virgülle ayrılır; aynı ad hatası alanda gösterilir', async () => {
    const bodies = []
    adminApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/resources')) return json(200, { data: [] })
      if (request.method === 'POST' && request.path === '/resources') {
        bodies.push(request.body)
        if (bodies.length === 1) return json(409, { code: 'RESOURCE_NAME_TAKEN', message: 'Bu adla bir oda ya da masa zaten var.' })
        return json(201, { data: { ...ROOM, id: 'r2', name: request.body.name } })
      }
      return undefined
    })
    const { user } = renderApp('/admin/resources')
    await user.click((await screen.findAllByRole('button', { name: 'Yeni oda / masa' }))[0])
    const dialog = await screen.findByRole('dialog', { name: 'Yeni oda / masa' })
    await user.type(within(dialog).getByLabelText(/^Ad/), 'Masa B-1')
    await user.selectOptions(within(dialog).getByLabelText(/^Tür/), 'DESK')
    await user.type(within(dialog).getByLabelText(/^Ekipman/), 'monitör,  dock , ')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    expect(await within(dialog).findByText('Bu adla bir oda ya da masa zaten var.')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ name: 'Masa B-1', type: 'DESK', equipment: ['monitör', 'dock'], status: 'AVAILABLE' })

    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))
    expect(await screen.findByText('Masa B-1 eklendi.')).toBeInTheDocument()
  })

  it('bakıma alınca ileri tarihli rezervasyon sayısı uyarısı çıkar', async () => {
    adminApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/resources')) return json(200, { data: [ROOM] })
      if (request.method === 'PATCH' && request.path === '/resources/r1') {
        return json(200, { data: { ...ROOM, status: 'MAINTENANCE' }, meta: { upcomingReservations: 2 } })
      }
      return undefined
    })
    const { user } = renderApp('/admin/resources')
    await user.click(await screen.findByRole('button', { name: 'Toplantı Odası 1 düzenle' }))
    const dialog = await screen.findByRole('dialog', { name: 'Oda / masayı düzenle' })
    await user.selectOptions(within(dialog).getByLabelText(/^Durum/), 'MAINTENANCE')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))
    expect(await screen.findByText(/İleri tarihli 2 rezervasyon iptal edilmedi/)).toBeInTheDocument()
  })
})
