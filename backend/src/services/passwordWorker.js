// Parola özeti iş parçacığı (#163). bcryptjs saf JavaScript'tir; ana iş parçacığında çalışırsa
// bir doğrulama (maliyet 12, ~0,3 sn) süresince bütün istekler bekler. Burada eşzamanlı (sync)
// sürümler kullanılır: iş parçacığı zaten ayrı, parçalara bölmeye gerek yok.
const { parentPort, threadId } = require('node:worker_threads');
const bcrypt = require('bcryptjs');

const operations = {
  hash: ([password, rounds]) => bcrypt.hashSync(password, rounds),
  compare: ([password, hash]) => bcrypt.compareSync(password, hash),
  // Testler için: işin ana iş parçacığında değil burada yapıldığını gösterir.
  threadId: () => threadId,
};

parentPort.on('message', ({ id, op, args }) => {
  try {
    const run = operations[op];
    if (!run) throw new Error(`Bilinmeyen işlem: ${op}`);
    parentPort.postMessage({ id, result: run(args) });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
