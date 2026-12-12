// Parola özeti ve doğrulaması için iş parçacığı havuzu (#163).
//
// Neden: bcryptjs ana iş parçacığında çalıştığında eşzamanlı girişler sırayla işleniyor ve aradaki
// bütün istekler bekliyordu (yük testi bulgusu Y1, docs/test/yuk-testi.md §5.1). İşi worker_threads
// havuzuna almak yeni bir bağımlılık ya da yerel derleme gerektirmez; mevcut özetler aynen geçerlidir.
//
// Kurallar:
// - Hata kapalı: iş parçacığı hata verir ya da kapanırsa bekleyen iş reddedilir (istek 500 alır).
//   Hiçbir durumda "eşleşti" sonucu üretilmez.
// - İş parçacıkları ilk kullanımda açılır; boştayken süreci açık tutmaz (unref), bu yüzden testler
//   ve betikler kapanırken takılmaz.
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const DEFAULT_SCRIPT = path.join(__dirname, 'passwordWorker.js');

// Bir çekirdek olay döngüsüne kalır. PASSWORD_HASH_WORKERS ile değiştirilebilir.
function defaultSize() {
  const fromEnv = Number(process.env.PASSWORD_HASH_WORKERS);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  return Math.max(1, Math.min(4, os.availableParallelism() - 1));
}

function createPool({ size = defaultSize(), script = DEFAULT_SCRIPT } = {}) {
  const idle = [];
  const queue = [];
  const busy = new Map(); // worker -> iş
  let workerCount = 0;
  let nextId = 1;

  function settle(worker, job, error, result) {
    busy.delete(worker);
    worker.unref();
    if (error) job.reject(error);
    else job.resolve(result);
  }

  function spawn() {
    const worker = new Worker(script);
    workerCount += 1;
    worker.unref();

    worker.on('message', (message) => {
      const job = busy.get(worker);
      if (!job || message.id !== job.id) return;
      settle(worker, job, message.error ? new Error(message.error) : null, message.result);
      idle.push(worker);
      drain();
    });

    const fail = (error) => {
      if (worker.dead) return;
      worker.dead = true;
      workerCount -= 1;
      const index = idle.indexOf(worker);
      if (index !== -1) idle.splice(index, 1);
      const job = busy.get(worker);
      if (job) settle(worker, job, new Error(`Parola iş parçacığı durdu: ${error?.message ?? error}`));
      drain();
    };
    worker.on('error', fail);
    worker.on('exit', (code) => fail(`çıkış kodu ${code}`));
    return worker;
  }

  function drain() {
    while (queue.length > 0) {
      const worker = idle.pop() ?? (workerCount < size ? spawn() : null);
      if (!worker) return;
      const job = queue.shift();
      busy.set(worker, job);
      worker.ref(); // iş bitene kadar süreç açık kalır
      worker.postMessage({ id: job.id, op: job.op, args: job.args });
    }
  }

  function run(op, args = []) {
    return new Promise((resolve, reject) => {
      queue.push({ id: nextId++, op, args, resolve, reject });
      drain();
    });
  }

  async function close() {
    const workers = [...idle, ...busy.keys()];
    idle.length = 0;
    await Promise.all(workers.map((worker) => worker.terminate()));
  }

  return {
    hash: (password, rounds) => run('hash', [password, rounds]),
    // Sonuç yalnızca iş parçacığı açıkça true döndürdüğünde true olur.
    compare: async (password, hash) => (await run('compare', [password, hash])) === true,
    run,
    close,
  };
}

const defaultPool = createPool();

module.exports = {
  hash: defaultPool.hash,
  compare: defaultPool.compare,
  createPool,
};
