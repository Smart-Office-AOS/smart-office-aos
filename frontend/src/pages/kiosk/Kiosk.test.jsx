// #104 — Kiosk: anahtar kurulumu, davet sorgusu ve davetsiz kayıt (KVKK + İSG onayları)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { json, mockApi, sessionResponse } from '../../test/api'
import { renderApp } from '../../test/render'

const KEY = 'ksk_test'
const NOTICES = {
  kvkk: { id: '11111111-1111-4111-8111-111111111111', type: 'KVKK', version: '2026-12', title: 'KVKK Aydınlatma Metni', body: 'Birinci paragraf.\n\nİkinci paragraf.' },
  isg: { id: '22222222-2222-4222-8222-222222222222', type: 'ISG', version: '2026-12', title: 'İSG Bilgilendirmesi', body: 'Güvenlik kuralları.' },
}

function kioskApi(overrides = {}) {
  const state = { walkIns: [], keys: [] }
  mockApi((request) => {
    const session = sessionResponse(request, null)
    if (session) return session
    state.keys.push(request.headers['X-Kiosk-Key'])
    if (request.headers['X-Kiosk-Key'] !== KEY) return json(401, { code: 'KIOSK_UNAUTHORIZED', message: 'Kiosk cihazı doğrulanamadı.' })
    if (request.path === '/kiosk/ping') return json(200, { data: { device: { name: 'Lobi kiosk' } } })
    if (request.path === '/kiosk/notices') return json(200, { data: NOTICES })
    if (request.path.startsWith('/kiosk/hosts')) {
      return json(200, { data: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Test Calisan', department: 'Bilgi İşlem' }] })
    }
    if (request.path === '/kiosk/walk-ins') {
      state.walkIns.push(request.body)
      if (overrides.walkIn) return overrides.walkIn(request, state)
      return json(201, { data: { hostName: 'Örnek Çalışan', createdAt: new Date().toISOString() } })
    }
    if (request.path === '/kiosk/invitations/lookup') {
      if (request.body.qr !== 'gecerli-qr') return json(404, { code: 'INVITATION_NOT_FOUND', message: 'Davet bulunamadı. Lütfen resepsiyona başvurun.' })
      return json(200, {
        data: { visitorName: 'Mehmet K.', hostName: 'Örnek Ç.', scheduledStart: '2030-01-15T07:00:00.000Z', scheduledEnd: '2030-01-15T08:00:00.000Z', tooEarly: true },
      })
    }
    return undefined
  })
  return state
}

afterEach(() => localStorage.clear())

describe('Kiosk', () => {
  it('anahtar yoksa kurulum ister, doğru anahtarı saklar', async () => {
    kioskApi()
    const { user } = renderApp('/kiosk')
    await user.type(await screen.findByLabelText('Cihaz anahtarı'), 'yanlis')
    await user.click(screen.getByRole('button', { name: 'Kaydet' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Anahtar geçersiz')

    await user.clear(screen.getByLabelText('Cihaz anahtarı'))
    await user.type(screen.getByLabelText('Cihaz anahtarı'), KEY)
    await user.click(screen.getByRole('button', { name: 'Kaydet' }))
    expect(await screen.findByRole('heading', { name: 'Hoş geldiniz' })).toBeInTheDocument()
    expect(localStorage.getItem('aos.kioskKey')).toBe(KEY)
  })

  it('davet sorgusu: bulunamazsa genel mesaj, bulunursa resepsiyona yönlendirir', async () => {
    localStorage.setItem('aos.kioskKey', KEY)
    kioskApi()
    const { user } = renderApp('/kiosk')
    await user.click(await screen.findByRole('button', { name: /Davetim var/ }))
    await user.type(screen.getByLabelText('Davet QR kodu'), 'baska-qr')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Davet bulunamadı')

    await user.clear(screen.getByLabelText('Davet QR kodu'))
    await user.type(screen.getByLabelText('Davet QR kodu'), 'gecerli-qr')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))
    expect(await screen.findByRole('heading', { name: 'Hoş geldiniz, Mehmet K.' })).toBeInTheDocument()
    expect(screen.getByText(/önce geldiniz/)).toBeInTheDocument()
  })

  it('davetsiz kayıt: iki onay ayrı ayrı işaretlenmeden devam edilemez, sürümler gönderilir', async () => {
    localStorage.setItem('aos.kioskKey', KEY)
    const state = kioskApi()
    const { user } = renderApp('/kiosk')
    await user.click(await screen.findByRole('button', { name: /Davetim yok/ }))
    await user.type(screen.getByLabelText('Ad soyad *'), 'Ayşe Demir')
    await user.type(screen.getByLabelText('Ziyaret amacı *'), 'Görüşme')
    await user.click(screen.getByRole('button', { name: 'Devam' }))

    await user.type(screen.getByLabelText('Ziyaret ettiğiniz kişinin adı'), 'Test')
    await user.click(await screen.findByRole('button', { name: /Test Calisan/ }))

    expect(await screen.findByRole('heading', { name: 'KVKK Aydınlatma Metni' })).toBeInTheDocument()
    const next = screen.getByRole('button', { name: 'Devam' })
    const [kvkk, isg] = screen.getAllByRole('checkbox')
    await user.click(kvkk)
    expect(next).toBeDisabled()
    await user.click(isg)
    expect(next).toBeEnabled()
    await user.click(next)

    await user.click(screen.getByRole('button', { name: 'Kaydı tamamla' }))
    expect(await screen.findByRole('heading', { name: 'Kaydınız alındı' })).toBeInTheDocument()
    expect(state.walkIns[0]).toMatchObject({
      visitorName: 'Ayşe Demir',
      purpose: 'Görüşme',
      hostId: '33333333-3333-4333-8333-333333333333',
      consents: { kvkkVersionId: NOTICES.kvkk.id, isgVersionId: NOTICES.isg.id },
    })
    expect(state.keys.every((key) => key === KEY)).toBe(true)
  })

  it('metin güncellendiyse (NOTICE_OUTDATED) onaylar sıfırlanır ve yeniden istenir', async () => {
    localStorage.setItem('aos.kioskKey', KEY)
    kioskApi({ walkIn: () => json(409, { code: 'NOTICE_OUTDATED', message: 'Metin güncellendi.' }) })
    const { user } = renderApp('/kiosk')
    await user.click(await screen.findByRole('button', { name: /Davetim yok/ }))
    await user.type(screen.getByLabelText('Ad soyad *'), 'Ayşe Demir')
    await user.type(screen.getByLabelText('Ziyaret amacı *'), 'Görüşme')
    await user.click(screen.getByRole('button', { name: 'Devam' }))
    await user.type(screen.getByLabelText('Ziyaret ettiğiniz kişinin adı'), 'Test')
    await user.click(await screen.findByRole('button', { name: /Test Calisan/ }))
    for (const box of await screen.findAllByRole('checkbox')) await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Devam' }))
    await user.click(screen.getByRole('button', { name: 'Kaydı tamamla' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('güncellendi')
    await waitFor(() => screen.getAllByRole('checkbox').forEach((box) => expect(box).not.toBeChecked()))
  })

  it('60 sn dokunulmazsa geri sayım gösterir ve başa döner; girilen bilgi silinir', async () => {
    localStorage.setItem('aos.kioskKey', KEY)
    kioskApi()
    // Saat taklidi en baştan: boşta kalma sayacı Date.now ve setInterval kullanır.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderApp('/kiosk')
      fireEvent.click(await screen.findByRole('button', { name: /Davetim yok/ }))
      fireEvent.change(screen.getByLabelText('Ad soyad *'), { target: { value: 'Ayşe Demir' } })

      await act(async () => vi.advanceTimersByTime(50000))
      expect(screen.getByText(/saniye içinde başa dönülecek/)).toBeInTheDocument()
      await act(async () => vi.advanceTimersByTime(11000))
      expect(screen.getByRole('heading', { name: 'Hoş geldiniz' })).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Davetim yok/ }))
      expect(screen.getByLabelText('Ad soyad *')).toHaveValue('')
    } finally {
      vi.useRealTimers()
    }
  })
})
