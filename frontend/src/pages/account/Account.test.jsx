// #146 — Parolamı unuttum, yeni parola, e-posta doğrulama, girişte EMAIL_NOT_VERIFIED,
// Kullanıcılar › doğrulama durumu ve KVKK ekranları
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

afterEach(() => vi.unstubAllGlobals())

function publicApi(handler) {
  return mockApi((request) => sessionResponse(request, null) ?? handler(request))
}

function signedIn(user, handler) {
  return mockApi((request) => {
    const session = sessionResponse(request, user)
    if (session) return session
    if (request.path.startsWith('/notifications')) return json(200, { data: { count: 0 } })
    if (request.path === '/emergencies/active') return json(200, { data: null })
    return handler(request)
  })
}

describe('Parola sıfırlama ve e-posta doğrulama', () => {
  it('giriş ekranından parolamı unuttum sayfasına gidilir; her e-postada aynı mesaj gösterilir', async () => {
    const requests = []
    publicApi((request) => {
      if (request.path === '/auth/forgot-password') {
        requests.push(request.body)
        return json(200, { success: true, message: 'Bu e-posta adresi kayıtlıysa parola sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol edin.' })
      }
      return undefined
    })
    const { user } = renderApp('/login')
    await user.click(await screen.findByRole('link', { name: 'Parolamı unuttum' }))
    expect(await screen.findByRole('heading', { name: 'Parolamı unuttum' })).toBeInTheDocument()

    await user.type(screen.getByLabelText(/E-posta/), 'gecersiz')
    await user.click(screen.getByRole('button', { name: 'Sıfırlama bağlantısı gönder' }))
    expect(screen.getByText('Geçerli bir e-posta adresi girin.')).toBeInTheDocument()
    expect(requests).toHaveLength(0)

    await user.clear(screen.getByLabelText(/E-posta/))
    await user.type(screen.getByLabelText(/E-posta/), 'ayse@ornek.test')
    await user.click(screen.getByRole('button', { name: 'Sıfırlama bağlantısı gönder' }))
    expect(await screen.findByText(/kayıtlıysa parola sıfırlama bağlantısı gönderildi/)).toBeInTheDocument()
    expect(requests).toEqual([{ email: 'ayse@ornek.test' }])
  })

  it('yeni parola sayfası token\'ı adresten siler, parolaları doğrular ve kaydeder', async () => {
    const resets = []
    publicApi((request) => {
      if (request.path === '/auth/reset-password') {
        resets.push(request.body)
        return json(200, { success: true })
      }
      return undefined
    })
    const { user } = renderApp('/reset-password?token=abc_DEF-123')
    expect(await screen.findByRole('heading', { name: 'Yeni parola belirleyin' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(window.location.pathname).toBe('/reset-password')

    await user.type(screen.getByLabelText(/^Yeni parola \*/), 'YeniParola1')
    await user.type(screen.getByLabelText(/tekrar/), 'Farkli12345')
    await user.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(screen.getByText('Parolalar eşleşmiyor.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^Yeni parola \*/))
    await user.clear(screen.getByLabelText(/tekrar/))
    await user.type(screen.getByLabelText(/^Yeni parola \*/), 'YeniParola1')
    await user.type(screen.getByLabelText(/tekrar/), 'YeniParola1')
    await user.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(await screen.findByRole('heading', { name: 'Parolanız değiştirildi' })).toBeInTheDocument()
    expect(resets).toEqual([{ token: 'abc_DEF-123', password: 'YeniParola1' }])
  })

  it('geçersiz bağlantıda yeni bağlantı isteme düğmesi çıkar', async () => {
    publicApi((request) =>
      request.path === '/auth/reset-password'
        ? json(400, { success: false, code: 'TOKEN_INVALID', message: 'Bağlantı geçersiz ya da süresi dolmuş. Lütfen yeni bir bağlantı isteyin.' })
        : undefined,
    )
    const { user } = renderApp('/reset-password?token=eski')
    await user.type(await screen.findByLabelText(/^Yeni parola \*/), 'YeniParola1')
    await user.type(screen.getByLabelText(/tekrar/), 'YeniParola1')
    await user.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
    expect(await screen.findByText(/Bağlantı geçersiz ya da süresi dolmuş/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Yeni bağlantı iste' })).toHaveAttribute('href', '/forgot-password')
  })

  it('doğrulama sayfası bağlantıyı bir kez gönderir ve sonucu gösterir', async () => {
    const calls = []
    publicApi((request) => {
      if (request.path === '/auth/verify-email') {
        calls.push(request.body)
        return json(200, { success: true, message: 'E-posta adresiniz doğrulandı. Artık giriş yapabilirsiniz.' })
      }
      return undefined
    })
    renderApp('/verify-email?token=dogrula-1')
    expect(await screen.findByText(/E-posta adresiniz doğrulandı/)).toBeInTheDocument()
    expect(calls).toEqual([{ token: 'dogrula-1' }])
    expect(window.location.search).toBe('')
  })

  it('doğrulanmamış hesap girişte açıklayıcı mesaj alır', async () => {
    publicApi((request) =>
      request.path === '/auth/login'
        ? json(403, { success: false, code: 'EMAIL_NOT_VERIFIED', message: 'E-posta adresiniz doğrulanmamış. Size gönderilen doğrulama bağlantısını açın ya da yöneticinizden yeni bağlantı isteyin.' })
        : undefined,
    )
    const { user } = renderApp('/login')
    await user.type(await screen.findByLabelText(/E-posta/), 'yeni@smartoffice.test')
    await user.type(screen.getByLabelText(/^Şifre \*/), 'Parola123!')
    await user.click(screen.getByRole('button', { name: /Giriş yap/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('E-posta adresiniz doğrulanmamış')
  })
})

describe('Kullanıcılar › e-posta doğrulama durumu', () => {
  it('doğrulanmamış kullanıcıda rozet ve yeniden gönderme eylemi görünür', async () => {
    const resent = []
    signedIn(USERS.ADMIN, (request) => {
      if (request.method === 'GET' && request.path.startsWith('/users?')) {
        return json(200, {
          data: [
            { id: 'u1', email: 'yeni@smartoffice.test', firstName: 'Yeni', lastName: 'Kişi', status: 'ACTIVE', roles: ['EMPLOYEE'], department: null, emailVerifiedAt: null },
            { id: 'u2', email: 'eski@smartoffice.test', firstName: 'Eski', lastName: 'Kişi', status: 'ACTIVE', roles: ['EMPLOYEE'], department: null, emailVerifiedAt: '2026-01-01T00:00:00.000Z' },
          ],
          pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
        })
      }
      if (request.method === 'POST' && request.path === '/users/u1/resend-verification') {
        resent.push(request.path)
        return json(200, { success: true })
      }
      return undefined
    })
    const { user } = renderApp('/admin/users')
    expect(await screen.findByText('E-posta doğrulanmadı')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Doğrulama gönder' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Doğrulama gönder' }))
    expect(await screen.findByText(/Yeni Kişi için yeni doğrulama bağlantısı gönderildi/)).toBeInTheDocument()
    expect(resent).toHaveLength(1)
  })
})

describe('KVKK talepleri', () => {
  const pending = {
    id: 'r1', type: 'ERASURE', subjectType: 'VISITOR', userId: null, visitorId: 'v1', subjectName: 'Deneme Ziyaretçi',
    subjectCompany: 'Örnek Ltd.', description: 'Verilerimin silinmesini istiyorum.', status: 'PENDING',
    dueAt: '2027-01-10T10:00:00.000Z', overdue: true, createdBy: 'Resepsiyon Görevlisi', createdAt: '2026-12-11T10:00:00.000Z',
    decidedBy: null, decidedAt: null, decisionNote: null,
  }

  it('çalışan talep açar; onaylanmış erişim talebinde indirme düğmesi görünür', async () => {
    const created = []
    const approved = { ...pending, id: 'r2', type: 'ACCESS', subjectType: 'EMPLOYEE', userId: USERS.EMPLOYEE.id, visitorId: null, subjectName: 'Örnek Çalışan', status: 'APPROVED', overdue: false }
    signedIn(USERS.EMPLOYEE, (request) => {
      if (request.method === 'GET' && request.path === '/data-requests/me') return json(200, { data: created.length ? [approved] : [] })
      if (request.method === 'POST' && request.path === '/data-requests') {
        created.push(request.body)
        return json(201, { data: approved })
      }
      return undefined
    })
    const { user } = renderApp('/portal/data-requests')
    expect(await screen.findByText('Henüz KVKK talebiniz yok')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yeni talep' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni KVKK talebi' })
    await user.click(within(dialog).getByRole('button', { name: 'Talebi gönder' }))
    expect(within(dialog).getByText(/en az 10 karakter/)).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/Açıklama/), 'Verilerimin kopyasını istiyorum.')
    await user.click(within(dialog).getByRole('button', { name: 'Talebi gönder' }))

    expect(await screen.findByRole('button', { name: /Verilerimi indir/ })).toBeInTheDocument()
    expect(created).toEqual([{ type: 'ACCESS', description: 'Verilerimin kopyasını istiyorum.' }])
  })

  it('yönetici geciken talebi görür; ret için not ister, silme onayını kaydeder', async () => {
    const decisions = []
    signedIn(USERS.ADMIN, (request) => {
      if (request.method === 'GET' && request.path.startsWith('/data-requests?')) {
        return json(200, { data: decisions.length ? [] : [pending], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }, overdue: decisions.length ? 0 : 1 })
      }
      if (request.method === 'POST' && request.path === '/data-requests/r1/decide') {
        decisions.push(request.body)
        return json(200, { data: { ...pending, status: 'APPROVED', export: null } })
      }
      return undefined
    })
    const { user } = renderApp('/admin/data-requests')
    expect(await screen.findByText(/Son karar tarihi geçmiş 1 talep var/)).toBeInTheDocument()
    expect(screen.getByText('Gecikti')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Karar ver' }))
    const dialog = await screen.findByRole('dialog', { name: 'Silme talebi' })
    expect(within(dialog).getByText(/anonimleştirilir/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Reddet' }))
    expect(within(dialog).getByText('Ret için gerekçe yazın.')).toBeInTheDocument()
    expect(decisions).toHaveLength(0)

    await user.click(within(dialog).getByRole('button', { name: 'Onayla' }))
    expect(await screen.findByText(/Talep onaylandı/)).toBeInTheDocument()
    expect(decisions).toEqual([{ decision: 'APPROVED' }])
  })

  it('resepsiyon ziyaretçiyi arar ve onun adına talep açar', async () => {
    const created = []
    signedIn(USERS.RECEPTION, (request) => {
      if (request.path.startsWith('/data-requests/visitors')) {
        return json(200, { data: [{ id: 'v1', fullName: 'Deneme Ziyaretçi', company: 'Örnek Ltd.', email: 'd***@ornek.test', lastVisitAt: null }] })
      }
      if (request.method === 'GET' && request.path === '/data-requests/me') return json(200, { data: created.length ? [pending] : [] })
      if (request.method === 'POST' && request.path === '/data-requests') {
        created.push(request.body)
        return json(201, { data: pending })
      }
      return undefined
    })
    const { user } = renderApp('/reception/data-requests')
    expect(await screen.findByText('Aramak için en az 2 karakter yazın.')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Ziyaretçi ara' }), 'deneme')
    await user.click(await screen.findByRole('button', { name: 'Talep aç' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ziyaretçi adına KVKK talebi' })
    await user.selectOptions(within(dialog).getByLabelText(/Talep türü/), 'ERASURE')
    await user.type(within(dialog).getByLabelText(/Açıklama/), 'Ziyaretçi verilerinin silinmesini istiyor.')
    await user.click(within(dialog).getByRole('button', { name: 'Talebi gönder' }))

    expect(await screen.findByText('Talep yöneticiye gönderildi.')).toBeInTheDocument()
    expect(created).toEqual([{ type: 'ERASURE', description: 'Ziyaretçi verilerinin silinmesini istiyor.', subjectType: 'VISITOR', visitorId: 'v1' }])
  })
})
