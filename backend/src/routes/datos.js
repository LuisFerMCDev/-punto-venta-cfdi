const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

const TABLAS = [
  'Regimenes_Fiscales',
  'Clientes',
  'Categorias',
  'Unidades_Medida',
  'Claves_Productos_SAT',
  'Productos',
  'Proveedores',
  'Proveedor_Productos',
  'Empleados',
  'Ventas',
  'Detalle_Ventas',
  'Formas_Pago',
  'Metodos_Pago',
  'Venta_Formas_Pago',
  'Bitacora',
  'Certificados_CSD',
  'Comprobantes_Fiscales'
];

router.get('/resumen-bd', authenticateToken, async (_req, res) => {
  try {
    const conteos = [];
    for (const tabla of TABLAS) {
      const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM ${tabla}`);
      conteos.push({ tabla, registros: rows[0].total });
    }
    res.json({ base_datos: 'punto_venta_cfdi', tablas: conteos });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/catalogos', authenticateToken, async (_req, res) => {
  try {
    const [regimenes] = await pool.query('SELECT * FROM Regimenes_Fiscales ORDER BY clave_sat');
    const [unidades] = await pool.query('SELECT * FROM Unidades_Medida ORDER BY clave_sat');
    const [formas_pago] = await pool.query('SELECT * FROM Formas_Pago ORDER BY clave_sat');
    const [categorias] = await pool.query('SELECT * FROM Categorias ORDER BY id_categoria');
    res.json({ regimenes, unidades, formas_pago, categorias });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/productos', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.id_producto, p.clave_sat_id, p.nombre, p.precio_venta, p.stock, p.estatus,
             c.nombre_categoria, u.clave_sat AS unidad_sat
      FROM Productos p
      JOIN Categorias c ON p.categoria_id = c.id_categoria
      JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
      ORDER BY p.id_producto
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/clientes', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT cl.id_cliente, cl.nombre_razon_social, cl.rfc, cl.email, cl.estatus,
             r.clave_sat AS regimen_sat, r.descripcion AS regimen_descripcion
      FROM Clientes cl
      JOIN Regimenes_Fiscales r ON cl.regimen_fiscal_id = r.id_regimen
      ORDER BY cl.id_cliente
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
