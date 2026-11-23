const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router();
router.use(authenticateToken, soloAdmin);

// GET /api/bitacora?limit=200 - registro de auditoría (solo administradores)
router.get('/', asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 1000);
  const [rows] = await pool.query(
    `SELECT b.*, e.nombre AS empleado_nombre, e.usuario, e.rol
     FROM Bitacora b
     LEFT JOIN Empleados e ON b.empleado_id = e.id_empleado
     ORDER BY b.id_bitacora DESC
     LIMIT ?`,
    [limit]
  );
  res.json(rows);
}));

module.exports = router;
