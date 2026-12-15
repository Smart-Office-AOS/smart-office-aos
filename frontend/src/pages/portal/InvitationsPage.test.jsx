// #65 — Portal › Davetlerim: liste, durum rozetleri, süzgeç, iptal / yeniden gönder ve davet formu
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

const HOST = USERS.EMPLOYEE

function visit(id, visitorName, status, start = '2030-01-15T07:00:00.000Z', end = '2030-01-15T08:00:00.000Z', visitor = {}) {
  return {
    id,
    status,
    purpose: 'Toplantı',
    scheduledStart: start,
    scheduledEnd: end,
    host: { id: HOST.id, firstName: HOST.firstName, lastName: HOST.lastName, email: HOST.email },
    visitor: { id: `v-${id}`, fullName: visitorName, email: `${id}@ornek.com`, phone: null, company: null, ...visitor },
    invitation: { id: `i-${id}`, status: status === 'CANCELLED' ? 'CANCELLED' : 'SENT', resendCount: 0 },
  }
}

function visitsApi({ createResponse } = {}) {
  const state = {
    visits: [
      visit('planned', 'Mehmet Kaya', 'PLANNED'),
      // Davetsiz ziyaretçi: şirket var, e-posta yok
      visit('inside', 'Elif Çelik', 'CHECKED_IN', undefined, undefined, { email: null, company: 'Örnek Lojistik' }),
      visit('left', 'Burak Yıldız', 'CHECKED_OUT'),
      visit('cancelled', 'Selin Aydın', 'CANCELLED'),
      visit('expired', 'Deniz Öztürk', 'EXPIRED'),
      visit('old', 'Okan Yılmaz', 'CHECKED_OUT', '2020-05-04T07:00:00.000Z', '2020-05-04T08:00:00.000Z'),
    ],
    listQueries: [],
    created: [],
    cancelled: [],
    resent: [],
  }
  mockApi((request) => {
    if (request.method === 'GET' && request.path.startsWith('/visits')) {
      const params = new URLSearchParams(request.path.split('?')[1] ?? '')
      state.listQueries.push(Object.fromEntries(params))
      const status = params.get('status')
      const from = params.get('from')
      const to = params.get('to')
      const items = state.visits.filter(
        (item) =>
          (!status || item.status === status) &&
          (!from || item.scheduledStart >= from) &&
          (!to || item.scheduledStart <= to),
      )
      return json(200, { data: items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } })
    }
    if (request.method === 'POST' && request.path === '/visits') {
      state.created.push(request.body)
      if (createResponse) return createResponse(request)
      const created = visit('new', request.body.visitorName, 'PLANNED', request.body.scheduledStart, request.body.scheduledEnd)
      state.visits.unshift(created)
      return json(201, { message: 'Ziyaret daveti başarıyla oluşturuldu.', data: created })
    }
    const action = request.path.match(/^\/visits\/([^/]+)\/(cancel|resend)$/)
    if (request.method === 'POST' && action) {
      const [, id, type] = action
      const target = state.visits.find((item) => item.id === id)
      if (type === 'cancel') {
        state.cancelled.push(id)
        target.status = 'CANCELLED'
        return json(200, { message: 'Ziyaret başarıyla iptal edildi.', data: target })
      }
      state.resent.push(id)
      return json(200, { message: 'Kuyruğa alındı.', data: { visitId: id } })
    }
    return sessionResponse(request, HOST)
  })
  return state
}

async function rowOf(name) {
  const table = await screen.findByRole('table')
  const row = within(table).getAllByRole('row').find((item) => item.textContent.includes(name))
  if (!row) throw new Error(`Satır bulunamadı: ${name}`)
  return row
}

describe('Davetlerim sayfası', () => {
  it('durum rozetlerini gösterir; İptal / Yeniden gönder yalnızca Planlandı satırında, Giriş/Çıkış hiç yok', async () => {
    visitsApi()
    renderApp('/portal/invitations')

    const planned = await rowOf('Mehmet Kaya')
    expect(planned).toHaveTextContent('Planlandı')
    expect(planned).toHaveTextContent('15 Oca 2030 10:00 – 11:00') // UTC 07:00 -> İstanbul 10:00
    expect(within(planned).getByRole('button', { name: 'İptal et' })).toBeInTheDocument()
    expect(within(planned).getByRole('button', { name: 'Yeniden gönder' })).toBeInTheDocument()

    for (const [name, label] of [
      ['Elif Çelik', 'İçeride'],
      ['Burak Yıldız', 'Ayrıldı'],
      ['Selin Aydın', 'İptal'],
      ['Deniz Öztürk', 'Süresi doldu'],
    ]) {
      const row = await rowOf(name)
      expect(row).toHaveTextContent(label)
      expect(within(row).queryAllByRole('button')).toHaveLength(0)
    }

    expect(screen.queryByRole('button', { name: /^(Giriş|Çıkış)/ })).not.toBeInTheDocument()

    // E-postası olmayan ziyaretçide şirketten sonra boş ayraç kalmaz
    const walkIn = await rowOf('Elif Çelik')
    expect(walkIn).toHaveTextContent('Örnek Lojistik')
    expect(walkIn).not.toHaveTextContent('·')
  })

  it('varsayılan "Yaklaşan" sekmesi bugünden sonrasını, "Geçmiş" öncesini ister', async () => {
    const state = visitsApi()
    const { user } = renderApp('/portal/invitations')

    await rowOf('Mehmet Kaya')
    expect(screen.getByRole('tab', { name: 'Yaklaşan' })).toHaveAttribute('aria-selected', 'true')
    expect(state.listQueries.at(-1).from).toMatch(/T21:00:00\.000Z$/) // İstanbul 00:00 = UTC 21:00
    expect(state.listQueries.at(-1).to).toBeUndefined()
    expect(screen.queryByText('Okan Yılmaz')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Geçmiş' }))

    expect(await rowOf('Okan Yılmaz')).toHaveTextContent('Ayrıldı')
    expect(screen.queryByText('Mehmet Kaya')).not.toBeInTheDocument()
    expect(state.listQueries.at(-1)).toMatchObject({ page: '1' })
    expect(state.listQueries.at(-1).to).toMatch(/T20:59:59\.999Z$/)
    expect(state.listQueries.at(-1).from).toBeUndefined()
  })

  it('telefonda tablo yerine kart listesi gösterir', async () => {
    vi.stubGlobal('matchMedia', (query) => ({
      matches: query === '(max-width: 899px)',
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }))
    visitsApi()
    renderApp('/portal/invitations')

    const list = await screen.findByRole('list', { name: 'Davetler' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    const cards = within(list).getAllByRole('listitem')
    const planned = cards.find((card) => card.textContent.includes('Mehmet Kaya'))
    const inside = cards.find((card) => card.textContent.includes('Elif Çelik'))
    expect(planned).toHaveTextContent('Planlandı')
    expect(within(planned).getByRole('button', { name: 'İptal et' })).toBeInTheDocument()
    expect(within(inside).queryAllByRole('button')).toHaveLength(0)
  })

  it('durum süzgeci API isteğine status olarak eklenir', async () => {
    const state = visitsApi()
    const { user } = renderApp('/portal/invitations')
    await rowOf('Mehmet Kaya')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Durum' }), 'Süresi doldu')

    await waitFor(() => expect(state.listQueries.at(-1)).toMatchObject({ status: 'EXPIRED', page: '1' }))
    await waitFor(() => expect(screen.queryByText('Mehmet Kaya')).not.toBeInTheDocument())
    expect(await rowOf('Deniz Öztürk')).toBeInTheDocument()
  })

  it('"İptal et" önce onay sorar, onaylanınca istek gider ve bildirim çıkar', async () => {
    const state = visitsApi()
    const { user } = renderApp('/portal/invitations')

    await user.click(within(await rowOf('Mehmet Kaya')).getByRole('button', { name: 'İptal et' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ziyareti iptal et' })
    expect(state.cancelled).toHaveLength(0)

    await user.click(within(dialog).getByRole('button', { name: 'İptal et' }))

    expect(await screen.findByText('Mehmet Kaya ziyareti iptal edildi.')).toBeInTheDocument()
    expect(state.cancelled).toEqual(['planned'])
  })

  it('"Yeniden gönder" onaylanınca istek gider', async () => {
    const state = visitsApi()
    const { user } = renderApp('/portal/invitations')

    await user.click(within(await rowOf('Mehmet Kaya')).getByRole('button', { name: 'Yeniden gönder' }))
    const dialog = await screen.findByRole('dialog', { name: 'Daveti yeniden gönder' })
    await user.click(within(dialog).getByRole('button', { name: 'Yeniden gönder' }))

    await waitFor(() => expect(state.resent).toEqual(['planned']))
  })
})

// İstanbul takvimiyle bugünden n gün sonrası (YYYY-MM-DD). Ziyaret en fazla 30 gün ileriye
// planlanabildiği için formdaki tarihler sabit bir yıl yerine bugüne göre hesaplanır.
function istanbulDay(n) {
  return new Date(Date.now() + 3 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10)
}
const DAY = istanbulDay(10)
const NEXT_DAY = istanbulDay(11)

describe('Davet oluşturma formu', () => {
  async function openForm() {
    const state = visitsApi()
    const { user } = renderApp('/portal/invitations')
    await rowOf('Mehmet Kaya')
    await user.click(screen.getByRole('button', { name: 'Yeni davet' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni davet' })
    return { state, user, dialog }
  }

  function setDate(dialog, label, value) {
    fireEvent.change(within(dialog).getByLabelText(new RegExp(`^${label}`)), { target: { value } })
  }

  it('geçersiz e-posta, geçmiş tarih ve bitişin başlangıçtan önce olması gönderimi engeller', async () => {
    const { state, user, dialog } = await openForm()

    await user.type(within(dialog).getByLabelText(/^Ziyaretçi adı/), 'Ayşe Demir')
    await user.type(within(dialog).getByLabelText(/^E-posta/), 'ayse@')
    await user.type(within(dialog).getByLabelText(/^Ziyaret amacı/), 'Toplantı')
    setDate(dialog, 'Başlangıç', '2020-01-01T10:00')
    setDate(dialog, 'Bitiş', '2019-12-31T10:00')
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))

    expect(within(dialog).getByText('Geçerli bir e-posta adresi girin.')).toBeInTheDocument()
    expect(within(dialog).getByText('Başlangıç zamanı geçmişte olamaz.')).toBeInTheDocument()
    expect(within(dialog).getByText('Bitiş zamanı başlangıçtan sonra olmalıdır.')).toBeInTheDocument()
    expect(state.created).toHaveLength(0)
  })

  it('30 günden ileri başlangıç ve 24 saatten uzun ziyaret gönderimi engeller', async () => {
    const { state, user, dialog } = await openForm()

    await user.type(within(dialog).getByLabelText(/^Ziyaretçi adı/), 'Ayşe Demir')
    await user.type(within(dialog).getByLabelText(/^E-posta/), 'ayse@ornek.com')
    await user.type(within(dialog).getByLabelText(/^Ziyaret amacı/), 'Toplantı')
    setDate(dialog, 'Başlangıç', `${istanbulDay(40)}T10:00`)
    setDate(dialog, 'Bitiş', `${istanbulDay(40)}T11:00`)
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))
    expect(within(dialog).getByText('Ziyaret en fazla 30 gün sonrası için planlanabilir.')).toBeInTheDocument()

    setDate(dialog, 'Başlangıç', `${DAY}T10:00`)
    setDate(dialog, 'Bitiş', `${istanbulDay(11)}T10:01`)
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))
    expect(within(dialog).getByText('Bir ziyaret en fazla 24 saat sürebilir.')).toBeInTheDocument()
    expect(state.created).toHaveLength(0)
  })

  it('geçerli formu İstanbul saatini UTC\'ye çevirerek gönderir ve listeyi yeniler', async () => {
    const { state, user, dialog } = await openForm()

    await user.type(within(dialog).getByLabelText(/^Ziyaretçi adı/), 'Ayşe Demir')
    await user.type(within(dialog).getByLabelText(/^E-posta/), 'ayse@ornek.com')
    await user.type(within(dialog).getByLabelText(/^Şirket/), 'Demir A.Ş.')
    await user.type(within(dialog).getByLabelText(/^Ziyaret amacı/), 'Sözleşme görüşmesi')
    setDate(dialog, 'Başlangıç', `${DAY}T14:00`)
    setDate(dialog, 'Bitiş', `${DAY}T15:30`)
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))

    expect(await screen.findByText('Ayşe Demir için davet oluşturuldu.')).toBeInTheDocument()
    expect(state.created).toEqual([
      {
        visitorName: 'Ayşe Demir',
        visitorEmail: 'ayse@ornek.com',
        visitorPhone: null,
        visitorCompany: 'Demir A.Ş.',
        hostId: HOST.id,
        purpose: 'Sözleşme görüşmesi',
        scheduledStart: `${DAY}T11:00:00.000Z`,
        scheduledEnd: `${DAY}T12:30:00.000Z`,
      },
    ])
    expect(await rowOf('Ayşe Demir')).toHaveTextContent('Planlandı')
  })

  it('bitiş elle değiştirilmediyse başlangıçtan 1 saat sonrasına ayarlanır', async () => {
    const { dialog } = await openForm()
    const end = within(dialog).getByLabelText(/^Bitiş/)

    setDate(dialog, 'Başlangıç', `${DAY}T23:30`)
    expect(end).toHaveValue(`${NEXT_DAY}T00:30`)

    setDate(dialog, 'Bitiş', `${NEXT_DAY}T02:00`)
    setDate(dialog, 'Başlangıç', `${DAY}T22:00`)
    expect(end).toHaveValue(`${NEXT_DAY}T02:00`) // elle girilen bitiş korunur
  })

  it('sunucu doğrulama hatasını (400/422) formda gösterir, pencere açık kalır', async () => {
    const state = visitsApi({
      createResponse: () => json(422, { message: 'Ziyaret tarihleri geçersiz veya geçmişte olamaz.' }),
    })
    const { user } = renderApp('/portal/invitations')
    await rowOf('Mehmet Kaya')
    await user.click(screen.getByRole('button', { name: 'Yeni davet' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni davet' })

    await user.type(within(dialog).getByLabelText(/^Ziyaretçi adı/), 'Ayşe Demir')
    await user.type(within(dialog).getByLabelText(/^E-posta/), 'ayse@ornek.com')
    await user.type(within(dialog).getByLabelText(/^Ziyaret amacı/), 'Toplantı')
    setDate(dialog, 'Başlangıç', `${DAY}T14:00`)
    setDate(dialog, 'Bitiş', `${DAY}T15:00`)
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Ziyaret tarihleri geçersiz veya geçmişte olamaz.')
    expect(state.created).toHaveLength(1)
    expect(within(dialog).getByRole('button', { name: 'Davet gönder' })).toBeEnabled()
  })

  it('403 yanıtında anlaşılır yetki mesajı gösterir', async () => {
    visitsApi({ createResponse: () => json(403, { message: 'Forbidden' }) })
    const { user } = renderApp('/portal/invitations')
    await rowOf('Mehmet Kaya')
    await user.click(screen.getByRole('button', { name: 'Yeni davet' }))
    const dialog = await screen.findByRole('dialog', { name: 'Yeni davet' })

    await user.type(within(dialog).getByLabelText(/^Ziyaretçi adı/), 'Ayşe Demir')
    await user.type(within(dialog).getByLabelText(/^E-posta/), 'ayse@ornek.com')
    await user.type(within(dialog).getByLabelText(/^Ziyaret amacı/), 'Toplantı')
    setDate(dialog, 'Başlangıç', `${DAY}T14:00`)
    setDate(dialog, 'Bitiş', `${DAY}T15:00`)
    await user.click(within(dialog).getByRole('button', { name: 'Davet gönder' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Davet oluşturma yetkiniz bulunmuyor.')
  })
})
