// #43 — Rol bazlı erişim (RBAC): her rol için menü ve sayfa yetkileri
import { describe, expect, it } from 'vitest'
import { NAV_SECTIONS, canAccessPath, sectionsForRoles } from './navigation'
import { PAGE_COMPONENTS } from './App'
import { homePathFor } from './auth/roles'

const sectionIds = (roles) => sectionsForRoles(roles).map((section) => section.id)

describe('rol bazlı menü ve yetki', () => {
  it('ADMIN: yönetim + resepsiyon + kişisel bölümlerini görür', () => {
    expect(sectionIds(['ADMIN'])).toEqual(['admin', 'reception', 'portal'])
    expect(homePathFor(['ADMIN'])).toBe('/admin')
    expect(canAccessPath(['ADMIN'], '/admin/users')).toBe(true)
    expect(canAccessPath(['ADMIN'], '/manager/approvals')).toBe(false)
  })

  it('RECEPTION: resepsiyon + kişisel; yönetim sayfalarına erişemez', () => {
    expect(sectionIds(['RECEPTION'])).toEqual(['reception', 'portal'])
    expect(homePathFor(['RECEPTION'])).toBe('/reception')
    expect(canAccessPath(['RECEPTION'], '/reception/scan')).toBe(true)
    expect(canAccessPath(['RECEPTION'], '/admin/users')).toBe(false)
  })

  it('DEPT_MANAGER: departmanım + kişisel; resepsiyon ve yönetime erişemez', () => {
    expect(sectionIds(['DEPT_MANAGER'])).toEqual(['manager', 'portal'])
    expect(homePathFor(['DEPT_MANAGER'])).toBe('/portal/invitations')
    expect(canAccessPath(['DEPT_MANAGER'], '/manager/approvals')).toBe(true)
    expect(canAccessPath(['DEPT_MANAGER'], '/reception')).toBe(false)
    expect(canAccessPath(['DEPT_MANAGER'], '/admin')).toBe(false)
  })

  it('EMPLOYEE: yalnızca kişisel bölüm', () => {
    expect(sectionIds(['EMPLOYEE'])).toEqual(['portal'])
    expect(homePathFor(['EMPLOYEE'])).toBe('/portal/invitations')
    expect(canAccessPath(['EMPLOYEE'], '/portal/leave')).toBe(true)
    expect(canAccessPath(['EMPLOYEE'], '/admin')).toBe(false)
    expect(canAccessPath(['EMPLOYEE'], '/manager/approvals')).toBe(false)
  })

  it('çoklu rolde bölümler birleşir', () => {
    expect(sectionIds(['DEPT_MANAGER', 'RECEPTION'])).toEqual(['reception', 'manager', 'portal'])
  })

  it('rolü olmayan ya da bilinmeyen adres erişilemez', () => {
    expect(sectionIds([])).toEqual([])
    expect(canAccessPath(['ADMIN'], '/olmayan-sayfa')).toBe(false)
  })

  // #153: ADMIN'in menüsünde aynı iş iki kez görünmez; adres erişimi değişmez.
  it('ADMIN menüsünde "Acil durum" tek kez görünür; resepsiyon ekranına adresle erişebilir', () => {
    const labels = (roles) => sectionsForRoles(roles).flatMap((section) => section.items.map((item) => item.label))
    expect(labels(['ADMIN']).filter((label) => label === 'Acil durum')).toHaveLength(1)
    expect(labels(['RECEPTION'])).toContain('Acil durum')
    expect(canAccessPath(['ADMIN'], '/reception/emergency')).toBe(true)
    // Tekrarlanan tek ad "Raporlar": yönetim ve resepsiyon raporları farklı sayfalardır.
    const all = labels(['ADMIN'])
    const repeated = [...new Set(all.filter((label, index) => all.indexOf(label) !== index))]
    expect(repeated).toEqual(['Raporlar'])
  })

  // #160 uzman incelemesi: menüdeki her bağlantı yapılmış bir ekrana gider.
  it('menüde "Bu ekran hazırlanıyor" sayfasına giden bağlantı yoktur', () => {
    const paths = NAV_SECTIONS.flatMap((section) => section.items.map((item) => item.path))
    expect(paths.filter((path) => !PAGE_COMPONENTS[path])).toEqual([])
    expect(paths).not.toContain('/portal')
    expect(canAccessPath(['EMPLOYEE'], homePathFor(['EMPLOYEE']))).toBe(true)
    expect(canAccessPath(['DEPT_MANAGER'], homePathFor(['DEPT_MANAGER']))).toBe(true)
  })
})
