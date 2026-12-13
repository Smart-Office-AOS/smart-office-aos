// #153 — KVKK ekranlarının boş ve hata durumları. Talep açma, karar ve ziyaretçi adına
// talep akışları Account.test.jsx'te.
import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

function signedIn(user, handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, user)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    if (request.path === '/emergencies/active') return json(200, { data: null })
    return handler(request)
  })
}

describe('KVKK ekranları › boş ve hata durumları', () => {
  it('çalışanın talebi yoksa boş durum ve yeni talep düğmesi görünür', async () => {
    signedIn(USERS.EMPLOYEE, (request) => {
      if (request.path === '/data-requests/me') return json(200, { data: [] })
      return undefined
    })
    renderApp('/portal/data-requests')
    expect(await screen.findByText('Henüz KVKK talebiniz yok')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /talep/i }).length).toBeGreaterThan(0)
  })

  it('çalışanın talepleri yüklenemezse hata ve tekrar dene gösterilir', async () => {
    let fail = true
    signedIn(USERS.EMPLOYEE, (request) => {
      if (request.path === '/data-requests/me') return fail ? json(500, { message: 'Sunucu hatası.' }) : json(200, { data: [] })
      return undefined
    })
    const { user } = renderApp('/portal/data-requests')
    const alert = await screen.findByRole('alert')
    fail = false
    await user.click(within(alert).getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByText('Henüz KVKK talebiniz yok')).toBeInTheDocument()
  })

  it('çalışanın talep listesi sınıra takılırsa uyarı görünür (#172)', async () => {
    const request = {
      id: 'r1', type: 'ACCESS', subjectType: 'EMPLOYEE', userId: USERS.EMPLOYEE.id, visitorId: null,
      subjectName: 'Örnek Çalışan', status: 'PENDING', description: 'Deneme', createdAt: '2026-12-01T09:00:00.000Z',
      dueAt: '2026-12-31T09:00:00.000Z', overdue: false,
    }
    signedIn(USERS.EMPLOYEE, (req) => {
      if (req.path === '/data-requests/me') return json(200, { data: [request], truncated: true, limit: 100 })
      return undefined
    })
    renderApp('/portal/data-requests')
    expect(await screen.findByText(/Liste 100 kayıtla sınırlı/)).toBeInTheDocument()
    expect(screen.getByText('Erişim talebi')).toBeInTheDocument()
  })

  it('yönetici ekranında bekleyen talep yoksa boş durum görünür', async () => {
    signedIn(USERS.ADMIN, (request) => {
      if (request.method === 'GET' && request.path.startsWith('/data-requests')) {
        return json(200, { data: [], meta: { page: 1, limit: 20, total: 0 } })
      }
      return undefined
    })
    renderApp('/admin/data-requests')
    expect(await screen.findByText('Bekleyen KVKK talebi yok')).toBeInTheDocument()
  })

  it('yönetici ekranında liste yüklenemezse hata gösterilir', async () => {
    signedIn(USERS.ADMIN, (request) => {
      if (request.method === 'GET' && request.path.startsWith('/data-requests')) return json(500, { message: 'Sunucu hatası.' })
      return undefined
    })
    renderApp('/admin/data-requests')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Tekrar dene' })).toBeInTheDocument()
  })
})
