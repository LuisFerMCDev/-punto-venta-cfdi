const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');

const router = express.Router();

// 1. Regímenes Fiscales del SAT (c_RegimenFiscal)
router.get('/regimenes', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Regimenes_Fiscales ORDER BY clave_sat');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Unidades de Medida del SAT (c_ClaveUnidad)
router.get('/unidades', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Unidades_Medida ORDER BY clave_sat');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Formas de Pago del SAT (c_FormaPago)
router.get('/formas-pago', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Formas_Pago ORDER BY clave_sat');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Categorías de Productos
router.get('/categorias', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Categorias ORDER BY id_categoria');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/categorias', authenticateToken, async (req, res) => {
  try {
    const { nombre_categoria, descripcion } = req.body;
    if (!nombre_categoria) {
      return res.status(400).json({ error: 'nombre_categoria es obligatorio.' });
    }
    const [result] = await pool.query(
      'INSERT INTO Categorias (nombre_categoria, descripcion) VALUES (?, ?)',
      [nombre_categoria.trim(), descripcion || null]
    );
    await registrarBitacora(req.user.id_empleado, `Registró categoría "${nombre_categoria}"`, 'CATALOGOS');
    res.status(201).json({ id_categoria: result.insertId, nombre_categoria, descripcion });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
