// #103 — Bildirim servisi iş işleminden bağımsızdır: hata fırlatmaz, tekrar dener (NTF-04)
const { notify } = require('../src/services/notificationService');

function silentLogger() {
  return { error: jest.fn(), warn: jest.fn() };
}

const NOTE = { type: 'LEAVE_DECIDED', title: 'İzin talebiniz onaylandı', body: '14-15 Aralık', link: '/portal/leave' };

describe('notificationService.notify', () => {
  test('her alıcıya bir satır yazar, tekrarlanan alıcıyı birleştirir', async () => {
    const db = { notification: { createMany: jest.fn().mockResolvedValue({ count: 2 }) } };

    const count = await notify(['u1', 'u2', 'u1', null], NOTE, { db });

    expect(count).toBe(2);
    const { data } = db.notification.createMany.mock.calls[0][0];
    expect(data.map((row) => row.userId)).toEqual(['u1', 'u2']);
    expect(data[0]).toMatchObject({ type: 'LEAVE_DECIDED', title: NOTE.title, link: '/portal/leave' });
  });

  test('geçici hatada tekrar dener', async () => {
    const db = {
      notification: {
        createMany: jest.fn().mockRejectedValueOnce(new Error('bağlantı koptu')).mockResolvedValue({ count: 1 }),
      },
    };

    const count = await notify('u1', NOTE, { db, delays: [0, 0], logger: silentLogger() });

    expect(count).toBe(1);
    expect(db.notification.createMany).toHaveBeenCalledTimes(2);
  });

  test('tüm denemeler başarısızsa hata fırlatmaz, 0 döner ve kişisel veri loglamaz', async () => {
    const logger = silentLogger();
    const db = { notification: { createMany: jest.fn().mockRejectedValue(new Error('veritabanı yok')) } };

    await expect(notify('u1', NOTE, { db, delays: [0, 0], logger })).resolves.toBe(0);
    expect(db.notification.createMany).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('14-15 Aralık');
  });

  test('bilinmeyen tür yazılmaz', async () => {
    const db = { notification: { createMany: jest.fn() } };
    await expect(notify('u1', { ...NOTE, type: 'YOK' }, { db, logger: silentLogger() })).resolves.toBe(0);
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });

  test('alıcı yoksa hiçbir şey yazılmaz', async () => {
    const db = { notification: { createMany: jest.fn() } };
    await expect(notify([], NOTE, { db })).resolves.toBe(0);
  });
});
