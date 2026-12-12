const {
  jwt,
  JWT_SECRET,
} = require('../config/jwt');
const accountStatus = require('../services/accountStatus');

// Belirteci doğrular; sahibinin hesabı aktif değilse (pasif ya da silinmiş) isteği reddeder (AUTH-10).
// Roller belirteçten okunur: rol değişikliği belirtecin süresi dolunca (en çok 15 dk) yansır.
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Kimlik doğrulama gerekli.',
    });
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      message: 'Geçersiz veya süresi dolmuş token.',
    });
  }

  try {
    if (!(await accountStatus.isActive(decoded.sub))) {
      return res.status(401).json({
        message: 'Oturum geçersiz. Lütfen yeniden giriş yapın.',
      });
    }
  } catch (error) {
    return next(error);
  }

  req.user = {
    id: decoded.sub,
    email: decoded.email,
    roles: decoded.roles || [],
  };

  return next();
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: 'Kimlik doğrulama gerekli.',
      });
    }

    const hasPermission = req.user.roles.some((role) =>
      allowedRoles.includes(role)
    );

    if (!hasPermission) {
      return res.status(403).json({
        message: 'Bu işlem için yetkiniz bulunmuyor.',
      });
    }

    next();
  };
}

module.exports = {
  authenticateToken,
  authorizeRoles,
};