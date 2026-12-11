// Rezerve edilebilir oda ve masalar (Hafta 5, RES-01, K15)
// Kaynak silinmez: geçmiş rezervasyonlar ona bağlıdır. Kullanım dışına alınır.
const prisma = require('../config/prisma');
const auditService = require('./auditService');
const { httpError } = require('./approvalPolicy');

const notFound = () => httpError(404, 'RESOURCE_NOT_FOUND', 'Oda ya da masa bulunamadı.');

function serialize(resource) {
  return {
    id: resource.id,
    name: resource.name,
    type: resource.type,
    capacity: resource.capacity,
    location: resource.location,
    equipment: resource.equipment ?? [],
    status: resource.status,
    createdAt: resource.createdAt,
    updatedAt: resource.updatedAt,
  };
}

// Ekipman adlarını sadeleştirir: boşlukları kırpar, tekrarları atar.
function normalizeEquipment(list) {
  if (!list) return list;
  const seen = new Set();
  return list
    .map((item) => item.trim())
    .filter((item) => {
      const key = item.toLocaleLowerCase('tr-TR');
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function list({ type, status, minCapacity, equipment } = {}) {
  const resources = await prisma.resource.findMany({
    where: {
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
      ...(minCapacity ? { capacity: { gte: minCapacity } } : {}),
      ...(equipment ? { equipment: { has: equipment } } : {}),
    },
    orderBy: [{ type: 'asc' }, { name: 'asc' }],
  });
  return resources.map(serialize);
}

async function getById(id) {
  const resource = await prisma.resource.findUnique({ where: { id } });
  if (!resource) throw notFound();
  return serialize(resource);
}

function nameTaken(error) {
  if (error.code === 'P2002') return httpError(409, 'RESOURCE_NAME_TAKEN', 'Bu adla bir oda ya da masa zaten var.');
  return error;
}

async function create(actor, data) {
  try {
    const resource = await prisma.$transaction(async (tx) => {
      const created = await tx.resource.create({
        data: { ...data, equipment: normalizeEquipment(data.equipment) ?? [] },
      });
      await auditService.recordFor(tx, actor, {
        action: auditService.AUDIT_ACTIONS.RESOURCE_CREATED,
        entityType: auditService.ENTITY_TYPES.RESOURCE,
        entityId: created.id,
        metadata: { name: created.name, type: created.type, capacity: created.capacity },
      });
      return created;
    });
    return { resource: serialize(resource) };
  } catch (error) {
    throw nameTaken(error);
  }
}

// Bakıma / kullanım dışına alınırken ileri tarihli aktif rezervasyonlar iptal EDİLMEZ;
// sayısı döner ve iptal kararı yöneticide kalır (K15: yeni rezervasyon alınmaz).
async function update(actor, id, data, now = new Date()) {
  try {
    const resource = await prisma.$transaction(async (tx) => {
      const before = await tx.resource.findUnique({ where: { id } });
      if (!before) throw notFound();

      const updated = await tx.resource.update({
        where: { id },
        data: { ...data, ...(data.equipment ? { equipment: normalizeEquipment(data.equipment) } : {}) },
      });

      const changes = Object.fromEntries(
        Object.keys(data)
          .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(updated[key]))
          .map((key) => [key, { from: before[key], to: updated[key] }])
      );
      if (Object.keys(changes).length > 0) {
        await auditService.recordFor(tx, actor, {
          action: auditService.AUDIT_ACTIONS.RESOURCE_UPDATED,
          entityType: auditService.ENTITY_TYPES.RESOURCE,
          entityId: id,
          metadata: { name: updated.name, changes },
        });
      }
      return updated;
    });

    const upcomingReservations =
      resource.status === 'AVAILABLE'
        ? 0
        : await prisma.reservation.count({ where: { resourceId: id, status: 'ACTIVE', endAt: { gt: now } } });

    return { resource: serialize(resource), upcomingReservations };
  } catch (error) {
    throw nameTaken(error);
  }
}

module.exports = { list, getById, create, update, serialize };
