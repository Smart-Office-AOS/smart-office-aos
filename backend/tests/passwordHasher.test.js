// #163: parola özeti ve doğrulaması iş parçacığı havuzunda yapılır.
const path = require('node:path');
const { threadId: mainThreadId } = require('node:worker_threads');
const bcrypt = require('bcryptjs');
const { createPool } = require('../src/services/passwordHasher');

describe('passwordHasher (worker_threads havuzu)', () => {
  let pool;

  beforeAll(() => {
    pool = createPool({ size: 2 });
  });

  afterAll(async () => {
    await pool.close();
  });

  test('ürettiği özet doğru parolayla eşleşir, yanlış parolayla eşleşmez', async () => {
    const hash = await pool.hash('Dogru-Parola-1', 4);
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    await expect(pool.compare('Dogru-Parola-1', hash)).resolves.toBe(true);
    await expect(pool.compare('Yanlis-Parola-1', hash)).resolves.toBe(false);
  });

  test('bcryptjs ile ana iş parçacığında üretilmiş mevcut özetler geçerli kalır', async () => {
    const legacy = bcrypt.hashSync('Eski-Parola-1', 4);
    await expect(pool.compare('Eski-Parola-1', legacy)).resolves.toBe(true);
  });

  test('bcrypt biçiminde olmayan özet hiçbir parolayla eşleşmez', async () => {
    await expect(pool.compare('herhangi', '!anonim-abc')).resolves.toBe(false);
  });

  test('geçersiz girdide hata reddedilir, eşleşme sayılmaz', async () => {
    await expect(pool.compare('herhangi', undefined)).rejects.toThrow(/Illegal arguments/);
  });

  test('iş ana iş parçacığında değil havuzdaki bir iş parçacığında çalışır', async () => {
    const workerThreadId = await pool.run('threadId');
    expect(workerThreadId).not.toBe(mainThreadId);
    expect(workerThreadId).toBeGreaterThan(0);
  });

  test('eşzamanlı işlerin hepsi doğru sonuçla biter', async () => {
    const hash = bcrypt.hashSync('Ayni-Parola-1', 4);
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => pool.compare(i % 2 === 0 ? 'Ayni-Parola-1' : 'Baska-1', hash)),
    );
    expect(results).toEqual([true, false, true, false, true, false, true, false]);
  });

  test('iş parçacığı çökerse iş reddedilir; havuz sonraki işte yeni iş parçacığı açar', async () => {
    const crashing = createPool({ size: 1, script: path.join(__dirname, 'fixtures', 'crashingPasswordWorker.js') });
    try {
      await expect(crashing.compare('x', bcrypt.hashSync('x', 4))).rejects.toThrow(/Parola iş parçacığı durdu/);
      await expect(crashing.compare('x', bcrypt.hashSync('x', 4))).rejects.toThrow(/Parola iş parçacığı durdu/);
    } finally {
      await crashing.close();
    }
  });
});
