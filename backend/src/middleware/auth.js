const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'pos_cfdi_super_secret_key_2026';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Token de autenticación requerido.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión de nuevo.' });
    }
    req.user = user;
    next();
  });
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: `Acceso restringido. Rol requerido: ${roles.join(' o ')}.` });
    }
    next();
  };
}

async function registrarBitacora(empleadoId, accion, modulo) {
  try {
    await pool.query(
      'INSERT INTO Bitacora (empleado_id, accion, modulo) VALUES (?, ?, ?)',
      [empleadoId, accion.slice(0, 100), modulo.slice(0, 50)]
    );
  } catch (err) {
    console.error('Error al registrar en Bitacora:', err.message);
  }
}

module.exports = { authenticateToken, requireRole, registrarBitacora, JWT_SECRET };
