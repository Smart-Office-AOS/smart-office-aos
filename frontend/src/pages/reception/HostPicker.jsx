// Ev sahibi seçimi (aramalı): ad/soyad yazdıkça aktif çalışanlar listelenir (GET /reception/hosts).
// Seçilince kutu seçili kişiyi gösterir; "Değiştir" ile yeniden aranır.

import { useId, useState } from 'react'
import { Search } from 'lucide-react'
import { searchHosts } from '../../api/reception'
import { useApiResource } from '../../hooks/useApiResource'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { displayName } from '../../utils/person'

// label: alan adı (ör. kargo formunda "Alıcı"); varsayılan "Ev sahibi".
export default function HostPicker({ value, onChange, error, disabled, label = 'Ev sahibi' }) {
  const [search, setSearch] = useState('')
  const debounced = useDebouncedValue(search.trim())
  const inputId = useId()
  const errorId = `${inputId}-error`

  const results = useApiResource(
    (signal) => (value ? Promise.resolve(null) : searchHosts(debounced || undefined, { signal })),
    value ? 'selected' : `search:${debounced}`,
  )
  const hosts = results.data?.data?.hosts ?? []

  if (value) {
    return (
      <div className="form-field">
        <span className="form-label">{label} <span className="required" aria-hidden="true">*</span></span>
        <div className="host-picker__selected">
          <div>
            <p className="host-picker__name">{displayName(value)}</p>
            {value.departmentName && <p className="host-picker__meta">{value.departmentName}</p>}
          </div>
          <button type="button" className="btn btn-text btn-text--primary" onClick={() => onChange(null)} disabled={disabled}>
            Değiştir
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="form-field">
      <label htmlFor={inputId}>
        {label} <span className="required" aria-hidden="true">*</span>
      </label>
      <div className="host-picker__search">
        <Search size={18} aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          placeholder="Çalışan adıyla arayın"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          disabled={disabled}
        />
      </div>
      {error && <p id={errorId} className="field-error">{error}</p>}

      <div className="host-picker__results" aria-live="polite">
        {results.error ? (
          <p className="field-error">Çalışanlar yüklenemedi: {results.error.message}</p>
        ) : !results.data ? (
          <p className="host-picker__meta">Aranıyor…</p>
        ) : hosts.length === 0 ? (
          <p className="host-picker__meta">Eşleşen aktif çalışan yok.</p>
        ) : (
          <ul aria-label={`${label} seçenekleri`}>
            {hosts.map((host) => (
              <li key={host.id}>
                <button type="button" className="host-picker__option" onClick={() => onChange(host)} disabled={disabled}>
                  <span className="host-picker__name">{displayName(host)}</span>
                  {host.departmentName && <span className="host-picker__meta">{host.departmentName}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
