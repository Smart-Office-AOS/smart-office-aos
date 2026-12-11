
jest.mock('../src/config/prisma', () => ({
  $transaction: jest.fn(),
  department: {
    findMany: jest.fn(),
  },
  visit: {
    findMany: jest.fn(),
    count: jest.fn(),
    findFirst: jest.fn(),
  },
}));

const prisma = require('../src/config/prisma');
const visitService = require('../src/services/visitService');

const EMPLOYEE_ID = '11111111-1111-4111-8111-111111111111';
const MANAGER_ID = '22222222-2222-4222-8222-222222222222';
const DEPARTMENT_ID = '33333333-3333-4333-8333-333333333333';
const VISIT_ID = '44444444-4444-4444-8444-444444444444';

describe('Visit Service - Role Based Access', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    prisma.visit.findMany.mockResolvedValue([]);
    prisma.visit.count.mockResolvedValue(0);
    prisma.visit.findFirst.mockResolvedValue({
      id: VISIT_ID,
      status: 'PLANNED',
    });

    prisma.department.findMany.mockResolvedValue([
      { id: DEPARTMENT_ID },
    ]);

    prisma.$transaction.mockImplementation(async (operations) => {
      return Promise.all(operations);
    });
  });

  describe('EMPLOYEE', () => {
    test('Yalnızca kendi ziyaretlerini listelemeli', async () => {
      await visitService.listVisits(
        {},
        {
          id: EMPLOYEE_ID,
          roles: ['EMPLOYEE'],
        }
      );

      expect(prisma.visit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [{ hostId: EMPLOYEE_ID }],
          },
        })
      );
    });

    test('Ziyaret detayında kendi hostId değeriyle sorgulama yapmalı', async () => {
      await visitService.getVisitById(VISIT_ID, {
        id: EMPLOYEE_ID,
        roles: ['EMPLOYEE'],
      });

      expect(prisma.visit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: VISIT_ID,
            hostId: EMPLOYEE_ID,
          },
        })
      );
    });
  });

  describe('DEPT_MANAGER', () => {
    test('Yalnızca yönettiği departmanların ziyaretlerini listelemeli', async () => {
      await visitService.listVisits(
        {},
        {
          id: MANAGER_ID,
          roles: ['DEPT_MANAGER'],
        }
      );

      expect(prisma.department.findMany).toHaveBeenCalledWith({
        where: {
          managerId: MANAGER_ID,
        },
        select: {
          id: true,
        },
      });

      expect(prisma.visit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { hostId: MANAGER_ID },
                  { host: { departmentId: { in: [DEPARTMENT_ID] } } },
                ],
              },
            ],
          },
        })
      );
    });

    test('Ziyaret detayında departman kapsamını uygulamalı', async () => {
      await visitService.getVisitById(VISIT_ID, {
        id: MANAGER_ID,
        roles: ['DEPT_MANAGER'],
      });

      expect(prisma.visit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: VISIT_ID,
            OR: [
              { hostId: MANAGER_ID },
              { host: { departmentId: { in: [DEPARTMENT_ID] } } },
            ],
          },
        })
      );
    });
  });

  describe('ADMIN and RECEPTION', () => {
    test.each(['ADMIN', 'RECEPTION'])(
      '%s tüm ziyaretleri listeleyebilmeli',
      async (role) => {
        await visitService.listVisits(
          {},
          {
            id: EMPLOYEE_ID,
            roles: [role],
          }
        );

        expect(prisma.visit.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { AND: [{}] },
          })
        );

        expect(prisma.department.findMany).not.toHaveBeenCalled();
      }
    );
  });

  describe('Authentication and authorization', () => {
    test('Kimliği olmayan kullanıcı için 401 dönmeli', async () => {
      await expect(
        visitService.listVisits({}, null)
      ).rejects.toMatchObject({
        statusCode: 401,
        code: 'UNAUTHENTICATED',
      });
    });

    test('Yetkisiz rol için 403 dönmeli', async () => {
      await expect(
        visitService.listVisits(
          {},
          {
            id: EMPLOYEE_ID,
            roles: ['UNKNOWN'],
          }
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    });
  });
});
