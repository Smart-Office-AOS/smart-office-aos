// Sayı kartı: etiket, değer, isteğe bağlı açıklama.
import './Charts.css'

export default function StatTile({ label, value, hint }) {
  return (
    <div className="stat-tile">
      <span className="stat-tile__label">{label}</span>
      <span className="stat-tile__value">{value}</span>
      {hint && <span className="stat-tile__hint">{hint}</span>}
    </div>
  )
}
