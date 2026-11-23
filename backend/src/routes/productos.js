const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { validarClaveProductoSAT } = require('../utils/validators');

const router = express.Router();

// GET /api/productos - Listar productos con joins a categorías y unidades SAT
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

// POST /api/productos - Registrar producto con validación de clave SAT (8 dígitos)
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus } = req.body;

    // Validación según requerimientos de pizarrón y SAT
    if (!clave_sat_id || !validarClaveProductoSAT(clave_sat_id)) {
      return res.status(400).json({
        error: 'clave_sat_id inválida. Debe ser numérica de 8 dígitos (ej. 43211708 para cómputo o 50202306 para bebidas).'
      });
    }

    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del producto es obligatorio.' });
    }

    if (precio_venta === undefined || Number(precio_venta) <= 0) {
      return res.status(400).json({ error: 'El precio de venta debe ser un número mayor a 0.' });
    }

    const [claveSat] = await pool.query('SELECT clave_sat FROM Claves_Productos_SAT WHERE clave_sat = ?', [String(clave_sat_id).trim()]);
    if (claveSat.length === 0) {
      return res.status(400).json({ error: `La clave ${clave_sat_id} no existe en el catálogo de claves de productos SAT (c_ClaveProdServ).` });
    }

    // Verificar existencia de FKs
    const [cat] = await pool.query('SELECT id_categoria FROM Categorias WHERE id_categoria = ?', [categoria_id]);
    const [uni] = await pool.query('SELECT id_unidad FROM Unidades_Medida WHERE id_unidad = ?', [unidad_medida_id]);
    if (cat.length === 0) return res.status(400).json({ error: 'categoria_id no existe en la base de datos.' });
    if (uni.length === 0) return res.status(400).json({ error: 'unidad_medida_id no existe en el catálogo SAT.' });

    const [result] = await pool.query(
      `INSERT INTO Productos (clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        clave_sat_id.trim(),
        Number(categoria_id),
        Number(unidad_medida_id),
        nombre.trim(),
        Number(precio_venta),
        Number(stock || 0),
        estatus || 'ACTIVO'
      ]
    );

    await registrarBitacora(req.user.id_empleado, `Registró producto "${nombre}" (ID: ${result.insertId})`, 'PRODUCTOS');

    res.status(201).json({
      mensaje: 'Producto creado correctamente',
      id_producto: result.insertId,
      clave_sat_id,
      nombre,
      precio_venta: Number(precio_venta),
      stock: Number(stock || 0)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/productos/:id - Actualizar producto completo
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus } = req.body;

    if (clave_sat_id && !validarClaveProductoSAT(clave_sat_id)) {
      return res.status(400).json({ error: 'clave_sat_id debe tener 8 dígitos.' });
    }
    if (clave_sat_id) {
      const [claveSat] = await pool.query('SELECT clave_sat FROM Claves_Productos_SAT WHERE clave_sat = ?', [String(clave_sat_id).trim()]);
      if (claveSat.length === 0) {
        return res.status(400).json({ error: `La clave ${clave_sat_id} no existe en el catálogo de claves de productos SAT (c_ClaveProdServ).` });
      }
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
