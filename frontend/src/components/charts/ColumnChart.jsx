// Tek serili sütun grafiği (HTML). Seri tek olduğu için lejant yok; başlık neyin çizildiğini
// söyler. Sütunlar en fazla 24 px, üst ucu 4 px yuvarlak; yalnızca en yüksek değer etiketlenir,
// gerisini eksen, üzerine gelince açılan ipucu ve "Tablo olarak göster" taşır.
import { useId, useState } from 'react'
import './Charts.css'

// 0, 1, 2, 5, 10, 20, 50 … temiz üst sınır
function niceMax(value) {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find((multiple) => multiple * power >= value)
  return step * power
}

const numberFormat = new Intl.NumberFormat('tr-TR')

// data: [{ key, label, value, title? }] · formatValue: sayı -> metin (ipucu, tablo, etiket)
export default function ColumnChart({ title, data, formatValue = (value) => numberFormat.format(value), height = 160, labelEvery }) {
  const [active, setActive] = useState(null)
  const id = useId()
  const max = Math.max(0, ...data.map((item) => item.value))
  const top = niceMax(max)
  const peakIndex = max > 0 ? data.findIndex((item) => item.value === max) : -1
  const step = labelEvery ?? Math.max(1, Math.ceil(data.length / 8))
  const ticks = [top, top / 2, 0]

  return (
    <figure className="column-chart" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`} className="column-chart__title">{title}</figcaption>

      <div className="column-chart__body">
        <div className="column-chart__axis" aria-hidden="true" style={{ height }}>
          {ticks.map((tick) => (
            <span key={tick}>{formatValue(tick)}</span>
          ))}
        </div>

        <div className="column-chart__plot" style={{ height }} onMouseLeave={() => setActive(null)}>
          <div className="column-chart__grid" aria-hidden="true">
            <span />
            <span />
            <span className="column-chart__baseline" />
          </div>

          {data.map((item, index) => {
            const percent = (item.value / top) * 100
            const label = `${item.title ?? item.label}: ${formatValue(item.value)}`
            return (
              <button
                key={item.key}
                type="button"
                className="column-chart__slot"
                aria-label={label}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
              >
                <span
                  className={`column-chart__bar ${item.value === 0 ? 'is-zero' : ''}`}
                  style={{ height: `${percent}%` }}
                />
                {index === peakIndex && (
                  <span className="column-chart__peak" style={{ bottom: `${percent}%` }} aria-hidden="true">
                    {formatValue(item.value)}
                  </span>
                )}
                {active === index && (
                  <span className="column-chart__tooltip" role="tooltip" style={{ bottom: `calc(${percent}% + 22px)` }}>
                    <strong>{formatValue(item.value)}</strong>
                    <span>{item.title ?? item.label}</span>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="column-chart__labels" aria-hidden="true">
        {data.map((item, index) => (
          <span key={item.key}>{index % step === 0 ? item.label : ''}</span>
        ))}
      </div>

      <details className="column-chart__table">
        <summary>Tablo olarak göster</summary>
        <table className="data-table">
          <tbody>
            {data.map((item) => (
              <tr key={item.key}>
                <th scope="row">{item.title ?? item.label}</th>
                <td>{formatValue(item.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
