const passwordHasher = require('./passwordHasher');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const accountTokenService = require('./accountTokenService');
const visitService = require('./visitService');

const { AUDIT_ACTIONS, ENTITY_TYPES } = auditService;

const PASSWORD_HASH_ROUNDS = 12;
const ADMIN_ROLE = 'ADMIN';
const MANAGER_ROLE = 'DEPT_MANAGER';
const MAX_TX_RETRIES = 3;

const userInclude = {
  roles: { include: { role: true } },
  department: { select: { id: true, name: true } },
};

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Parola hash'i ve iç ilişki yapısı dışarı verilmez.
function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    roles: user.roles.map((item) => item.role.name),
    department: user.department || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

// Son aktif ADMIN kontrolü eşzamanlı isteklerde aşılamasın diye
// Serializable işlem içinde yapılır; çakışmada işlem yeniden denenir.
async function runSerializable(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (error.code !== 'P2034') {
        throw error;
      }
      if (attempt >= MAX_TX_RETRIES) {
        throw httpError(409, 'İşlem çakıştı, lütfen tekrar deneyin.');
      }
    }
  }
}

function countOtherActiveAdmins(tx, userId) {
  return tx.user.count({
    where: {
      id: { not: userId },
      status: 'ACTIVE',
      roles: { some: { role: { name: ADMIN_ROLE } } },
    },
  });
}

async function resolveRoleIds(tx, roleNames) {
  const roles = await tx.role.findMany({ where: { name: { in: roleNames } } });

  if (roles.length !== roleNames.length) {
    throw httpError(400, 'Geçersiz rol.');
  }

  return roles.map((role) => role.id);
}

async function assertDepartmentExists(tx, departmentId) {
  if (!departmentId) return;

  const department = await tx.department.findUnique({ where: { id: departmentId } });

  if (!department) {
    throw httpError(400, 'Departman bulunamadı.');
  }
}

function audit(tx, { actor, action, entityId, metadata }) {
  return auditService.recordFor(tx, actor, {
    action,
    entityType: ENTITY_TYPES.USER,
    entityId,
    metadata,
  });
}

// Departman yöneticisi aktif, DEPT_MANAGER rollü ve departmanın üyesi olmalıdır.
// Kullanıcı bu koşullardan birini kaybettiğinde yönettiği departmanlarda yöneticilik
// düşürülür ve her departman için denetim kaydı yazılır.
async function releaseManagedDepartments(tx, { userId, actor, reason, exceptDepartmentId }) {
  const where = { managerId: userId };

  if (exceptDepartmentId) {
    where.id = { not: exceptDepartmentId };
  }

  const departments = await tx.department.findMany({ where, select: { id: true } });

  if (departments.length === 0) {
    return;
  }

  await tx.department.updateMany({
    where: { id: { in: departments.map((department) => department.id) } },
    data: { managerId: null },
  });

  for (const department of departments) {
    await auditService.recordFor(tx, actor, {
      action: AUDIT_ACTIONS.DEPARTMENT_MANAGER_CHANGED,
      entityType: ENTITY_TYPES.DEPARTMENT,
      entityId: department.id,
      metadata: { from: userId, to: null, reason },
    });
  }
}

function mapUniqueEmailError(error) {
  if (error.code === 'P2002') {
    return httpError(409, 'Bu e-posta adresi zaten kayıtlı.');
  }
  return error;
}

async function listUsers({ page, limit, search, status }) {
  const where = {};

  if (status) {
    where.status = status;
  }

  if (search) {
    where.OR = ['email', 'firstName', 'lastName'].map((field) => ({
      [field]: { contains: search, mode: 'insensitive' },
    }));
  }

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      include: userInclude,
      // id son sıralama ölçütü: eşit adlarda sıra sabit kalır, sayfalar örtüşmez.
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    data: users.map(toPublicUser),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

async function getUser(id) {
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });

  if (!user) {
    throw httpError(404, 'Kullanıcı bulunamadı.');
  }

  return toPublicUser(user);
}

// Oturum açmış kullanıcının kendi bilgisi (GET /users/me). Biçim giriş yanıtındaki
// kullanıcıyla aynıdır; frontend sayfa yenilendiğinde oturumu bununla geri yükler.
// Hesap silinmiş veya pasife alınmışsa token henüz geçerli olsa bile 401 döner.
async function getCurrentUser(id) {
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });

  if (!user || user.status !== 'ACTIVE') {
    throw httpError(401, 'Oturum geçersiz.');
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles.map((item) => item.role.name),
    department: user.department?.name || null,
  };
}

async function createUser(input, actor) {
  const { password, roles, ...profile } = input;
  const email = profile.email.trim().toLowerCase();
  const passwordHash = await passwordHasher.hash(password, PASSWORD_HASH_ROUNDS);

  try {
    // Yeni hesap doğrulanmamış başlar; doğrulama bağlantısı işlem bittikten sonra e-postayla gider (K22).
    const { user: created, sendVerification } = await prisma.$transaction(async (tx) => {
      await assertDepartmentExists(tx, profile.departmentId);
      const roleIds = await resolveRoleIds(tx, roles);

      const user = await tx.user.create({
        data: {
          ...profile,
          email,
          passwordHash,
          roles: { create: roleIds.map((roleId) => ({ roleId })) },
        },
        include: userInclude,
      });

      await audit(tx, {
        actor,
        action: 'USER_CREATED',
        entityId: user.id,
        metadata: { roles },
      });

      return {
        user: toPublicUser(user),
        sendVerification: await accountTokenService.prepareVerification(tx, {
          user,
          actor,
          reason: 'USER_CREATED',
        }),
      };
    });

    sendVerification();
    return created;
  } catch (error) {
    throw mapUniqueEmailError(error);
  }
}

async function updateUser(id, changes, actor) {
  const data = { ...changes };

  if (data.email) {
    data.email = data.email.trim().toLowerCase();
  }

  const fields = Object.keys(data);

  try {
    const { user: updated, sendVerification } = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id } });

      if (!existing) {
        throw httpError(404, 'Kullanıcı bulunamadı.');
      }

      await assertDepartmentExists(tx, data.departmentId);

      // E-posta değişirse doğrulama sıfırlanır ve yeni adrese bağlantı gider (K22).
      const emailChanged = Boolean(data.email) && data.email !== existing.email;
      const user = await tx.user.update({
        where: { id },
        data: emailChanged ? { ...data, emailVerifiedAt: null } : data,
        include: userInclude,
      });

      // Başka departmana taşınan ya da departmandan çıkarılan kullanıcı eski departmanını yönetemez.
      if ('departmentId' in data && data.departmentId !== existing.departmentId) {
        await releaseManagedDepartments(tx, {
          userId: id,
          actor,
          reason: 'DEPARTMENT_CHANGED',
          exceptDepartmentId: data.departmentId,
        });
      }

      await audit(tx, {
        actor,
        action: 'USER_UPDATED',
        entityId: id,
        metadata: { fields },
      });

      return {
        user: toPublicUser(user),
        sendVerification: emailChanged
          ? await accountTokenService.prepareVerification(tx, { user, actor, reason: 'EMAIL_CHANGED' })
          : () => {},
      };
    });

    sendVerification();
    return updated;
  } catch (error) {
    throw mapUniqueEmailError(error);
  }
}

async function setUserStatus(id, status, actor) {
  if (id === actor.id && status === 'INACTIVE') {
    throw httpError(409, 'Kendi hesabınızı pasife alamazsınız.');
  }

  return runSerializable(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id }, include: userInclude });

    if (!existing) {
      throw httpError(404, 'Kullanıcı bulunamadı.');
    }

    if (existing.status === status) {
      return toPublicUser(existing);
    }

    const isAdmin = existing.roles.some((item) => item.role.name === ADMIN_ROLE);

    if (status === 'INACTIVE' && isAdmin && (await countOtherActiveAdmins(tx, id)) === 0) {
      throw httpError(409, 'Son aktif ADMIN pasife alınamaz.');
    }

    const user = await tx.user.update({ where: { id }, data: { status }, include: userInclude });

    // Pasife alınan kullanıcının açık oturumları hemen kapatılır ve yöneticilikleri düşer.
    if (status === 'INACTIVE') {
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await releaseManagedDepartments(tx, { userId: id, actor, reason: 'USER_DEACTIVATED' });
      await visitService.cancelPlannedVisitsOfHost(tx, id, actor);
    }

    await audit(tx, {
      actor,
      action: 'USER_STATUS_CHANGED',
      entityId: id,
      metadata: { from: existing.status, to: status },
    });

    return toPublicUser(user);
  });
}

async function setUserRoles(id, roles, actor) {
  const removesAdmin = !roles.includes(ADMIN_ROLE);

  if (id === actor.id && removesAdmin) {
    throw httpError(409, 'Kendi ADMIN rolünüzü kaldıramazsınız.');
  }

  return runSerializable(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id }, include: userInclude });

    if (!existing) {
      throw httpError(404, 'Kullanıcı bulunamadı.');
    }

    const previousRoles = existing.roles.map((item) => item.role.name);
    const wasActiveAdmin = existing.status === 'ACTIVE' && previousRoles.includes(ADMIN_ROLE);

    if (wasActiveAdmin && removesAdmin && (await countOtherActiveAdmins(tx, id)) === 0) {
      throw httpError(409, 'Son aktif ADMIN rolü kaldırılamaz.');
    }

    const roleIds = await resolveRoleIds(tx, roles);

    await tx.userRole.deleteMany({ where: { userId: id } });
    await tx.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: id, roleId })) });

    if (previousRoles.includes(MANAGER_ROLE) && !roles.includes(MANAGER_ROLE)) {
      await releaseManagedDepartments(tx, { userId: id, actor, reason: 'ROLE_REMOVED' });
    }

    await audit(tx, {
      actor,
      action: 'USER_ROLES_CHANGED',
      entityId: id,
      metadata: { from: previousRoles, to: roles },
    });

    const user = await tx.user.findUnique({ where: { id }, include: userInclude });
    return toPublicUser(user);
  });
}

module.exports = {
  listUsers,
  getUser,
  getCurrentUser,
  createUser,
  updateUser,
  setUserStatus,
  setUserRoles,
};
