const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { validarRFC } = require('../utils/validators');

const router = express.Router();

router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [proveedores] = await pool.query('SELECT * FROM Proveedores ORDER BY id_proveedor DESC');
    const [productos] = await pool.query(`
      SELECT pp.*, pr.nombre AS producto_nombre
      FROM Proveedor_Productos pp
      JOIN Productos pr ON pp.producto_id = pr.id_producto
    `);

    const data = proveedores.map((prov) => ({
      ...prov,
      productos: productos.filter((p) => p.proveedor_id === prov.id_proveedor)
    }));

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const { razon_social, rfc, telefono, estatus } = req.body;
    const cleanRfc = (rfc || '').trim().toUpperCase();

    if (!validarRFC(cleanRfc)) {
      return res.status(400).json({ error: 'RFC del proveedor inválido.' });
    }

    const [result] = await pool.query(
      'INSERT INTO Proveedores (razon_social, rfc, telefono, estatus) VALUES (?, ?, ?, ?)',
      [razon_social.trim().toUpperCase(), cleanRfc, telefono || null, estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Registró proveedor ${cleanRfc}`, 'PROVEEDORES');
    res.status(201).json({ id_proveedor: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'El RFC del proveedor ya existe.' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/productos', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { producto_id, precio_compra, codigo_proveedor } = req.body;
    if (!producto_id || precio_compra === undefined) {
      return res.status(400).json({ error: 'producto_id y precio_compra son requeridos.' });
    }

    const [result] = await pool.query(
      'INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra, codigo_proveedor) VALUES (?, ?, ?, ?)',
      [id, producto_id, Number(precio_compra), codigo_proveedor || null]
    );

    await registrarBitacora(req.user.id_empleado, `Asignó precio compra a proveedor #${id}`, 'PROVEEDORES');
    res.status(201).json({ id_prov_prod: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
