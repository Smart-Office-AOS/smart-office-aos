// Yönetim › Genel bakış (issue #133, RPT-01): anlık doluluk, bugünün sayıları ve son 7 günün
// ziyaret grafiği. 30 sn'de bir tazelenir; sekme gizliyken istek atılmaz.
import { Link } from 'react-router'
import PageHeader from '../../components/PageHeader'
import ColumnChart from '../../components/charts/ColumnChart'
import StatTile from '../../components/charts/StatTile'
import { ErrorState, LoadingState } from '../../components/PageStates'
import { getOccupancy, getReportSummary } from '../../api/reports'
import { useApiResource } from '../../hooks/useApiResource'
import { useAutoRefresh } from '../../hooks/useAutoRefresh'
import { formatTime } from '../../utils/datetime'
import { istanbulToday } from '../../utils/requests'
import { OCCUPANCY_REFRESH_MS } from './OccupancyCard'
import { addDays, formatDateOnly, formatNumber, formatPercent, formatShortDate } from './reportFormat'
import './Reports.css'

function OccupancyPanel({ occupancy }) {
  if (occupancy.error && !occupancy.data) return <ErrorState error={occupancy.error} onRetry={occupancy.reload} />
  if (!occupancy.data) return <LoadingState rows={3} label="Doluluk yükleniyor…" />
  const data = occupancy.data
  return (
    <>
      <div className="stat-grid">
        <StatTile label="İçerideki çalışan" value={formatNumber(data.employeesInside)} />
        <StatTile label="İçerideki ziyaretçi" value={formatNumber(data.visitorsInside)} />
        <StatTile label="Toplam" value={formatNumber(data.total)} />
      </div>
      {data.byDepartment.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <caption className="visually-hidden">Departmanlara göre doluluk</caption>
            <thead>
              <tr>
                <th scope="col">Departman</th>
                <th scope="col">Çalışan</th>
                <th scope="col">Ziyaretçi</th>
              </tr>
            </thead>
            <tbody>
              {data.byDepartment.map((row) => (
                <tr key={row.departmentId ?? 'none'}>
                  <td className="cell-strong">{row.name}</td>
                  <td>{formatNumber(row.employees)}</td>
                  <td>{formatNumber(row.visitors)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function TodayPanel({ today }) {
  if (today.error && !today.data) return <ErrorState error={today.error} onRetry={today.reload} />
  if (!today.data) return <LoadingState rows={2} label="Bugünün sayıları yükleniyor…" />
  const { visits, parcels, reservations } = today.data
  return (
    <div className="stat-grid">
      <StatTile label="Bugünkü ziyaret" value={formatNumber(visits.total)} hint={`${formatNumber(visits.checkedIn)} giriş yaptı`} />
      <StatTile label="Bekleyen kargo" value={formatNumber(parcels.waitingNow)} hint={`Bugün ${formatNumber(parcels.total)} geldi`} />
      <StatTile label="Bugünkü rezervasyon" value={formatNumber(reservations.total)} />
      <StatTile label="Oda kullanımı" value={formatPercent(reservations.roomUtilization.rate)} hint="08:00–18:00" />
    </div>
  )
}

export default function DashboardPage() {
  const today = istanbulToday()
  const weekStart = addDays(today, -6)
  const occupancy = useApiResource((signal) => getOccupancy({}, { signal }), 'occupancy')
  const todaySummary = useApiResource((signal) => getReportSummary({ from: today, to: today }, { signal }), `today|${today}`)
  const week = useApiResource((signal) => getReportSummary({ from: weekStart, to: today }, { signal }), `week|${today}`)

  useAutoRefresh(() => {
    occupancy.reload()
    todaySummary.reload()
    week.reload()
  }, OCCUPANCY_REFRESH_MS)

  const chartData = (week.data?.daily ?? []).map((point) => ({
    key: point.date,
    label: formatShortDate(point.date),
    title: formatDateOnly(point.date),
    value: point.visits ?? 0,
  }))

  return (
    <>
      <PageHeader
        title="Genel bakış"
        description="Binadaki anlık durum ve bugünün sayıları. Ekran 30 saniyede bir tazelenir."
        actions={
          occupancy.data && <span className="dashboard__updated">Son güncelleme {formatTime(occupancy.data.updatedAt)}</span>
        }
      />
      <div className="dashboard">
        <div className="dashboard__grid">
          <section className="card" aria-labelledby="dashboard-occupancy">
            <div className="card__head">
              <h2 id="dashboard-occupancy" className="card__title">Şu an binada</h2>
            </div>
            <div className="card__body report-section">
              <OccupancyPanel occupancy={occupancy} />
            </div>
          </section>
          <section className="card" aria-labelledby="dashboard-today">
            <div className="card__head">
              <h2 id="dashboard-today" className="card__title">Bugün</h2>
            </div>
            <div className="card__body">
              <TodayPanel today={todaySummary} />
            </div>
          </section>
        </div>
        <section className="card" aria-labelledby="dashboard-week">
          <div className="card__head">
            <h2 id="dashboard-week" className="card__title">Son 7 gün</h2>
            <Link to="/admin/reports" className="btn btn-text btn-text--primary">Raporlara git</Link>
          </div>
          <div className="card__body">
            {week.error && !week.data ? (
              <ErrorState error={week.error} onRetry={week.reload} />
            ) : week.data ? (
              <ColumnChart title="Günlük ziyaret (planlanan gün)" data={chartData} />
            ) : (
              <LoadingState rows={4} label="Grafik yükleniyor…" />
            )}
          </div>
        </section>
      </div>
    </>
  )
}
