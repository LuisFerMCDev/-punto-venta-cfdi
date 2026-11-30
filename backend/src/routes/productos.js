const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { validarNombres, validarNombreProducto } = require('../middleware/validateNames');
const { asyncHandler, badRequest, notFound } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
router.use(authenticateToken);

const validarNombreProd = validarNombres([
  { field: 'nombre', label: 'El nombre del producto', type: 'producto', required: true, max: 150 }
]);

const TASAS_IVA = [0, 0.16];

// Valida que la cantidad respete la unidad: piezas/cajas/servicios solo enteros
function validarCantidadUnidad(cantidad, unidad, campo) {
  if (!unidad.permite_fraccion && !Number.isInteger(cantidad)) {
    throw badRequest(`${campo} debe ser entera para la unidad ${unidad.clave_sat} (${unidad.descripcion}).`);
  }
}

async function validarProducto(body) {
  const nombre = validarNombreProducto(body.nombre, 'El nombre del producto', { required: true, max: 150 });
  const clave = v.text(body.clave_sat_id, 'La clave SAT', { min: 8, max: 8 });
  if (!/^\d{8}$/.test(clave)) throw badRequest(`La clave SAT "${clave}" debe tener exactamente 8 dígitos.`);

  const [[claveSat]] = await pool.query('SELECT clave_sat FROM Claves_Productos_SAT WHERE clave_sat = ?', [clave]);
  if (!claveSat) throw badRequest(`La clave ${clave} no existe en el catálogo de claves de productos SAT (c_ClaveProdServ).`);

  const categoriaId = v.id(body.categoria_id, 'La categoría');
  const [[cat]] = await pool.query('SELECT id_categoria FROM Categorias WHERE id_categoria = ?', [categoriaId]);
  if (!cat) throw badRequest('La categoría seleccionada no existe.');

  const unidadId = v.id(body.unidad_medida_id, 'La unidad de medida');
  const [[unidad]] = await pool.query('SELECT * FROM Unidades_Medida WHERE id_unidad = ?', [unidadId]);
  if (!unidad) throw badRequest('La unidad de medida no existe en el catálogo SAT.');
  if (unidad.estatus !== 'ACTIVO') throw badRequest(`La unidad ${unidad.clave_sat} está inactiva.`);

  const tasa = body.tasa_iva === undefined || body.tasa_iva === null || body.tasa_iva === '' ? 0.16 : Number(body.tasa_iva);
  if (!TASAS_IVA.includes(tasa)) throw badRequest('La tasa de IVA debe ser 0.16 (16%) o 0 (tasa 0%).');

  const stock = v.number(body.stock ?? 0, 'La existencia', { min: 0, max: 9999999 });
  validarCantidadUnidad(stock, unidad, 'La existencia');

  return {
    nombre,
    clave_sat_id: clave,
    categoria_id: categoriaId,
    unidad_medida_id: unidadId,
    precio_venta: v.number(body.precio_venta, 'El precio de venta', { gt: 0, max: 9999999 }),
    tasa_iva: tasa,
    stock,
    estatus: v.estatus(body.estatus)
  };
}

// GET /api/productos
router.get('/', asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT p.*, c.nombre_categoria, u.clave_sat AS unidad_clave_sat, u.descripcion AS unidad_descripcion,
           u.permite_fraccion, k.descripcion AS clave_sat_descripcion
    FROM Productos p
    JOIN Categorias c ON p.categoria_id = c.id_categoria
    JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
    JOIN Claves_Productos_SAT k ON p.clave_sat_id = k.clave_sat
    ORDER BY p.id_producto DESC
  `);
  res.json(rows);
}));

// GET /api/productos/entradas - últimas entradas de inventario
router.get('/entradas', soloAdmin, asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT ei.*, p.nombre AS producto_nombre, pr.razon_social AS proveedor_nombre, e.nombre AS empleado_nombre
    FROM Entradas_Inventario ei
    JOIN Productos p ON ei.producto_id = p.id_producto
    LEFT JOIN Proveedores pr ON ei.proveedor_id = pr.id_proveedor
    JOIN Empleados e ON ei.empleado_id = e.id_empleado
    ORDER BY ei.id_entrada DESC
    LIMIT 100
  `);
  res.json(rows);
}));

// POST /api/productos
router.post('/', soloAdmin, validarNombreProd, asyncHandler(async (req, res) => {
  const data = await validarProducto(req.body || {});
  const [result] = await pool.query('INSERT INTO Productos SET ?', [data]);
  await registrarBitacora(req.user.id_empleado, `Registró producto "${data.nombre}" (#${result.insertId})`, 'PRODUCTOS');
  res.status(201).json({ mensaje: 'Producto creado.', id_producto: result.insertId, ...data });
}));

// PUT /api/productos/:id - acepta cambios parciales (lo no enviado conserva su valor)
router.put('/:id', soloAdmin, validarNombreProd, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'El producto');
  const [[actual]] = await pool.query('SELECT * FROM Productos WHERE id_producto = ?', [id]);
  if (!actual) throw notFound('El producto no existe.');

  const data = await validarProducto({ ...actual, ...req.body });
  await pool.query('UPDATE Productos SET ? WHERE id_producto = ?', [data, id]);

  const cambios = [];
  if (Number(actual.precio_venta) !== data.precio_venta) cambios.push(`precio $${actual.precio_venta} → $${data.precio_venta}`);
  if (Number(actual.stock) !== data.stock) cambios.push(`existencia ${actual.stock} → ${data.stock}`);
  if (actual.estatus !== data.estatus) cambios.push(`estatus ${data.estatus}`);
  await registrarBitacora(
    req.user.id_empleado,
    `Actualizó producto #${id} "${data.nombre}"${cambios.length ? ': ' + cambios.join(', ') : ''}`,
    'PRODUCTOS'
  );
  res.json({ mensaje: 'Producto actualizado.', id_producto: id, ...data });
}));

// POST /api/productos/:id/entradas - entrada de inventario (compra o ajuste)
router.post('/:id/entradas', soloAdmin, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'El producto');
  const body = req.body || {};
  const cantidad = v.number(body.cantidad, 'La cantidad', { gt: 0, max: 9999999 });
  const proveedorId = v.optionalId(body.proveedor_id, 'El proveedor');
  const costo = body.costo_unitario === undefined || body.costo_unitario === null || body.costo_unitario === ''
    ? null
    : v.number(body.costo_unitario, 'El costo unitario', { gt: 0, max: 9999999 });
  const nota = v.text(body.nota, 'La nota', { required: true, max: 255 });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[prod]] = await conn.query(
      `SELECT p.*, u.clave_sat AS unidad_clave, u.descripcion AS unidad_desc, u.permite_fraccion
       FROM Productos p JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
       WHERE p.id_producto = ? FOR UPDATE`,
      [id]
    );
    if (!prod) throw notFound('El producto no existe.');
    validarCantidadUnidad(cantidad, { clave_sat: prod.unidad_clave, descripcion: prod.unidad_desc, permite_fraccion: prod.permite_fraccion }, 'La cantidad');

    if (proveedorId) {
      const [[prov]] = await conn.query('SELECT estatus FROM Proveedores WHERE id_proveedor = ?', [proveedorId]);
      if (!prov) throw badRequest('El proveedor no existe.');
      if (prov.estatus !== 'ACTIVO') throw badRequest('El proveedor está inactivo.');
    }

    const [ins] = await conn.query(
      'INSERT INTO Entradas_Inventario (producto_id, proveedor_id, empleado_id, cantidad, costo_unitario, nota) VALUES (?, ?, ?, ?, ?, ?)',
      [id, proveedorId, req.user.id_empleado, cantidad, costo, nota]
    );
    if (Number(prod.stock) + cantidad > 99999999) {
      throw badRequest(`La existencia de "${prod.nombre}" no puede superar 99,999,999 unidades.`);
    }
    await conn.query('UPDATE Productos SET stock = stock + ? WHERE id_producto = ?', [cantidad, id]);

    // Si viene proveedor y costo, se actualiza su precio de compra
    if (proveedorId && costo) {
      await conn.query(
        `INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE precio_compra = VALUES(precio_compra)`,
        [proveedorId, id, costo]
      );
    }

    await registrarBitacora(req.user.id_empleado, `Entrada de ${cantidad} a "${prod.nombre}" (existencia ${prod.stock} → ${Number(prod.stock) + cantidad})`, 'INVENTARIO', conn);
    await conn.commit();
    res.status(201).json({ mensaje: 'Entrada registrada.', id_entrada: ins.insertId, stock: Number(prod.stock) + cantidad });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

module.exports = router;
