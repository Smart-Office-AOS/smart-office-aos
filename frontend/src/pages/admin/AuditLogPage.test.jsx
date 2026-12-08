// #84 — Admin › Audit log: tablo, filtreler ve satır ayrıntısı
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { json, mockApi, sessionResponse, USERS } from '../../test/api'
import { renderApp } from '../../test/render'

const actor = { id: USERS.RECEPTION.id, firstName: USERS.RECEPTION.firstName, lastName: USERS.RECEPTION.lastName, email: USERS.RECEPTION.email }

const ENTRIES = [
  {
    id: 'log-1',
    action: 'MANUAL_OVERRIDE',
    entityType: 'VISIT',
    entityId: 'visit-1',
    metadata: { scanType: 'CHECK_IN', reason: 'QR okunmadı', previousStatus: 'PLANNED', newStatus: 'CHECKED_IN' },
    ipAddress: '10.0.0.5',
    createdAt: '2026-12-08T07:15:00.000Z',
    actor,
  },
  {
    id: 'log-2',
    action: 'USER_STATUS_CHANGED',
    entityType: 'USER',
    entityId: 'user-9',
    metadata: { from: 'ACTIVE', to: 'INACTIVE' },
    ipAddress: null,
    createdAt: '2026-12-07T12:00:00.000Z',
    actor: null,
  },
]

function auditApi() {
  const state = { queries: [] }
  mockApi((request) => {
    if (request.method === 'GET' && request.path.startsWith('/audit-logs')) {
      const params = new URLSearchParams(request.path.split('?')[1] ?? '')
      state.queries.push(Object.fromEntries(params))
      const action = params.get('action')
      const data = action ? ENTRIES.filter((entry) => entry.action === action) : ENTRIES
      return json(200, { data, pagination: { page: 1, limit: 20, total: data.length, totalPages: 1 } })
    }
    if (request.method === 'GET' && request.path.startsWith('/users?')) {
      return json(200, { data: [USERS.ADMIN, USERS.RECEPTION], pagination: { page: 1, limit: 100, total: 2, totalPages: 1 } })
    }
    return sessionResponse(request, USERS.ADMIN)
  })
  return state
}

async function rowOf(text) {
  const table = await screen.findByRole('table')
  const row = within(table).getAllByRole('row').find((item) => item.textContent.includes(text))
  if (!row) throw new Error(`Satır bulunamadı: ${text}`)
  return row
}

describe('Audit log sayfası', () => {
  it('kayıtları Türkçe eylem adı, kullanıcı, kaynak ve IP ile listeler', async () => {
    auditApi()
    renderApp('/admin/audit-log')

    const overrideRow = await rowOf('Manuel işlem')
    expect(overrideRow).toHaveTextContent('Resepsiyon Görevlisi')
    expect(overrideRow).toHaveTextContent('Ziyaret')
    expect(overrideRow).toHaveTextContent('10.0.0.5')
    expect(overrideRow).toHaveTextContent('Giriş · QR okunmadı')

    const statusRow = await rowOf('Kullanıcı durumu değişti')
    expect(statusRow).toHaveTextContent('Sistem') // actor yok
    expect(statusRow).toHaveTextContent('Aktif → Pasif')
  })

  it('eylem ve tarih filtreleri isteğe eklenir', async () => {
    const state = auditApi()
    const { user } = renderApp('/admin/audit-log')
    await rowOf('Manuel işlem')

    await user.selectOptions(screen.getByLabelText('Eylem türü'), 'MANUAL_OVERRIDE')
    await waitFor(() => expect(state.queries.at(-1)).toMatchObject({ action: 'MANUAL_OVERRIDE', page: '1' }))
    await waitFor(() => expect(screen.getByRole('table')).not.toHaveTextContent('Kullanıcı durumu değişti'))

    await user.type(screen.getByLabelText('Başlangıç'), '2026-12-08T09:00')
    // İstanbul saati UTC+3: 09:00 -> 06:00Z
    await waitFor(() => expect(state.queries.at(-1)).toMatchObject({ from: '2026-12-08T06:00:00.000Z' }))
  })

  it('başlangıç bitişten sonraysa istek atmaz ve uyarı gösterir', async () => {
    const state = auditApi()
    const { user } = renderApp('/admin/audit-log')
    await rowOf('Manuel işlem')

    await user.type(screen.getByLabelText('Bitiş'), '2026-12-01T10:00')
    await waitFor(() => expect(state.queries.at(-1)).toHaveProperty('to'))
    const before = state.queries.length

    await user.type(screen.getByLabelText('Başlangıç'), '2026-12-05T10:00')
    expect(await screen.findByText('Tarih aralığı geçersiz')).toBeInTheDocument()
    expect(state.queries.filter((query) => query.from)).toHaveLength(0)
    expect(state.queries.length).toBe(before)
  })

  it('"Ayrıntı" gerekçe ve ek bilgileri gösterir', async () => {
    auditApi()
    const { user } = renderApp('/admin/audit-log')

    await user.click(within(await rowOf('Manuel işlem')).getByRole('button', { name: 'Ayrıntı' }))
    const dialog = await screen.findByRole('dialog', { name: 'Manuel işlem' })
    expect(dialog).toHaveTextContent('Gerekçe')
    expect(dialog).toHaveTextContent('QR okunmadı')
    expect(dialog).toHaveTextContent('Önceki durum')
    expect(dialog).toHaveTextContent('Planlandı')
    expect(dialog).toHaveTextContent('visit-1')
  })
})
