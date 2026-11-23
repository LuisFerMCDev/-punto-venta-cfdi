const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { validarClaveProductoSAT } = require('../utils/validators');

const router = express.Router();

router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, c.nombre_categoria, u.clave_sat AS unidad_clave_sat, u.descripcion AS unidad_descripcion
      FROM Productos p
      JOIN Categorias c ON p.categoria_id = c.id_categoria
      JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
      ORDER BY p.id_producto DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const { clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus } = req.body;

    if (!validarClaveProductoSAT(clave_sat_id)) {
      return res.status(400).json({ error: 'clave_sat_id debe ser una clave SAT numérica de 8 dígitos (ej. 43211708).' });
    }
    if (!nombre || precio_venta === undefined || !categoria_id || !unidad_medida_id) {
      return res.status(400).json({ error: 'Faltan campos obligatorios del producto.' });
    }

    const [cat] = await pool.query('SELECT id_categoria FROM Categorias WHERE id_categoria = ?', [categoria_id]);
    const [uni] = await pool.query('SELECT id_unidad FROM Unidades_Medida WHERE id_unidad = ?', [unidad_medida_id]);
    if (cat.length === 0 || uni.length === 0) {
      return res.status(400).json({ error: 'Categoría o Unidad de Medida SAT inválida.' });
    }

    const [result] = await pool.query(
      `INSERT INTO Productos (clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [clave_sat_id.trim(), categoria_id, unidad_medida_id, nombre.trim(), Number(precio_venta), Number(stock || 0), estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Creó producto ${nombre}`, 'PRODUCTOS');
    res.status(201).json({ id_producto: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus } = req.body;

    if (clave_sat_id && !validarClaveProductoSAT(clave_sat_id)) {
      return res.status(400).json({ error: 'clave_sat_id debe tener 8 dígitos.' });
    }

    await pool.query(
      `UPDATE Productos
       SET clave_sat_id = ?, categoria_id = ?, unidad_medida_id = ?, nombre = ?, precio_venta = ?, stock = ?, estatus = ?
       WHERE id_producto = ?`,
      [clave_sat_id, categoria_id, unidad_medida_id, nombre, Number(precio_venta), Number(stock), estatus || 'ACTIVO', id]
    );

    await registrarBitacora(req.user.id_empleado, `Actualizó producto #${id}`, 'PRODUCTOS');
    res.json({ message: 'Producto actualizado correctamente.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
