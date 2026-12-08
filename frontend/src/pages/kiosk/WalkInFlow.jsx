// Kiosk › Davetsiz kayıt: 4 adım (bilgiler → ev sahibi → KVKK + İSG → özet).
// Ev sahibi aramasında yalnızca ad ve departman görünür (KSK-04). Onaylar ayrı ayrı
// işaretlenir ve hangi metin sürümünün onaylandığı kaydedilir (KSK-02, KVK-03).
import { useEffect, useState } from 'react'
import { createKioskWalkIn, getNotices, searchKioskHosts } from '../../api/kiosk'

const STEPS = ['Bilgileriniz', 'Kimi ziyaret ediyorsunuz?', 'Bilgilendirmeler', 'Özet']

function Steps({ current }) {
  return (
    <ol className="kiosk-steps" aria-label="Adımlar">
      {STEPS.map((label, index) => (
        <li key={label} className={index === current ? 'is-current' : index < current ? 'is-done' : ''} aria-current={index === current ? 'step' : undefined}>
          <span>{index + 1}</span> {label}
        </li>
      ))}
    </ol>
  )
}

function InfoStep({ form, setForm, onNext }) {
  const [errors, setErrors] = useState({})
  const set = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))

  function next(event) {
    event.preventDefault()
    const found = {}
    if (form.visitorName.trim().length < 3) found.visitorName = 'Adınızı ve soyadınızı yazın.'
    if (form.visitorPhone && !/^[0-9 +()-]{7,20}$/.test(form.visitorPhone.trim())) found.visitorPhone = 'Telefon numarası geçersiz.'
    if (form.purpose.trim().length < 2) found.purpose = 'Ziyaret amacını yazın.'
    setErrors(found)
    if (!Object.keys(found).length) onNext()
  }

  const field = (id, label, input, error) => (
    <div className="kiosk-field">
      <label htmlFor={id}>{label}</label>
      {input}
      {error && <p className="kiosk-error">{error}</p>}
    </div>
  )

  return (
    <form className="kiosk-form" onSubmit={next} noValidate>
      {field('k-name', 'Ad soyad *', <input id="k-name" autoFocus value={form.visitorName} onChange={set('visitorName')} autoComplete="off" />, errors.visitorName)}
      {field('k-company', 'Firma', <input id="k-company" value={form.visitorCompany} onChange={set('visitorCompany')} autoComplete="off" />)}
      {field('k-phone', 'Telefon', <input id="k-phone" inputMode="tel" value={form.visitorPhone} onChange={set('visitorPhone')} autoComplete="off" />, errors.visitorPhone)}
      {field('k-purpose', 'Ziyaret amacı *', <input id="k-purpose" value={form.purpose} onChange={set('purpose')} autoComplete="off" />, errors.purpose)}
      <button type="submit" className="kiosk-button kiosk-button--primary">Devam</button>
    </form>
  )
}

function HostStep({ host, onSelect, onBack }) {
  const [search, setSearch] = useState('')
  // Sonuç hangi arama içinse onunla saklanır: yazarken eski sonuç / "eşleşen yok" görünmez.
  const [found, setFound] = useState({ term: '', items: [] })
  const [error, setError] = useState('')
  const term = search.trim()

  useEffect(() => {
    if (term.length < 2) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchKioskHosts(term, { signal: controller.signal })
        .then((body) => {
          setFound({ term, items: body.data })
          setError('')
        })
        .catch((err) => {
          if (err.name !== 'AbortError') setError(err.message)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term])

  const ready = term.length >= 2 && found.term === term
  const visible = ready ? found.items : []

  return (
    <div className="kiosk-form">
      <div className="kiosk-field">
        <label htmlFor="k-host">Ziyaret ettiğiniz kişinin adı</label>
        <input id="k-host" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" placeholder="En az 2 harf yazın" />
      </div>
      {error && <p className="kiosk-error" role="alert">{error}</p>}
      <ul className="kiosk-hosts" aria-label="Kişiler">
        {visible.map((item) => (
          <li key={item.id}>
            <button type="button" className={`kiosk-host ${host?.id === item.id ? 'is-selected' : ''}`} onClick={() => onSelect(item)} aria-pressed={host?.id === item.id}>
              <strong>{item.name}</strong>
              {item.department && <span>{item.department}</span>}
            </button>
          </li>
        ))}
        {ready && visible.length === 0 && !error && <li className="kiosk-muted kiosk-hosts__empty">Eşleşen kişi yok. Resepsiyona başvurabilirsiniz.</li>}
      </ul>
      <div className="kiosk-actions">
        <button type="button" className="kiosk-button" onClick={onBack}>Geri</button>
      </div>
    </div>
  )
}

function ConsentStep({ notices, accepted, setAccepted, onNext, onBack }) {
  const item = (key, notice) => (
    <section className="kiosk-notice" aria-labelledby={`notice-${key}`}>
      <h2 id={`notice-${key}`}>{notice.title}</h2>
      <div className="kiosk-notice__body" tabIndex={0}>
        {notice.body.split('\n\n').map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
      </div>
      <label className="kiosk-check">
        <input type="checkbox" checked={accepted[key]} onChange={(e) => setAccepted((prev) => ({ ...prev, [key]: e.target.checked }))} />
        <span>Okudum, onaylıyorum <small>(sürüm {notice.version})</small></span>
      </label>
    </section>
  )

  return (
    <div className="kiosk-form">
      {item('kvkk', notices.kvkk)}
      {item('isg', notices.isg)}
      <div className="kiosk-actions">
        <button type="button" className="kiosk-button" onClick={onBack}>Geri</button>
        <button type="button" className="kiosk-button kiosk-button--primary" disabled={!accepted.kvkk || !accepted.isg} onClick={onNext}>
          Devam
        </button>
      </div>
    </div>
  )
}

export default function WalkInFlow({ onDone, onCancel, onFatal }) {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({ visitorName: '', visitorCompany: '', visitorPhone: '', purpose: '' })
  const [host, setHost] = useState(null)
  const [notices, setNotices] = useState(null)
  const [accepted, setAccepted] = useState({ kvkk: false, isg: false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function loadNotices() {
    try {
      const body = await getNotices()
      setNotices(body.data)
      return true
    } catch (err) {
      if (err.status === 401) onFatal(err)
      else setError(err.message)
      return false
    }
  }

  async function toConsents() {
    setError('')
    if (notices || (await loadNotices())) setStep(2)
  }

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const body = await createKioskWalkIn({
        ...form,
        hostId: host.id,
        consents: { kvkkVersionId: notices.kvkk.id, isgVersionId: notices.isg.id },
      })
      onDone(body.data)
    } catch (err) {
      setBusy(false)
      if (err.status === 401) return onFatal(err)
      if (err.code === 'NOTICE_OUTDATED') {
        // Metin bu arada güncellendi: yenisini okuyup yeniden onaylamalı.
        setNotices(null)
        setAccepted({ kvkk: false, isg: false })
        await loadNotices()
        setStep(2)
        setError('Bilgilendirme metinleri güncellendi. Lütfen yeni metni okuyup onaylayın.')
        return undefined
      }
      if (err.code === 'CONSENT_REQUIRED') {
        setStep(2)
      }
      setError(err.message)
    }
    return undefined
  }

  return (
    <div className="kiosk-panel">
      <h1>Davetsiz ziyaretçi kaydı</h1>
      <Steps current={step} />
      {error && <p className="kiosk-error" role="alert">{error}</p>}
      {step === 0 && <InfoStep form={form} setForm={setForm} onNext={() => setStep(1)} />}
      {step === 1 && (
        <HostStep
          host={host}
          onSelect={(item) => {
            setHost(item)
            toConsents()
          }}
          onBack={() => setStep(0)}
        />
      )}
      {step === 2 && notices && (
        <ConsentStep notices={notices} accepted={accepted} setAccepted={setAccepted} onNext={() => setStep(3)} onBack={() => setStep(1)} />
      )}
      {step === 3 && (
        <div className="kiosk-form">
          <dl className="kiosk-summary">
            <dt>Ad soyad</dt><dd>{form.visitorName}</dd>
            {form.visitorCompany && (<><dt>Firma</dt><dd>{form.visitorCompany}</dd></>)}
            {form.visitorPhone && (<><dt>Telefon</dt><dd>{form.visitorPhone}</dd></>)}
            <dt>Ziyaret edilen</dt><dd>{host.name}{host.department ? ` · ${host.department}` : ''}</dd>
            <dt>Amaç</dt><dd>{form.purpose}</dd>
            <dt>Onaylar</dt><dd>KVKK {notices.kvkk.version} · İSG {notices.isg.version}</dd>
          </dl>
          <div className="kiosk-actions">
            <button type="button" className="kiosk-button" onClick={() => setStep(2)} disabled={busy}>Geri</button>
            <button type="button" className="kiosk-button kiosk-button--primary" onClick={submit} disabled={busy}>
              {busy ? 'Kaydediliyor…' : 'Kaydı tamamla'}
            </button>
          </div>
        </div>
      )}
      <button type="button" className="kiosk-link" onClick={onCancel} disabled={busy}>İptal et ve başa dön</button>
    </div>
  )
}
