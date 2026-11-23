const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { analizarRFC, mensajeErrorRFC } = require('../utils/validators');

const router = express.Router();

// GET /api/proveedores - Lista proveedores y sus productos con precio de compra
router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [proveedores] = await pool.query('SELECT * FROM Proveedores ORDER BY id_proveedor DESC');
    const [productos] = await pool.query(`
      SELECT pp.*, pr.nombre AS producto_nombre, pr.precio_venta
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

// POST /api/proveedores - Registrar proveedor
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { razon_social, rfc, telefono, estatus } = req.body;
    const analisisRfc = analizarRFC(rfc);
    const cleanRfc = analisisRfc.rfc;

    if (!analisisRfc.valido) {
      return res.status(400).json({ error: mensajeErrorRFC(analisisRfc), detalles: analisisRfc.errores });
    }

    const [result] = await pool.query(
      'INSERT INTO Proveedores (razon_social, rfc, telefono, estatus) VALUES (?, ?, ?, ?)',
      [razon_social.trim().toUpperCase(), cleanRfc, telefono || null, estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Registró proveedor ${cleanRfc}`, 'PROVEEDORES');
    res.status(201).json({ id_proveedor: result.insertId, razon_social, rfc: cleanRfc });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un proveedor con este RFC.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// POST /api/proveedores/:id/productos - Asignar precio de compra de un producto
router.post('/:id/productos', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { producto_id, precio_compra, codigo_proveedor } = req.body;

    if (!producto_id || precio_compra === undefined || Number(precio_compra) <= 0) {
      return res.status(400).json({ error: 'producto_id y precio_compra válido (> 0) son obligatorios.' });
    }

    const [result] = await pool.query(
      'INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra, codigo_proveedor) VALUES (?, ?, ?, ?)',
      [Number(id), Number(producto_id), Number(precio_compra), codigo_proveedor || null]
    );

    await registrarBitacora(
      req.user.id_empleado,
      `Asignó precio de compra $${precio_compra} a producto #${producto_id} con proveedor #${id}`,
      'PROVEEDORES'
    );

    res.status(201).json({
      id_prov_prod: result.insertId,
      proveedor_id: Number(id),
      producto_id: Number(producto_id),
      precio_compra: Number(precio_compra)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
