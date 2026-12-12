// #153 — Onay bekleyenler: ret gerekçesi zorunluluğu, düzeltme talebine karar, boş ve hata durumları.
// Onay yolu ve kendi talebini onaylayamama Hafta4Portal.test.jsx'te.
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

const leave = {
  id: 'l1',
  type: 'ANNUAL',
  startDate: '2026-12-21',
  endDate: '2026-12-23',
  days: 3,
  status: 'PENDING',
  createdAt: '2026-12-08T07:00:00.000Z',
  user: { id: 'u-1', firstName: 'Ayşe', lastName: 'Kişi', department: 'Bilgi İşlem' },
  canDecide: true,
}

const correction = {
  id: 'c1',
  status: 'PENDING',
  reason: 'Kart okuyucu çalışmadı',
  previousCheckInAt: '2026-12-09T06:40:00.000Z',
  previousCheckOutAt: null,
  requestedCheckInAt: '2026-12-09T06:40:00.000Z',
  requestedCheckOutAt: '2026-12-09T15:05:00.000Z',
  createdAt: '2026-12-09T16:00:00.000Z',
  requester: { id: 'u-2', firstName: 'Mehmet', lastName: 'Deneme', department: 'Bilgi İşlem' },
  canDecide: true,
}

function managerApi(handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, USERS.DEPT_MANAGER)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    return handler(request)
  })
}

describe('Onay bekleyenler › karar ve durumlar', () => {
  it('ret gerekçesi yazılmadan gönderilmez; gerekçeyle REJECTED gider', async () => {
    const decisions = []
    managerApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/leave-requests')) return json(200, { data: [leave] })
      if (request.method === 'GET' && request.path.startsWith('/attendance/corrections')) return json(200, { data: [] })
      if (request.method === 'POST' && request.path === '/leave-requests/l1/decision') {
        decisions.push(request.body)
        return json(200, { data: { ...leave, status: 'REJECTED', canDecide: false } })
      }
      return undefined
    })
    const { user } = renderApp('/manager/approvals')
    const panel = await screen.findByRole('tabpanel')
    await within(panel).findByText(/Ayşe Kişi/)

    await user.click(within(panel).getByRole('button', { name: 'Reddet' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reddet' }))
    expect(within(dialog).getByText('Reddederken kısa bir not yazın.')).toBeInTheDocument()
    expect(decisions).toEqual([])

    await user.type(within(dialog).getByLabelText(/Ret gerekçesi/), 'Proje teslim haftası')
    await user.click(within(dialog).getByRole('button', { name: 'Reddet' }))
    await waitFor(() => expect(decisions).toEqual([{ decision: 'REJECTED', note: 'Proje teslim haftası' }]))
  })

  it('devam düzeltmesi sekmesinde talep görünür ve onaylanır', async () => {
    const decisions = []
    managerApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/leave-requests')) return json(200, { data: [] })
      if (request.method === 'GET' && request.path.startsWith('/attendance/corrections')) return json(200, { data: [correction] })
      if (request.method === 'POST' && request.path.startsWith('/attendance/corrections/c1')) {
        decisions.push(request.body)
        return json(200, { data: { ...correction, status: 'APPROVED', canDecide: false } })
      }
      return undefined
    })
    const { user } = renderApp('/manager/approvals')
    expect(await screen.findByText('Bekleyen izin talebi yok')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Devam düzeltmesi/ }))
    const panel = screen.getByRole('tabpanel', { name: 'Düzeltme talepleri' })
    expect(await within(panel).findByText('Kart okuyucu çalışmadı')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Onayla' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Onayla' }))
    await waitFor(() => expect(decisions).toEqual([{ decision: 'APPROVED' }]))
  })

  it('liste yüklenemezse hata ve tekrar dene gösterilir; tekrar denemede liste gelir', async () => {
    let fail = true
    managerApi((request) => {
      if (request.method === 'GET' && request.path.startsWith('/leave-requests')) {
        return fail ? json(500, { message: 'Sunucu hatası.' }) : json(200, { data: [leave] })
      }
      if (request.method === 'GET' && request.path.startsWith('/attendance/corrections')) return json(200, { data: [] })
      return undefined
    })
    const { user } = renderApp('/manager/approvals')
    const alert = await screen.findByRole('alert')
    fail = false
    await user.click(within(alert).getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByText(/Ayşe Kişi/)).toBeInTheDocument()
  })
})
