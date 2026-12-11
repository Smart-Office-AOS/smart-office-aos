const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const auditLogRoutes = require('./routes/auditLogRoutes');
const visitRoutes = require('./routes/visitRoutes');
const receptionRoutes = require('./routes/receptionRoutes');
const kioskRoutes = require('./routes/kioskRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const parcelRoutes = require('./routes/parcelRoutes');
const resourceRoutes = require('./routes/resourceRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const reportRoutes = require('./routes/reportRoutes');
const emergencyRoutes = require('./routes/emergencyRoutes');
const dataRequestRoutes = require('./routes/dataRequestRoutes');

const errorMiddleware = require('./middleware/errorMiddleware');
const { isAllowedOrigin } = require('./config/origins');

const app = express();

// Ters vekil (nginx vb.) arkasında gerçek istemci IP'si için: hız sınırları ve audit IP'si
// buna dayanır. TRUST_PROXY boşsa kapalıdır; sayı verilirse o kadar vekil atlanır (#150).
const trustProxy = process.env.TRUST_PROXY?.trim();
if (trustProxy) {
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
}

// Security middleware
app.use(helmet());

// CORS: izinli adresler ALLOWED_ORIGINS ortam değişkeninden (src/config/origins.js).
// Origin'siz istekler (curl, sunucudan sunucuya) CORS'un konusu değildir, geçer.
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    exposedHeaders: ['Retry-After', 'Content-Disposition'],
  })
);

// General middleware
app.use(express.json());
app.use(cookieParser());

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/visits', visitRoutes);
app.use('/api/reception', receptionRoutes);
app.use('/api/kiosk', kioskRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leave-requests', leaveRoutes);
app.use('/api/parcels', parcelRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/emergencies', emergencyRoutes);
app.use('/api/data-requests', dataRequestRoutes);

// Bulunamayan adresler için 404
app.use((req, res, next) => {
  const error = new Error('İstenen kaynak bulunamadı.');
  error.statusCode = 404;
  next(error);
});

// Error Handler
app.use(errorMiddleware);

module.exports = app;