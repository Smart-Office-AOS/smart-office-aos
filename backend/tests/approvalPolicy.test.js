// #101, #102 — LEA-03: kimse kendi talebine karar veremez, yöneticinin talebine yalnızca ADMIN
const { assertCanDecide } = require('../src/services/approvalPolicy');

const notFound = Object.assign(new Error('yok'), { statusCode: 404, code: 'NOT_FOUND' });
const db = { department: { findMany: jest.fn().mockResolvedValue([{ id: 'dep-it' }]) } };

const employee = { id: 'emp', departmentId: 'dep-it', roles: ['EMPLOYEE'] };
const managerRequester = { id: 'mgr2', departmentId: 'dep-it', roles: [{ role: { name: 'DEPT_MANAGER' } }] };
const outsider = { id: 'emp2', departmentId: 'dep-hr', roles: ['EMPLOYEE'] };

const MANAGER = { id: 'mgr', roles: ['DEPT_MANAGER'] };
const ADMIN = { id: 'adm', roles: ['ADMIN'] };

describe('approvalPolicy.assertCanDecide', () => {
  test('yönetici kendi departmanındaki çalışana karar verebilir', async () => {
    await expect(assertCanDecide(MANAGER, employee, notFound, db)).resolves.toBeUndefined();
  });
  test('kendi talebine karar veremez (ADMIN dahil)', async () => {
    await expect(assertCanDecide(ADMIN, { ...employee, id: 'adm' }, notFound, db)).rejects.toMatchObject({ code: 'SELF_APPROVAL_FORBIDDEN' });
    await expect(assertCanDecide(MANAGER, { ...employee, id: 'mgr' }, notFound, db)).rejects.toMatchObject({ code: 'SELF_APPROVAL_FORBIDDEN' });
  });
  test('yöneticinin talebine yönetici karar veremez, ADMIN verebilir', async () => {
    await expect(assertCanDecide(MANAGER, managerRequester, notFound, db)).rejects.toMatchObject({ code: 'ADMIN_APPROVAL_REQUIRED' });
    await expect(assertCanDecide(ADMIN, managerRequester, notFound, db)).resolves.toBeUndefined();
  });
  test('başka departman ve çalışan rolü: 404', async () => {
    await expect(assertCanDecide(MANAGER, outsider, notFound, db)).rejects.toBe(notFound);
    await expect(assertCanDecide({ id: 'x', roles: ['EMPLOYEE'] }, employee, notFound, db)).rejects.toBe(notFound);
  });
});
