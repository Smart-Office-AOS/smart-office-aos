// İzin ve düzeltme talepleri için ortak onay kuralları (LEA-02, LEA-03, SEC-01, SEC-02).
//  - Kimse kendi talebine karar veremez.
//  - Departman yöneticisi yalnızca yönettiği departmandaki çalışanların talebine karar verir.
//  - Yönetici (DEPT_MANAGER) ya da ADMIN rolündeki birinin talebine yalnızca ADMIN karar verir.
//  - Kapsam dışındaki talep yokmuş gibi davranılır (404).
const prisma = require('../config/prisma');

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

const isAdmin = (viewer) => (viewer?.roles ?? []).includes('ADMIN');
const isManager = (viewer) => (viewer?.roles ?? []).includes('DEPT_MANAGER');

async function managedDepartmentIds(userId, db = prisma) {
  const departments = await db.department.findMany({ where: { managerId: userId }, select: { id: true } });
  return departments.map((department) => department.id);
}

// Liste sorguları için kullanıcı filtresi: ADMIN tümü, yönetici kendi departmanları.
async function reviewableUsersWhere(viewer, db = prisma) {
  if (isAdmin(viewer)) return {};
  if (isManager(viewer)) {
    return { departmentId: { in: await managedDepartmentIds(viewer.id, db) } };
  }
  throw httpError(403, 'FORBIDDEN', 'Bu işlem için yetkiniz bulunmuyor.');
}

function requesterRoles(requester) {
  return (requester.roles ?? []).map((item) => item.role?.name ?? item);
}

// requester: { id, departmentId, roles: [{ role: { name } }] | ['ROLE'] }
async function assertCanDecide(viewer, requester, notFound, db = prisma) {
  if (!isAdmin(viewer) && !isManager(viewer)) throw notFound;

  if (viewer.id === requester.id) {
    throw httpError(403, 'SELF_APPROVAL_FORBIDDEN', 'Kendi talebiniz hakkında karar veremezsiniz.');
  }
  if (isAdmin(viewer)) return;

  const managed = await managedDepartmentIds(viewer.id, db);
  if (!requester.departmentId || !managed.includes(requester.departmentId)) throw notFound;

  const roles = requesterRoles(requester);
  if (roles.includes('DEPT_MANAGER') || roles.includes('ADMIN')) {
    throw httpError(403, 'ADMIN_APPROVAL_REQUIRED', 'Yöneticilerin taleplerini yalnızca sistem yöneticisi onaylayabilir.');
  }
}

// Yeni talep kime bildirilir: çalışan -> departman yöneticisi; yönetici/admin ya da
// yöneticisi olmayan departman -> aktif ADMIN'ler. Talep sahibi listeden çıkarılır.
// link: alıcının açabildiği onay ekranı (ADMIN'in DEPT_MANAGER rolü olmayabilir).
const MANAGER_APPROVALS_LINK = '/manager/approvals';
const ADMIN_APPROVALS_LINK = '/admin/approvals';

async function approversFor(requester, db = prisma) {
  const roles = requesterRoles(requester);

  if (!roles.includes('DEPT_MANAGER') && !roles.includes('ADMIN') && requester.departmentId) {
    const department = await db.department.findUnique({
      where: { id: requester.departmentId },
      select: { manager: { select: { id: true, status: true } } },
    });
    const managerId = department?.manager?.status === 'ACTIVE' ? department.manager.id : null;
    if (managerId && managerId !== requester.id) {
      return { ids: [managerId], link: MANAGER_APPROVALS_LINK };
    }
  }

  const admins = await db.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { name: 'ADMIN' } } } },
    select: { id: true },
  });

  return {
    ids: admins.map((admin) => admin.id).filter((id) => id !== requester.id),
    link: ADMIN_APPROVALS_LINK,
  };
}

module.exports = {
  httpError,
  isAdmin,
  isManager,
  managedDepartmentIds,
  reviewableUsersWhere,
  assertCanDecide,
  approversFor,
};
