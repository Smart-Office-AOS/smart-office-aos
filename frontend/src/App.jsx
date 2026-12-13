import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import AuthProvider from './auth/AuthProvider'
import { useAuth } from './auth/AuthContext'
import { RequireAuth, RequireRole } from './auth/guards'
import { homePathFor } from './auth/roles'
import { NAV_SECTIONS } from './navigation'
import AppShell from './components/AppShell'
import { NotFoundState } from './components/PageStates'
import LoginPage from './pages/LoginPage'
import ForgotPasswordPage from './pages/account/ForgotPasswordPage'
import ResetPasswordPage from './pages/account/ResetPasswordPage'
import VerifyEmailPage from './pages/account/VerifyEmailPage'
import PlaceholderPage from './pages/PlaceholderPage'
import UsersPage from './pages/admin/UsersPage'
import DepartmentsPage from './pages/admin/DepartmentsPage'
import AuditLogPage from './pages/admin/AuditLogPage'
import ResourcesPage from './pages/admin/ResourcesPage'
import InvitationsPage from './pages/portal/InvitationsPage'
import TodayVisitsPage from './pages/reception/TodayVisitsPage'
import QrScanPage from './pages/reception/QrScanPage'
import WalkInPage from './pages/reception/WalkInPage'
import AttendanceReviewsPage from './pages/reception/AttendanceReviewsPage'
import AttendancePage from './pages/portal/AttendancePage'
import LeavePage from './pages/portal/LeavePage'
import NotificationsPage from './pages/portal/NotificationsPage'
import ApprovalsPage from './pages/manager/ApprovalsPage'
import ParcelsPage from './pages/reception/ParcelsPage'
import MyParcelsPage from './pages/portal/ParcelsPage'
import ReservationsPage from './pages/portal/ReservationsPage'
import KioskPage from './pages/kiosk/KioskPage'
import AttendanceDisplayPage from './pages/kiosk/AttendanceDisplayPage'
import ToastProvider from './components/ToastProvider'
import DashboardPage from './pages/reports/DashboardPage'
import ReportsPage from './pages/reports/ReportsPage'
import EmergencyPage from './pages/emergency/EmergencyPage'
import MyDataRequestsPage from './pages/privacy/MyDataRequestsPage'
import AdminDataRequestsPage from './pages/privacy/AdminDataRequestsPage'
import VisitorDataRequestPage from './pages/privacy/VisitorDataRequestPage'

// Hazır olan ekranlar burada adreslerine bağlanır; listede olmayanlar
// "Bu ekran hazırlanıyor" sayfasını gösterir.
export const PAGE_COMPONENTS = {
  '/admin': DashboardPage,
  '/admin/reports': ReportsPage,
  '/manager/reports': ReportsPage,
  '/reception/reports': ReportsPage,
  '/admin/users': UsersPage,
  '/admin/departments': DepartmentsPage,
  '/admin/audit-log': AuditLogPage,
  '/admin/resources': ResourcesPage,
  '/admin/approvals': ApprovalsPage,
  '/manager/approvals': ApprovalsPage,
  '/portal/invitations': InvitationsPage,
  '/portal/attendance': AttendancePage,
  '/portal/leave': LeavePage,
  '/portal/notifications': NotificationsPage,
  '/reception': TodayVisitsPage,
  '/reception/scan': QrScanPage,
  '/reception/walk-ins': WalkInPage,
  '/reception/attendance-reviews': AttendanceReviewsPage,
  '/reception/packages': ParcelsPage,
  '/portal/packages': MyParcelsPage,
  '/portal/reservations': ReservationsPage,
  '/admin/emergency': EmergencyPage,
  '/reception/emergency': EmergencyPage,
  '/portal/data-requests': MyDataRequestsPage,
  '/admin/data-requests': AdminDataRequestsPage,
  '/reception/data-requests': VisitorDataRequestPage,
}

// "/" adresi: kullanıcıyı rolüne göre kendi ana sayfasına gönder.
function HomeRedirect() {
  const { roles } = useAuth()
  return <Navigate to={homePathFor(roles)} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            {/* Hesap bağlantıları (Hafta 7): oturum gerektirmez */}
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            {/* Kiosk: kullanıcı oturumu yok, cihaz anahtarıyla çalışır (issue #104) */}
            <Route path="/kiosk" element={<KioskPage />} />
            <Route path="/kiosk/devam" element={<AttendanceDisplayPage />} />

            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<HomeRedirect />} />
              {/* Eski "/portal" bağlantıları (e-postalar, yer imleri) kullanıcının ana sayfasına gider. */}
              <Route path="/portal" element={<HomeRedirect />} />

              {NAV_SECTIONS.flatMap((section) =>
                section.items.map((item) => {
                  const Page = PAGE_COMPONENTS[item.path]
                  return (
                    <Route
                      key={item.path}
                      path={item.path}
                      element={
                        <RequireRole roles={section.roles}>
                          {Page ? <Page /> : <PlaceholderPage title={item.label} sectionTitle={section.title} />}
                        </RequireRole>
                      }
                    />
                  )
                }),
              )}

              <Route path="*" element={<NotFoundState />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
