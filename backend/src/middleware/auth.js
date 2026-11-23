const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { config } = require('../config');

let JWT_SECRET = config.jwtSecret;
if (!JWT_SECRET) {
  // Sin JWT_SECRET se genera una clave aleatoria: las sesiones se cierran al reiniciar el backend.
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('⚠️  JWT_SECRET no está definido; se usa una clave temporal. Defínelo en el entorno (ver .env.example).');
}

// Verifica el token y vuelve a consultar al empleado en cada petición:
// si lo desactivan o le cambian el rol, el cambio aplica de inmediato.
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Token de autenticación requerido.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión de nuevo.' });
  }

  try {
    const [rows] = await pool.query(
      'SELECT id_empleado, nombre, usuario, rol, estatus FROM Empleados WHERE id_empleado = ?',
      [payload.id_empleado]
    );
    if (rows.length === 0 || rows[0].estatus !== 'ACTIVO') {
      return res.status(401).json({ error: 'Tu cuenta está desactivada. Consulta con un administrador.' });
    }
    const { estatus, ...empleado } = rows[0];
    req.user = empleado;
    next();
  } catch (err) {
    console.error('[AUTH]', err);
    res.status(500).json({ error: 'Error interno del servidor. Intenta de nuevo.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción. Requiere rol de administrador.' });
    }
    next();
  };
}

const soloAdmin = requireRole('ADMIN');

async function registrarBitacora(empleadoId, accion, modulo, conn = pool) {
  try {
    await conn.query('INSERT INTO Bitacora (empleado_id, accion, modulo) VALUES (?, ?, ?)', [
      empleadoId,
      String(accion).slice(0, 255),
      String(modulo).slice(0, 50)
    ]);
  } catch (err) {
    console.error('Error al registrar en Bitacora:', err.message);
  }
}

module.exports = { authenticateToken, requireRole, soloAdmin, registrarBitacora, JWT_SECRET };
