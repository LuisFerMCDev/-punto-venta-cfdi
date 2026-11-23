const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// GET /api/bitacora - Consulta de bitácora de auditoría
router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT b.*, e.nombre AS empleado_nombre, e.usuario, e.rol
      FROM Bitacora b
      LEFT JOIN Empleados e ON b.empleado_id = e.id_empleado
      ORDER BY b.id_bitacora DESC
      LIMIT 100
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
