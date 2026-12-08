// Yeni kiosk cihazı oluşturur ve anahtarını YALNIZCA BİR KEZ yazdırır.
// Kullanım: npm run kiosk:create -- "Lobi tableti"
require('dotenv').config();
const prisma = require('../src/config/prisma');
const { createDevice } = require('../src/services/kioskDeviceService');

async function main() {
  const name = process.argv.slice(2).join(' ').trim();
  if (!name) {
    console.error('Kullanım: npm run kiosk:create -- "Cihaz adı"');
    process.exitCode = 1;
    return;
  }

  const { device, key } = await createDevice(name);
  console.log(`Kiosk oluşturuldu: ${device.name} (${device.id})`);
  console.log('');
  console.log(`Anahtar: ${key}`);
  console.log('');
  console.log('Bu anahtar bir daha gösterilmez. Kiosk tabletinin kurulum ekranına girin;');
  console.log('kaybolursa cihazı pasife alıp yeni cihaz oluşturun.');
}

main()
  .catch((error) => {
    console.error('Kiosk oluşturulamadı:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
