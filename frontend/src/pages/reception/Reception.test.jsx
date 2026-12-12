// #66 — Resepsiyon: QR tarama (7 sonuç durumu), manuel işlem, bugünkü ziyaretler, davetsiz kayıt, yetki
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

const HOST = { id: 'u-host', firstName: 'Ayşe', lastName: 'Yılmaz', email: 'ayse@smartoffice.test' }

function visit(id, fullName, status, extra = {}) {
  return {
    id,
    status,
    source: 'INVITED',
    purpose: 'Toplantı',
    scheduledStart: '2030-01-15T07:00:00.000Z',
    scheduledEnd: '2030-01-15T08:00:00.000Z',
    visitor: { id: `v-${id}`, fullName, company: 'Kaya A.Ş.', email: null, phone: null },
    host: HOST,
    ...extra,
  }
}

// scan(body) -> Response: tarama yanıtını testin belirlemesi için
function receptionApi({ user = USERS.RECEPTION, scan } = {}) {
  const state = {
    visits: [
      visit('w1', 'Mehmet Kaya', 'PLANNED'),
      visit('i1', 'Elif Çelik', 'CHECKED_IN'),
      visit('l1', 'Burak Yıldız', 'CHECKED_OUT'),
    ],
    todayQueries: [],
    scans: [],
    manual: [],
    walkIns: [],
  }
  mockApi((request) => {
    if (request.method === 'GET' && request.path.startsWith('/reception/today')) {
      const params = new URLSearchParams(request.path.split('?')[1] ?? '')
      state.todayQueries.push(Object.fromEntries(params))
      const status = params.get('status')
      const visits = state.visits.filter((item) => !status || item.status === status)
      return json(200, { success: true, data: { visits } })
    }
    if (request.method === 'POST' && request.path === '/reception/scan') {
      state.scans.push(request.body)
      return scan
        ? scan(request.body)
        : json(200, { success: true, data: { visit: { ...state.visits[0], status: 'CHECKED_IN' } } })
    }
    if (request.method === 'POST' && request.path === '/reception/manual') {
      state.manual.push(request.body)
      const target = state.visits.find((item) => item.id === request.body.visitId)
      return json(200, { success: true, data: { visit: { ...target, status: 'CHECKED_IN' } } })
    }
    if (request.method === 'GET' && request.path.startsWith('/reception/hosts')) {
      return json(200, { success: true, data: { hosts: [{ id: HOST.id, firstName: 'Ayşe', lastName: 'Yılmaz', departmentName: 'İK' }] } })
    }
    if (request.method === 'POST' && request.path === '/reception/walk-ins') {
      state.walkIns.push(request.body)
      return json(201, {
        success: true,
        data: { visit: visit('new', request.body.visitorName, request.body.immediateCheckIn ? 'CHECKED_IN' : 'PLANNED') },
      })
    }
    return sessionResponse(request, user)
  })
  return state
}

async function scanCode(user, code, type = 'Giriş') {
  await user.click(await screen.findByRole('radio', { name: type }))
  const input = screen.getByLabelText('QR kodu')
  await user.clear(input)
  await user.type(input, `${code}{Enter}`)
}

describe('QR tarama: 7 sonuç durumu', () => {
  it('başarılı: ziyaretçi, şirket, ev sahibi ve "Giriş kaydedildi"; Manuel işlem yok', async () => {
    const state = receptionApi()
    const { user } = renderApp('/reception/scan')

    await scanCode(user, 'aos1.token.secret')

    expect(await screen.findByText('Giriş kaydedildi')).toBeInTheDocument()
    expect(screen.getByText(/Mehmet Kaya/)).toBeInTheDocument()
    expect(screen.getByText(/Kaya A\.Ş\./)).toBeInTheDocument()
    expect(screen.getByText(/Ev sahibi: Ayşe Yılmaz/)).toBeInTheDocument()
    // Yalnızca sayfa başlığındaki genel buton var; sonuç panelinde Manuel işlem önerilmez.
    expect(screen.getAllByRole('button', { name: 'Manuel işlem' })).toHaveLength(1)
    expect(state.scans).toEqual([{ qr: 'aos1.token.secret', scanType: 'CHECK_IN' }])
  })

  it.each([
    ['QR_EXPIRED', 422, 'QR kodunun süresi dolmuş'],
    ['QR_NOT_YET_VALID', 422, 'QR kodu henüz geçerli değil'],
    ['QR_REVOKED', 422, 'QR kodu iptal edilmiş'],
    ['QR_USED', 409, 'QR kodu daha önce kullanılmış'],
    ['QR_INVALID', 422, 'Geçersiz QR kodu'],
    ['INVALID_STATE', 409, 'Geçersiz sıra'],
  ])('%s: kendi başlığı, "Ne yapmalı?" ve Manuel işlem butonu', async (code, status, title) => {
    // Sunucu mesajı bilerek aynı: eşleme mesaja göre değil code alanına göre yapılmalı.
    receptionApi({ scan: () => json(status, { success: false, message: 'Hata.', code }) })
    const { user } = renderApp('/reception/scan')

    await scanCode(user, 'aos1.bad', 'Çıkış')

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(title)).toBeInTheDocument()
    expect(within(alert).getByText('Ne yapmalı?')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: 'Manuel işlem' })).toBeInTheDocument()
  })

  it('bilinmeyen hata (ör. ağ) ret sayılmaz, Manuel işlem önerilmez', async () => {
    receptionApi({ scan: () => new TypeError('Failed to fetch') })
    const { user } = renderApp('/reception/scan')

    await scanCode(user, 'aos1.x')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Tarama tamamlanamadı')
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument()
  })

  it('boş kodla gönderilmez', async () => {
    const state = receptionApi()
    const { user } = renderApp('/reception/scan')

    await user.click(await screen.findByRole('button', { name: 'Giriş kaydet' }))

    expect(screen.getByText('QR kodunu okutun ya da elle yazın.')).toBeInTheDocument()
    expect(state.scans).toHaveLength(0)
  })
})

describe('Bugünkü ziyaretler › davetsiz kayıt', () => {
  // #155: davetsiz kaydın QR kodu yok; Giriş düğmesi QR penceresi yerine manuel işlemi açar.
  it('davetsiz kayıtta Giriş doğrudan Manuel işlem penceresini açar', async () => {
    const state = receptionApi()
    state.visits.push(visit('k1', 'Kiosk Misafir', 'PLANNED', { source: 'WALK_IN' }))
    const { user } = renderApp('/reception')

    await user.click(await screen.findByRole('button', { name: 'Kiosk Misafir için giriş' }))
    const manual = await screen.findByRole('dialog', { name: 'Manuel işlem' })
    expect(within(manual).getByText(/Kiosk Misafir/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Giriş: Kiosk Misafir' })).not.toBeInTheDocument()
  })
})

describe('Manuel işlem', () => {
  async function openFromRejection() {
    const state = receptionApi({ scan: () => json(422, { message: 'x', code: 'QR_EXPIRED' }) })
    const { user } = renderApp('/reception/scan')
    await scanCode(user, 'aos1.old')
    await user.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Manuel işlem' }))
    const dialog = await screen.findByRole('dialog', { name: 'Manuel işlem' })
    return { state, user, dialog }
  }

  it('gerekçesiz, kısa gerekçeyle ya da kimlik onayı olmadan gönderilemez', async () => {
    const { state, user, dialog } = await openFromRejection()
    await waitFor(() => expect(within(dialog).getByRole('option', { name: /Mehmet Kaya/ })).toBeInTheDocument())
    await user.selectOptions(within(dialog).getByLabelText(/^Ziyaret/), within(dialog).getByRole('option', { name: /Mehmet Kaya/ }))

    await user.click(within(dialog).getByRole('button', { name: 'Giriş kaydet' }))
    expect(within(dialog).getByText('Gerekçe en az 10 karakter olmalıdır.')).toBeInTheDocument()
    expect(within(dialog).getByText('Kimlik kontrolünü yaptığınızı onaylayın.')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText(/^Gerekçe/), 'Kısa')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Kimlik kontrolü yapıldı' }))
    await user.click(within(dialog).getByRole('button', { name: 'Giriş kaydet' }))
    expect(within(dialog).getByText('Gerekçe en az 10 karakter olmalıdır.')).toBeInTheDocument()

    expect(within(dialog).getByText('Bu işlem denetim kaydına yazılır.')).toBeInTheDocument()
    expect(state.manual).toHaveLength(0)
  })

  it('geçerli gerekçe ve onayla istek gider; seçim listesinde yalnızca uygun ziyaretler var', async () => {
    const { state, user, dialog } = await openFromRejection()
    const select = within(dialog).getByLabelText(/^Ziyaret/)
    await waitFor(() => expect(within(select).getByRole('option', { name: /Mehmet Kaya/ })).toBeInTheDocument())
    // Giriş için yalnızca Planlandı olanlar listelenir
    expect(within(select).queryByRole('option', { name: /Elif Çelik/ })).not.toBeInTheDocument()

    await user.selectOptions(select, within(select).getByRole('option', { name: /Mehmet Kaya/ }))
    await user.type(within(dialog).getByLabelText(/^Gerekçe/), 'QR süresi dolmuş, kimlik kontrol edildi.')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Kimlik kontrolü yapıldı' }))
    await user.click(within(dialog).getByRole('button', { name: 'Giriş kaydet' }))

    expect(await screen.findByText('Mehmet Kaya: giriş manuel olarak kaydedildi.')).toBeInTheDocument()
    expect(state.manual).toEqual([
      { visitId: 'w1', action: 'CHECK_IN', reason: 'QR süresi dolmuş, kimlik kontrol edildi.' },
    ])
  })
})

describe('Bugünkü ziyaretler', () => {
  it('sekmeler status olarak istenir; Giriş yalnızca bekleyende, Çıkış yalnızca içeridekinde', async () => {
    const state = receptionApi()
    const { user } = renderApp('/reception')

    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row')
    const row = (name) => rows.find((item) => item.textContent.includes(name))
    expect(within(row('Mehmet Kaya')).getByRole('button', { name: 'Mehmet Kaya için giriş' })).toBeInTheDocument()
    expect(within(row('Elif Çelik')).getByRole('button', { name: 'Elif Çelik için çıkış' })).toBeInTheDocument()
    expect(within(row('Burak Yıldız')).queryAllByRole('button')).toHaveLength(0)

    await user.click(screen.getByRole('tab', { name: 'İçeridekiler' }))
    await waitFor(() => expect(state.todayQueries.at(-1)).toEqual({ status: 'CHECKED_IN' }))
    await waitFor(() => expect(screen.queryByText('Mehmet Kaya')).not.toBeInTheDocument())
  })

  it('hızlı Giriş QR penceresini açar; ret olursa aynı ziyaret için Manuel işleme geçer', async () => {
    receptionApi({ scan: () => json(409, { message: 'x', code: 'QR_USED' }) })
    const { user } = renderApp('/reception')

    await user.click(await screen.findByRole('button', { name: 'Mehmet Kaya için giriş' }))
    const scanDialog = await screen.findByRole('dialog', { name: 'Giriş: Mehmet Kaya' })
    expect(within(scanDialog).getByRole('radio', { name: 'Giriş' })).toBeChecked()

    await user.type(within(scanDialog).getByLabelText('QR kodu'), 'aos1.used{Enter}')
    await user.click(within(await within(scanDialog).findByRole('alert')).getByRole('button', { name: 'Manuel işlem' }))

    const manual = await screen.findByRole('dialog', { name: 'Manuel işlem' })
    expect(within(manual).getByText(/Mehmet Kaya \(Kaya A\.Ş\.\)/)).toBeInTheDocument()
    expect(within(manual).queryByRole('combobox')).not.toBeInTheDocument() // ziyaret önceden seçili
  })
})

describe('Davetsiz kayıt', () => {
  it('ev sahibi seçilmeden kaydedilmez; seçilince boş isteğe bağlı alanlar gönderilmez', async () => {
    const state = receptionApi()
    const { user } = renderApp('/reception/walk-ins')

    await user.type(await screen.findByLabelText(/^Ad soyad/), 'Okan Demir')
    await user.type(screen.getByLabelText(/^Ziyaret amacı/), 'Teslimat')
    await user.click(screen.getByRole('button', { name: 'Kaydet ve giriş yap' }))
    expect(screen.getByText('Ev sahibi çalışanı seçin.')).toBeInTheDocument()
    expect(state.walkIns).toHaveLength(0)

    await user.type(screen.getByRole('searchbox', { name: /^Ev sahibi/ }), 'Ay')
    await user.click(await screen.findByRole('button', { name: /Ayşe Yılmaz/ }))
    await user.click(screen.getByRole('button', { name: 'Kaydet ve giriş yap' }))

    expect(await screen.findByText('Okan Demir kaydedildi ve girişi yapıldı.')).toBeInTheDocument()
    expect(state.walkIns).toEqual([
      { visitorName: 'Okan Demir', hostId: HOST.id, purpose: 'Teslimat', immediateCheckIn: true },
    ])
  })

  it('"Doğrudan giriş" kaldırılınca 30 dakikalık süre uyarısı görünür (#88)', async () => {
    const state = receptionApi()
    const { user } = renderApp('/reception/walk-ins')

    const checkbox = await screen.findByRole('checkbox', { name: 'Doğrudan giriş yap' })
    expect(screen.queryByRole('note')).not.toBeInTheDocument()

    await user.click(checkbox)
    expect(screen.getByRole('note')).toHaveTextContent('30 dakika içinde manuel giriş yapılmazsa süresi dolar')

    await user.type(screen.getByLabelText(/^Ad soyad/), 'Okan Demir')
    await user.type(screen.getByLabelText(/^Ziyaret amacı/), 'Teslimat')
    await user.type(screen.getByRole('searchbox', { name: /^Ev sahibi/ }), 'Ay')
    await user.click(await screen.findByRole('button', { name: /Ayşe Yılmaz/ }))
    await user.click(screen.getByRole('button', { name: 'Kaydet' }))

    expect(await screen.findByText(/Okan Demir kaydedildi\. 30 dakika içinde giriş yapılmazsa/)).toBeInTheDocument()
    expect(state.walkIns[0]).toMatchObject({ immediateCheckIn: false })
  })
})

describe('Yetki', () => {
  it('EMPLOYEE resepsiyon sayfalarını açamaz ve menüde görmez', async () => {
    const state = receptionApi({ user: USERS.EMPLOYEE })
    renderApp('/reception/scan')

    expect(await screen.findByText('Bu sayfaya erişim yetkiniz yok')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'QR tarama' })).not.toBeInTheDocument()
    expect(state.scans).toHaveLength(0)
  })
})
