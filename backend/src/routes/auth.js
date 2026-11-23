const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora, JWT_SECRET } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../utils/http');

const router = express.Router();

// Límite de intentos fallidos por usuario + IP (en memoria)
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;
const intentos = new Map();

function checarBloqueo(key) {
  const reg = intentos.get(key);
  if (reg && reg.hasta && reg.hasta > Date.now()) {
    const min = Math.ceil((reg.hasta - Date.now()) / 60000);
    throw new HttpError(429, `Demasiados intentos fallidos. Intenta de nuevo en ${min} minuto(s).`);
  }
}

function registrarFallo(key) {
  const reg = intentos.get(key) || { fallos: 0 };
  reg.fallos += 1;
  if (reg.fallos >= MAX_INTENTOS) {
    reg.hasta = Date.now() + BLOQUEO_MS;
    reg.fallos = 0;
  }
  intentos.set(key, reg);
  return MAX_INTENTOS - reg.fallos;
}

router.post('/login', asyncHandler(async (req, res) => {
  const { usuario, password } = req.body || {};
  if (typeof usuario !== 'string' || typeof password !== 'string' || !usuario.trim() || !password) {
    throw new HttpError(400, 'Usuario y contraseña son requeridos.');
  }

  const key = `${req.ip}|${usuario.trim().toLowerCase()}`;
  checarBloqueo(key);

  const [rows] = await pool.query('SELECT * FROM Empleados WHERE usuario = ?', [usuario.trim().toLowerCase()]);
  const empleado = rows[0];
  const valid = empleado ? await bcrypt.compare(password, empleado.password_hash) : false;

  // Mismo mensaje si el usuario no existe o la contraseña es incorrecta (no revela qué usuarios existen)
  if (!valid) {
    const restantes = registrarFallo(key);
    const aviso = restantes > 0 && restantes <= 2 ? ` Te quedan ${restantes} intento(s).` : '';
    throw new HttpError(401, `Usuario o contraseña incorrectos.${aviso}`);
  }
  if (empleado.estatus !== 'ACTIVO') {
    throw new HttpError(403, 'Tu cuenta está desactivada. Consulta con un administrador.');
  }

  intentos.delete(key);
  const payload = { id_empleado: empleado.id_empleado, nombre: empleado.nombre, usuario: empleado.usuario, rol: empleado.rol };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
  await registrarBitacora(empleado.id_empleado, 'Inicio de sesión', 'AUTH');

  res.json({ mensaje: 'Autenticación exitosa', token, empleado: payload });
}));

router.get('/me', authenticateToken, (req, res) => {
  res.json({ empleado: req.user });
});

module.exports = router;
