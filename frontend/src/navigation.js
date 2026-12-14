// Uygulamadaki tüm sayfalar ve menü yapısı tek yerde.
// Kaynak: docs/ui/ekran-icerik-listesi.md (her bölümün "Menü" satırı).
// Bir bölümü yalnızca `roles` listesindeki rollerden birine sahip kullanıcı görür.
// `hideInMenuFor`: sayfa bu rollerden birine sahip kullanıcının menüsünde gösterilmez
// (aynı işin kendi bölümünde bağlantısı varsa tekrarı önlemek için); adres erişimi değişmez.
// `tabLabel`: telefondaki alt sekmede sığmayan adın kısası (#176); tam ad erişilebilir ad olarak kalır.
// Yeni bir ekran eklemek için ilgili bölüme bir satır eklemek yeterlidir.
//
// Henüz yapılmamış ekranlar (kişisel ana sayfa, profil ve oturumlar, Ekibim, sistem ayarları)
// menüde gösterilmez; "Bu ekran hazırlanıyor" sayfasına giden bağlantı bırakılmaz (#160 uzman
// incelemesi). Ekran yapıldığında satırı buraya ve App.jsx'teki PAGE_COMPONENTS'a eklenir.

import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  Clock,
  DoorOpen,
  FileBarChart,
  LayoutDashboard,
  MapPinned,
  Mail,
  Package,
  QrCode,
  ScrollText,
  ShieldCheck,
  Siren,
  UserPlus,
  Users,
} from 'lucide-react'
import { ALL_ROLES, ROLES, hasAnyRole, homePathFor } from './auth/roles'

export const NAV_SECTIONS = [
  {
    id: 'admin',
    title: 'Yönetim',
    roles: [ROLES.ADMIN],
    items: [
      { path: '/admin', label: 'Genel bakış', icon: LayoutDashboard },
      { path: '/admin/users', label: 'Kullanıcılar', icon: Users },
      { path: '/admin/departments', label: 'Departmanlar', icon: Building2 },
      { path: '/admin/resources', label: 'Oda ve masalar', tabLabel: 'Oda/masa', icon: DoorOpen },
      { path: '/admin/reports', label: 'Raporlar', icon: BarChart3 },
      { path: '/admin/approvals', label: 'Onay bekleyenler', icon: ClipboardCheck },
      { path: '/admin/audit-log', label: 'Audit log', icon: ScrollText },
      { path: '/admin/emergency', label: 'Acil durum', icon: Siren },
      { path: '/admin/data-requests', label: 'KVKK talepleri', icon: ShieldCheck },
    ],
  },
  {
    id: 'reception',
    title: 'Resepsiyon',
    roles: [ROLES.RECEPTION, ROLES.ADMIN],
    items: [
      { path: '/reception', label: 'Bugünkü ziyaretler', tabLabel: 'Ziyaretler', icon: CalendarCheck },
      { path: '/reception/scan', label: 'QR tarama', icon: QrCode },
      { path: '/reception/walk-ins', label: 'Davetsiz kayıt', icon: UserPlus },
      { path: '/reception/attendance-reviews', label: 'Devam incelemesi', tabLabel: 'İnceleme', icon: MapPinned },
      { path: '/reception/packages', label: 'Kargo', icon: Package },
      { path: '/reception/reports', label: 'Raporlar', icon: FileBarChart },
      // ADMIN acil durumu Yönetim bölümündeki kendi ekranından yönetir.
      { path: '/reception/emergency', label: 'Acil durum', icon: Siren, hideInMenuFor: [ROLES.ADMIN] },
      { path: '/reception/data-requests', label: 'Ziyaretçi KVKK talebi', icon: ShieldCheck },
    ],
  },
  {
    id: 'manager',
    title: 'Departmanım',
    roles: [ROLES.DEPT_MANAGER],
    items: [
      { path: '/manager/approvals', label: 'Onay bekleyenler', icon: ClipboardCheck },
      { path: '/manager/reports', label: 'Departman raporları', icon: FileBarChart },
    ],
  },
  {
    id: 'portal',
    title: 'Kişisel',
    // Çalışan portalı: tüm roller kendi verileri için kullanır.
    roles: ALL_ROLES,
    items: [
      { path: '/portal/invitations', label: 'Davetlerim', icon: Mail },
      { path: '/portal/attendance', label: 'Devamım', icon: Clock },
      { path: '/portal/reservations', label: 'Rezervasyon', icon: CalendarDays },
      { path: '/portal/leave', label: 'İzin taleplerim', icon: CalendarOff },
      { path: '/portal/packages', label: 'Kargolarım', icon: Package },
      { path: '/portal/notifications', label: 'Bildirimler', icon: Bell },
      { path: '/portal/data-requests', label: 'KVKK taleplerim', icon: ShieldCheck },
    ],
  },
]

// Kullanıcının rollerine göre görünen menü bölümleri (çoklu rolde birleşim).
// hideInMenuFor ile gizlenen sayfalar listeden çıkarılır.
export function sectionsForRoles(userRoles) {
  return NAV_SECTIONS.filter((section) => hasAnyRole(userRoles, section.roles)).map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.hideInMenuFor || !hasAnyRole(userRoles, item.hideInMenuFor)),
  }))
}

// Verilen adrese ait sayfa ve bölüm; bilinmeyen adreste null.
export function findPage(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  for (const section of NAV_SECTIONS) {
    const item = section.items.find((entry) => entry.path === normalized)
    if (item) return { section, item }
  }
  return null
}

export function canAccessPath(userRoles, pathname) {
  const page = findPage(pathname)
  return Boolean(page) && hasAnyRole(userRoles, page.section.roles)
}

// Telefonda alt sekme çubuğu: kullanıcının ana bölümünden ilk 4 sayfa.
// Geri kalanı "Menü" sekmesiyle açılan çekmecededir.
export function bottomTabsForRoles(userRoles) {
  const home = findPage(homePathFor(userRoles))
  return home ? home.section.items.slice(0, 4) : []
}
