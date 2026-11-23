const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { usuario, password } = req.body;
    if (!usuario || !password) {
      return res.status(400).json({ error: 'Usuario y contraseña requeridos.' });
    }

    const [rows] = await pool.query(
      'SELECT * FROM Empleados WHERE usuario = ? AND estatus = "ACTIVO"',
      [usuario.trim()]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Credenciales inválidas o usuario inactivo.' });
    }

    const empleado = rows[0];
    const valid = await bcrypt.compare(password, empleado.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const payload = {
      id_empleado: empleado.id_empleado,
      nombre: empleado.nombre,
      usuario: empleado.usuario,
      rol: empleado.rol
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    await registrarBitacora(empleado.id_empleado, 'Inicio de sesión exitoso', 'AUTH');

    res.json({ mensaje: 'Autenticación exitosa', token, empleado: payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/me', authenticateToken, (req, res) => {
  res.json({ empleado: req.user });
});

module.exports = router;
