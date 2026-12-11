// Raporlar (issue #134, RPT-02…05): /admin/reports, /manager/reports, /reception/reports.
// Hangi sekmelerin görüneceğini sunucu belirler (özetteki `sections`, K16): yönetici yalnızca
// kendi departmanının ziyaret ve devamını, resepsiyon ziyaret ve kargoyu görür.
import { useState } from 'react'
import { Download, FileSpreadsheet } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Pagination from '../../components/Pagination'
import StatusBadge from '../../components/StatusBadge'
import ColumnChart from '../../components/charts/ColumnChart'
import StatTile from '../../components/charts/StatTile'
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from '../../components/PageStates'
import { useToast } from '../../components/ToastContext'
import { useAuth } from '../../auth/AuthContext'
import { downloadReport, getReportSummary, listReportRows } from '../../api/reports'
import { listDepartments } from '../../api/departments'
import { useApiResource } from '../../hooks/useApiResource'
import { formatDateTime, formatTime } from '../../utils/datetime'
import { istanbulToday } from '../../utils/requests'
import { PARCEL_STATUS, RESERVATION_STATUS, resourceTypeLabel } from '../../utils/officeLabels'
import {
  PRESETS,
  REPORT_SECTIONS,
  formatDateOnly,
  formatMinutes,
  formatNumber,
  formatShortDate,
  presetRange,
  sectionTiles,
} from './reportFormat'
import './Reports.css'

const VISIT_STATUS = {
  PLANNED: 'Planlandı',
  CHECKED_IN: 'İçeride',
  CHECKED_OUT: 'Çıktı',
  CANCELLED: 'İptal',
  EXPIRED: 'Süresi doldu',
}
const REVIEW_STATUS = { PENDING: 'İnceleme bekliyor', APPROVED: 'Onaylandı', REJECTED: 'Reddedildi' }

const dash = <span className="cell-muted">—</span>

// Satır tablosunun sütunları (backend satır biçimiyle aynı alanlar)
const TABLE_COLUMNS = {
  visits: [
    ['Tarih', (row) => formatDateOnly(row.date)],
    ['Ziyaretçi', (row) => <span className="cell-strong">{row.visitorName}</span>],
    ['Ev sahibi', (row) => row.hostName],
    ['Departman', (row) => row.department ?? dash],
    ['Durum', (row) => VISIT_STATUS[row.status] ?? row.status],
    ['Giriş – çıkış', (row) => (row.checkedInAt ? `${formatTime(row.checkedInAt)} – ${row.checkedOutAt ? formatTime(row.checkedOutAt) : '…'}` : dash)],
    ['Süre', (row) => (row.durationMinutes === null ? dash : formatMinutes(row.durationMinutes))],
  ],
  attendance: [
    ['Tarih', (row) => formatDateOnly(row.date)],
    ['Çalışan', (row) => <span className="cell-strong">{row.employeeName}</span>],
    ['Departman', (row) => row.department ?? dash],
    ['Giriş – çıkış', (row) => `${formatTime(row.checkInAt)} – ${row.checkOutAt ? formatTime(row.checkOutAt) : '…'}`],
    ['Süre', (row) => (row.workMinutes === null ? dash : formatMinutes(row.workMinutes))],
    ['Durum', (row) => (
      <span className="report-badges">
        {row.isLate && <StatusBadge tone="warning">Geç</StatusBadge>}
        {REVIEW_STATUS[row.reviewStatus] && <StatusBadge tone="neutral">{REVIEW_STATUS[row.reviewStatus]}</StatusBadge>}
        {!row.isLate && !REVIEW_STATUS[row.reviewStatus] && dash}
      </span>
    )],
  ],
  parcels: [
    ['Geliş', (row) => formatDateTime(row.arrivedAt)],
    ['Alıcı', (row) => <span className="cell-strong">{row.recipientName}</span>],
    ['Departman', (row) => row.department ?? dash],
    ['Firma', (row) => row.carrier ?? dash],
    ['Durum', (row) => PARCEL_STATUS[row.status]?.label ?? row.status],
    ['Bekleme', (row) => (row.waitMinutes === null ? dash : formatMinutes(row.waitMinutes))],
  ],
  reservations: [
    ['Tarih', (row) => formatDateOnly(row.date)],
    ['Oda / masa', (row) => <span className="cell-strong">{row.resourceName}</span>],
    ['Tür', (row) => resourceTypeLabel(row.resourceType)],
    ['Kişi', (row) => row.userName],
    ['Saat', (row) => `${formatTime(row.startAt)} – ${formatTime(row.endAt)}`],
    ['Durum', (row) => RESERVATION_STATUS[row.status]?.label ?? row.status],
  ],
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function ReportRows({ type, filters }) {
  const [paging, setPaging] = useState({ key: '', page: 1, limit: 20 })
  const filterKey = `${type}|${filters.from}|${filters.to}|${filters.departmentId ?? ''}`
  // Filtre ya da sekme değişince ilk sayfaya dönülür
  const page = paging.key === filterKey ? paging.page : 1
  const { data, error, isLoading, reload } = useApiResource(
    (signal) => listReportRows(type, { ...filters, page, limit: paging.limit }, { signal }),
    `${filterKey}|${page}|${paging.limit}`
  )

  if (error && !data) return <div className="card__body"><ErrorState error={error} onRetry={reload} /></div>
  if (!data) return <div className="card__body"><LoadingState rows={4} label="Satırlar yükleniyor…" /></div>
  if (data.data.length === 0) return <EmptyState title="Bu aralıkta kayıt yok" description="Tarih aralığını genişletmeyi deneyin." />

  const columns = TABLE_COLUMNS[type]
  return (
    <>
      {data.truncated && (
        <p className="report-note">Liste ilk {formatNumber(data.pagination.total)} kayıtla sınırlı. Daha kısa bir aralık seçin.</p>
      )}
      <div className="table-wrap">
        <table className={`data-table ${isLoading ? 'is-refreshing' : ''}`} aria-busy={isLoading}>
          <thead>
            <tr>
              {columns.map(([header]) => (
                <th key={header} scope="col">{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.data.map((row) => (
              <tr key={row.id}>
                {columns.map(([header, render]) => (
                  <td key={header}>{render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        pagination={data.pagination}
        onPageChange={(next) => setPaging({ key: filterKey, page: next, limit: paging.limit })}
        onLimitChange={(limit) => setPaging({ key: filterKey, page: 1, limit })}
      />
    </>
  )
}

function ExportButtons({ type, filters }) {
  const toast = useToast()
  const [busy, setBusy] = useState(null)

  async function run(format) {
    setBusy(format)
    try {
      const blob = await downloadReport(type, { ...filters, format })
      saveBlob(blob, `rapor-${type}-${filters.from}_${filters.to}.${format}`)
      toast.success(format === 'xlsx' ? 'Excel dosyası indirildi.' : 'PDF dosyası indirildi.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="report-export">
      <button type="button" className="btn btn-secondary btn-with-icon" onClick={() => run('xlsx')} disabled={Boolean(busy)}>
        <FileSpreadsheet size={16} aria-hidden="true" /> {busy === 'xlsx' ? 'Hazırlanıyor…' : 'Excel'}
      </button>
      <button type="button" className="btn btn-secondary btn-with-icon" onClick={() => run('pdf')} disabled={Boolean(busy)}>
        <Download size={16} aria-hidden="true" /> {busy === 'pdf' ? 'Hazırlanıyor…' : 'PDF'}
      </button>
    </div>
  )
}

function SectionPanel({ section, summary, filters }) {
  const daily = summary.daily.map((point) => ({
    key: point.date,
    label: formatShortDate(point.date),
    title: formatDateOnly(point.date),
    value: point[section],
  }))
  const peakHours =
    section === 'visits'
      ? summary.visits.peakHours
          .filter((item) => item.hour >= 7 && item.hour <= 20)
          .map((item) => ({ key: item.hour, label: String(item.hour).padStart(2, '0'), title: `${String(item.hour).padStart(2, '0')}:00–${String(item.hour + 1).padStart(2, '0')}:00 arası giriş`, value: item.count }))
      : null

  return (
    <>
      <div className="card__body report-section">
        <div className="stat-grid">
          {sectionTiles(section, summary).map((tile) => (
            <StatTile key={tile.label} {...tile} />
          ))}
        </div>
        <div className={`report-charts ${peakHours ? 'report-charts--two' : ''}`}>
          <ColumnChart title={REPORT_SECTIONS[section].dailyTitle} data={daily} />
          {peakHours && <ColumnChart title="Yoğun saatler (giriş saatine göre)" data={peakHours} labelEvery={2} />}
        </div>
      </div>
      <div className="report-rows-head">
        <h2>Kayıtlar</h2>
        <ExportButtons type={section} filters={filters} />
      </div>
      <ReportRows type={section} filters={filters} />
    </>
  )
}

export default function ReportsPage() {
  const { roles } = useAuth()
  const isAdmin = roles.includes('ADMIN')
  const today = istanbulToday()
  const [preset, setPreset] = useState('7d')
  const [custom, setCustom] = useState(() => presetRange('7d', today))
  const [departmentId, setDepartmentId] = useState('')
  const [tab, setTab] = useState(null)

  const range = preset === 'custom' ? custom : presetRange(preset, today)
  const rangeError = !range.from || !range.to ? 'Başlangıç ve bitiş tarihi seçin.' : range.from > range.to ? 'Başlangıç bitişten sonra olamaz.' : ''
  const filters = { from: range.from, to: range.to, ...(departmentId ? { departmentId } : {}) }

  const summary = useApiResource(
    (signal) => (rangeError ? Promise.resolve(null) : getReportSummary(filters, { signal })),
    `${filters.from}|${filters.to}|${departmentId}|${rangeError}`
  )
  const departments = useApiResource(
    (signal) => (isAdmin ? listDepartments({ limit: 100, isActive: true }, { signal }) : Promise.resolve(null)),
    isAdmin ? 'admin' : 'none'
  )

  const sections = summary.data?.sections ?? []
  const activeTab = sections.includes(tab) ? tab : sections[0]

  let content
  if (rangeError) content = <div className="card__body"><p className="form-alert form-alert--danger" role="alert">{rangeError}</p></div>
  else if (summary.error?.status === 403) content = <ForbiddenState />
  else if (summary.error && !summary.data) content = <div className="card__body"><ErrorState error={summary.error} onRetry={summary.reload} /></div>
  else if (!summary.data) content = <div className="card__body"><LoadingState rows={6} label="Rapor hazırlanıyor…" /></div>
  else
    content = (
      <>
        <div className="tabs" role="tablist" aria-label="Rapor türü">
          {sections.map((section) => (
            <button
              key={section}
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={section === activeTab}
              onClick={() => setTab(section)}
            >
              {REPORT_SECTIONS[section].label}
            </button>
          ))}
        </div>
        <div className={summary.isLoading ? 'is-refreshing' : ''} role="tabpanel" aria-label={REPORT_SECTIONS[activeTab].label}>
          <SectionPanel key={activeTab} section={activeTab} summary={summary.data} filters={filters} />
        </div>
      </>
    )

  return (
    <>
      <PageHeader
        title="Raporlar"
        description={
          isAdmin
            ? 'Ziyaret, devam, kargo ve rezervasyon raporları; Excel ya da PDF olarak indirilebilir.'
            : roles.includes('DEPT_MANAGER') && !roles.includes('RECEPTION')
              ? 'Departmanınızın ziyaret ve devam raporları.'
              : 'Ziyaret ve kargo raporları.'
        }
      />
      <section className="card" aria-label="Raporlar">
        <div className="toolbar report-filters">
          <label className="toolbar__date">
            <span>Aralık</span>
            <select value={preset} onChange={(event) => setPreset(event.target.value)}>
              {PRESETS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          {preset === 'custom' && (
            <>
              <label className="toolbar__date">
                <span>Başlangıç</span>
                <input
                  type="date"
                  value={custom.from}
                  max={today}
                  aria-invalid={Boolean(rangeError)}
                  onChange={(event) => setCustom((previous) => ({ ...previous, from: event.target.value }))}
                />
              </label>
              <label className="toolbar__date">
                <span>Bitiş</span>
                <input
                  type="date"
                  value={custom.to}
                  aria-invalid={Boolean(rangeError)}
                  onChange={(event) => setCustom((previous) => ({ ...previous, to: event.target.value }))}
                />
              </label>
            </>
          )}
          {isAdmin && (
            <label className="toolbar__date">
              <span>Departman</span>
              <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="">Tüm departmanlar</option>
                {(departments.data?.data ?? []).map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </label>
          )}
          {summary.data && (
            <span className="report-range">
              {formatDateOnly(summary.data.range.from)} – {formatDateOnly(summary.data.range.to)} · {summary.data.range.days} gün
            </span>
          )}
        </div>
        {content}
      </section>
    </>
  )
}
