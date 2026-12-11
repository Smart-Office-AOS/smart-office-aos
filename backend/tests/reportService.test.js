// Hafta 6 — rapor servisinin saf parçaları ve XLSX yazıcısı (birim)
const { unzipSync, strFromU8 } = require('fflate');
const { parseRange, roomUtilization, resolveScope } = require('../src/services/reportService');
const { buildXlsx, columnName } = require('../src/utils/xlsxWriter');

describe('parseRange', () => {
  const now = new Date('2026-12-11T21:30:00Z'); // İstanbul'da 12 Aralık 00:30

  test('varsayılan: İstanbul gününe göre bugün dahil son 7 gün', () => {
    const range = parseRange({}, now);
    expect(range).toMatchObject({ from: '2026-12-06', to: '2026-12-12', days: 7 });
    expect(range.start.toISOString()).toBe('2026-12-05T21:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-12T21:00:00.000Z');
    expect(range.dates).toHaveLength(7);
  });

  test('ters aralık ve 92 günden uzun aralık reddedilir', () => {
    expect(() => parseRange({ from: '2026-12-10', to: '2026-12-01' })).toThrow(
      expect.objectContaining({ code: 'INVALID_RANGE' })
    );
    expect(() => parseRange({ from: '2026-01-01', to: '2026-04-03' })).toThrow(
      expect.objectContaining({ code: 'RANGE_TOO_LONG' })
    );
    expect(parseRange({ from: '2026-01-01', to: '2026-04-02' }).days).toBe(92);
  });
});

describe('roomUtilization (K18)', () => {
  const dates = ['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']; // Cum, Cmt, Paz, Pzt

  test('yalnızca iş günlerinin 08:00–18:00 aralığı sayılır', () => {
    const reservations = [
      // Cuma 07:00–09:00 İstanbul: yalnızca 08:00–09:00 (60 dk) sayılır
      { startAt: new Date('2026-11-06T04:00:00Z'), endAt: new Date('2026-11-06T06:00:00Z') },
      // Cumartesi: sayılmaz
      { startAt: new Date('2026-11-07T07:00:00Z'), endAt: new Date('2026-11-07T09:00:00Z') },
      // Pazartesi 17:00–19:00: 60 dk
      { startAt: new Date('2026-11-09T14:00:00Z'), endAt: new Date('2026-11-09T16:00:00Z') },
    ];
    expect(roomUtilization(reservations, 2, dates)).toEqual({
      reservedMinutes: 120,
      capacityMinutes: 2 * 2 * 600,
      rate: 0.05,
    });
  });

  test('oda yoksa ya da iş günü yoksa oran null', () => {
    expect(roomUtilization([], 0, dates).rate).toBeNull();
    expect(roomUtilization([], 3, ['2026-11-07', '2026-11-08']).rate).toBeNull();
  });
});

describe('resolveScope (K16)', () => {
  const db = {
    department: {
      findMany: jest.fn().mockResolvedValue([{ id: 'dep-a' }]),
      findUnique: jest.fn(({ where }) => Promise.resolve(['dep-a', 'dep-b'].includes(where.id) ? { id: where.id } : null)),
    },
  };

  test('rollere göre bölümler', async () => {
    const admin = await resolveScope({ id: 'u', roles: ['ADMIN'] }, {}, db);
    expect(Object.keys(admin.sections)).toEqual(['occupancy', 'visits', 'attendance', 'parcels', 'reservations']);

    const reception = await resolveScope({ id: 'u', roles: ['RECEPTION'] }, {}, db);
    expect(Object.keys(reception.sections)).toEqual(['occupancy', 'visits', 'parcels']);

    const manager = await resolveScope({ id: 'u', roles: ['DEPT_MANAGER'] }, {}, db);
    expect(manager.sections.attendance).toEqual({ departmentIds: ['dep-a'] });
    expect(manager.sections.parcels).toBeUndefined();
  });

  test('resepsiyon + yönetici: ziyaret şirket geneli, devam yalnızca departman', async () => {
    const both = await resolveScope({ id: 'u', roles: ['RECEPTION', 'DEPT_MANAGER'] }, {}, db);
    expect(both.sections.visits).toEqual({ departmentIds: null });
    expect(both.sections.attendance).toEqual({ departmentIds: ['dep-a'] });
  });

  test('çalışan 403; kapsam dışı departman 404', async () => {
    await expect(resolveScope({ id: 'u', roles: ['EMPLOYEE'] }, {}, db)).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      resolveScope({ id: 'u', roles: ['DEPT_MANAGER'] }, { departmentId: 'dep-b' }, db)
    ).rejects.toMatchObject({ statusCode: 404, code: 'DEPARTMENT_NOT_FOUND' });
  });
});

describe('buildXlsx', () => {
  test('sütun adları', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  test('metin kaçışlanır, sayı sayı kalır, formül gibi metin etkisizleştirilir', () => {
    const buffer = buildXlsx({
      sheet: 'Ziyaret raporu',
      columns: [{ header: 'Ad' }, { header: 'Süre (dk)' }, { header: 'Not' }],
      rows: [
        ['Şule <Güneş> & Ortağı', 45, '=HYPERLINK("http://example.com")'],
        ['Boş', null, ''],
      ],
    });
    const files = unzipSync(new Uint8Array(buffer));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);

    expect(sheet).toContain('Şule &lt;Güneş&gt; &amp; Ortağı');
    expect(sheet).toContain('<c r="B2"><v>45</v></c>');
    expect(sheet).toContain("'=HYPERLINK(&quot;http://example.com&quot;)");
    expect(sheet).not.toContain('r="B3"');
    expect(strFromU8(files['xl/workbook.xml'])).toContain('name="Ziyaret raporu"');
  });
});
