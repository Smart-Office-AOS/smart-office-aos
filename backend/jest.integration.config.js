// Gerçek PostgreSQL ile entegrasyon testleri: npm run test:integration
// Birim testleri (npm test) bu klasörü çalıştırmaz.
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/integration'],
  testMatch: ['**/*.int.test.js'],
  globalSetup: '<rootDir>/tests/integration/globalSetup.js',
  setupFiles: ['<rootDir>/tests/integration/setupEnv.js'],
  testTimeout: 30000,
};
