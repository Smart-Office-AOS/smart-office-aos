
require('dotenv').config();

const app = require('./app');
const { startExpiryJob } = require('./jobs/expiryJob');
const { startReservationNoShowJob } = require('./jobs/reservationNoShowJob');
const { startRetentionJob } = require('./jobs/retentionJob');

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`API ${port} portunda calisiyor`);
});

// Zamanlanmış görevler yalnızca sunucu çalışırken kurulur (testler app.js'i doğrudan yükler).
if (process.env.DISABLE_JOBS !== 'true') {
  startExpiryJob();
  startReservationNoShowJob();
  startRetentionJob();
}
