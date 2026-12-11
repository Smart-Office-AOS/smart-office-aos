// Admin › Oda ve masalar (issue #124, RES-01)
// Liste (ad, tür, kapasite, konum, ekipman, durum) + tür / durum filtresi, ekle / düzenle formu.
// Bakıma ya da kullanım dışına alınca ileri tarihli rezervasyonlar iptal edilmez; sayısı
// gösterilir ve yönetici gerekirse kişilere haber verir (K15).
import { useState } from 'react'
import { Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import FormField from '../../components/FormField'
import FormAlert from '../../components/FormAlert'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { createResource, listResources, updateResource } from '../../api/resources'
import { useApiResource } from '../../hooks/useApiResource'
import { RESOURCE_STATUS, RESOURCE_TYPES, resourceTypeLabel } from '../../utils/officeLabels'

const parseEquipment = (text) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

function ResourceFormModal({ resource, onClose, onSaved }) {
  const isNew = !resource
  const [form, setForm] = useState({
    name: resource?.name ?? '',
    type: resource?.type ?? 'ROOM',
    capacity: String(resource?.capacity ?? 4),
    location: resource?.location ?? '',
    equipment: (resource?.equipment ?? []).join(', '),
    status: resource?.status ?? 'AVAILABLE',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    const next = {}
    const name = form.name.trim()
    const capacity = Number(form.capacity)
    if (name.length < 2) next.name = 'Ad en az 2 karakter olmalı.'
    if (!Number.isInteger(capacity) || capacity < 1) next.capacity = 'Kapasite en az 1 olmalı.'
    setErrors(next)
    if (Object.keys(next).length) return

    const body = {
      name,
      type: form.type,
      capacity,
      location: form.location.trim() || null,
      equipment: parseEquipment(form.equipment),
      status: form.status,
    }
    setBusy(true)
    setFormError('')
    try {
      const result = isNew ? await createResource(body) : await updateResource(resource.id, body)
      onSaved(result, isNew)
    } catch (error) {
      if (error.code === 'RESOURCE_NAME_TAKEN') setErrors({ name: error.message })
      else setFormError(error.message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isNew ? 'Yeni oda / masa' : 'Oda / masayı düzenle'}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Vazgeç</button>
          <button type="submit" form="resource-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <FormAlert message={formError} />
      <form id="resource-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="form-field--full">
          <FormField id="resource-name" label="Ad" required error={errors.name}>
            <input id="resource-name" maxLength={100} value={form.name} onChange={set('name')} />
          </FormField>
        </div>
        <FormField id="resource-type" label="Tür" required>
          <select id="resource-type" value={form.type} onChange={set('type')}>
            {RESOURCE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </FormField>
        <FormField id="resource-capacity" label="Kapasite (kişi)" required error={errors.capacity}>
          <input id="resource-capacity" type="number" min={1} max={500} value={form.capacity} onChange={set('capacity')} />
        </FormField>
        <FormField id="resource-location" label="Konum" hint="Örn. 2. kat, doğu kanadı">
          <input id="resource-location" maxLength={150} value={form.location} onChange={set('location')} />
        </FormField>
        <FormField id="resource-status" label="Durum" required>
          <select id="resource-status" value={form.status} onChange={set('status')}>
            {Object.entries(RESOURCE_STATUS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
          </select>
        </FormField>
        <div className="form-field--full">
          <FormField id="resource-equipment" label="Ekipman" hint="Virgülle ayırın: projeksiyon, ekran, beyaz tahta">
            <input id="resource-equipment" maxLength={500} value={form.equipment} onChange={set('equipment')} />
          </FormField>
        </div>
      </form>
    </Modal>
  )
}

export default function ResourcesPage() {
  const toast = useToast()
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  // { resource } düzenleme, {} yeni kayıt
  const [editing, setEditing] = useState(null)
  const query = { type: type || undefined, status: status || undefined }
  const { data, error, isLoading, reload } = useApiResource((signal) => listResources(query, { signal }), JSON.stringify(query))

  function handleSaved(result, isNew) {
    setEditing(null)
    const upcoming = result.meta?.upcomingReservations ?? 0
    if (upcoming > 0) {
      toast.error(
        `${result.data.name} ${RESOURCE_STATUS[result.data.status].label.toLocaleLowerCase('tr-TR')} olarak işaretlendi. ` +
          `İleri tarihli ${upcoming} rezervasyon iptal edilmedi; gerekirse kişilere haber verin.`,
      )
    } else {
      toast.success(isNew ? `${result.data.name} eklendi.` : `${result.data.name} güncellendi.`)
    }
    reload()
  }

  function renderContent() {
    if (error?.status === 403) return <ForbiddenState />
    if (error) return <ErrorState message={error.message} onRetry={reload} />
    if (!data) return <div className="card__body"><LoadingState rows={4} label="Oda ve masalar yükleniyor…" /></div>
    const list = data.data
    if (list.length === 0) {
      return type || status ? (
        <EmptyState title="Eşleşen kayıt yok" description="Filtreleri değiştirip tekrar deneyin." />
      ) : (
        <EmptyState
          title="Henüz oda ya da masa yok"
          description="Rezervasyon alınabilmesi için ilk odayı ekleyin."
          action={<button type="button" className="btn btn-primary" onClick={() => setEditing({})}>Yeni oda / masa</button>}
        />
      )
    }
    return (
      <div className="table-wrap">
        <table className={`data-table ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading}>
          <thead>
            <tr>
              <th scope="col">Ad</th>
              <th scope="col">Tür</th>
              <th scope="col">Kapasite</th>
              <th scope="col">Konum</th>
              <th scope="col">Ekipman</th>
              <th scope="col">Durum</th>
              <th scope="col"><span className="visually-hidden">Eylemler</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((resource) => {
              const info = RESOURCE_STATUS[resource.status]
              return (
                <tr key={resource.id}>
                  <td className="cell-strong">{resource.name}</td>
                  <td>{resourceTypeLabel(resource.type)}</td>
                  <td>{resource.capacity}</td>
                  <td>{resource.location || <span className="cell-muted">—</span>}</td>
                  <td>{resource.equipment.length ? resource.equipment.join(', ') : <span className="cell-muted">—</span>}</td>
                  <td><StatusBadge tone={info.tone} dot>{info.label}</StatusBadge></td>
                  <td className="cell-actions">
                    <button type="button" className="btn btn-text" onClick={() => setEditing({ resource })} aria-label={`${resource.name} düzenle`}>
                      Düzenle
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="Oda ve masalar"
        description="Rezerve edilebilir toplantı odalarını ve masaları yönetin."
        actions={
          <button type="button" className="btn btn-primary btn-with-icon" onClick={() => setEditing({})}>
            <Plus size={18} aria-hidden="true" /> Yeni oda / masa
          </button>
        }
      />
      <section className="card" aria-label="Oda ve masa listesi">
        <div className="toolbar">
          <label>
            <span className="visually-hidden">Tür</span>
            <select value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">Tüm türler</option>
              {RESOURCE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Durum</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tüm durumlar</option>
              {Object.entries(RESOURCE_STATUS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
            </select>
          </label>
        </div>
        {renderContent()}
      </section>
      {editing && <ResourceFormModal resource={editing.resource} onClose={() => setEditing(null)} onSaved={handleSaved} />}
    </>
  )
}
