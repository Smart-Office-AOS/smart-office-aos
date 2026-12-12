// passwordHasher testi için: ilk iş gelince hata vererek kapanan iş parçacığı.
const { parentPort } = require('node:worker_threads');

parentPort.on('message', () => {
  throw new Error('test: iş parçacığı çöktü');
});
