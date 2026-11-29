const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { validarNombres, validarNombreEstricto } = require('../middleware/validateNames');
const { analizarRFC, mensajeErrorRFC } = require('../utils/validators');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
// Proveedores y precios de compra: información sensible, solo administradores
router.use(authenticateToken, soloAdmin);

const validarNombreProv = validarNombres([
  { field: 'razon_social', label: 'La razón social', required: true, max: 150 }
]);

function validarProveedor(body) {
  const rfc = analizarRFC(body.rfc);
  if (!rfc.valido) throw badRequest(mensajeErrorRFC(rfc), rfc.errores);
  if (rfc.tipo === 'Genérico') throw badRequest('Un proveedor no puede usar un RFC genérico.');
  return {
    razon_social: validarNombreEstricto(body.razon_social, 'La razón social', { required: true, max: 150 }).toUpperCase(),
    rfc: rfc.rfc,
    telefono: v.telefono(body.telefono, { required: true }),
    estatus: v.estatus(body.estatus)
  };
}

// GET /api/proveedores
router.get('/', asyncHandler(async (_req, res) => {
  const [proveedores] = await pool.query('SELECT * FROM Proveedores ORDER BY id_proveedor DESC');
  const [productos] = await pool.query(`
    SELECT pp.*, pr.nombre AS producto_nombre, pr.precio_venta
    FROM Proveedor_Productos pp
    JOIN Productos pr ON pp.producto_id = pr.id_producto
    ORDER BY pr.nombre
  `);
  res.json(proveedores.map((prov) => ({ ...prov, productos: productos.filter((p) => p.proveedor_id === prov.id_proveedor) })));
}));

// POST /api/proveedores
router.post('/', validarNombreProv, asyncHandler(async (req, res) => {
  const data = validarProveedor(req.body || {});
  try {
    const [result] = await pool.query('INSERT INTO Proveedores SET ?', [data]);
    await registrarBitacora(req.user.id_empleado, `Registró proveedor ${data.rfc} - ${data.razon_social}`, 'PROVEEDORES');
    res.status(201).json({ mensaje: 'Proveedor registrado.', id_proveedor: result.insertId, ...data });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe un proveedor con el RFC ${data.rfc}.`);
    throw err;
  }
}));

// PUT /api/proveedores/:id - acepta cambios parciales
router.put('/:id', validarNombreProv, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'El proveedor');
  const [[actual]] = await pool.query('SELECT * FROM Proveedores WHERE id_proveedor = ?', [id]);
  if (!actual) throw notFound('El proveedor no existe.');
  const data = validarProveedor({ ...actual, ...req.body });
  try {
    await pool.query('UPDATE Proveedores SET ? WHERE id_proveedor = ?', [data, id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe otro proveedor con el RFC ${data.rfc}.`);
    throw err;
  }
  await registrarBitacora(req.user.id_empleado, `Actualizó proveedor #${id} (${data.rfc})`, 'PROVEEDORES');
  res.json({ mensaje: 'Proveedor actualizado.', id_proveedor: id, ...data });
}));

// POST /api/proveedores/:id/productos - asigna o actualiza el precio de compra
router.post('/:id/productos', asyncHandler(async (req, res) => {
  const proveedorId = v.id(req.params.id, 'El proveedor');
  const body = req.body || {};
  const productoId = v.id(body.producto_id, 'El producto');
  const precio = v.number(body.precio_compra, 'El precio de compra', { gt: 0, max: 9999999 });
  const codigo = v.text(body.codigo_proveedor, 'El código del proveedor', { required: true, max: 50 });

  const [[prov]] = await pool.query('SELECT razon_social, estatus FROM Proveedores WHERE id_proveedor = ?', [proveedorId]);
  if (!prov) throw notFound('El proveedor no existe.');
  if (prov.estatus !== 'ACTIVO') throw badRequest('El proveedor está inactivo.');
  const [[prod]] = await pool.query('SELECT nombre, precio_venta FROM Productos WHERE id_producto = ?', [productoId]);
  if (!prod) throw badRequest('El producto no existe.');

  const [result] = await pool.query(
    `INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra, codigo_proveedor) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE precio_compra = VALUES(precio_compra), codigo_proveedor = VALUES(codigo_proveedor)`,
    [proveedorId, productoId, precio, codigo]
  );
  const actualizado = result.affectedRows === 2; // MySQL: 1 = insertado, 2 = actualizado
  await registrarBitacora(
    req.user.id_empleado,
    `${actualizado ? 'Actualizó' : 'Asignó'} precio de compra $${precio} de "${prod.nombre}" con ${prov.razon_social}`,
    'PROVEEDORES'
  );
  res.status(actualizado ? 200 : 201).json({
    mensaje: actualizado ? 'Precio de compra actualizado.' : 'Precio de compra asignado.',
    proveedor_id: proveedorId,
    producto_id: productoId,
    precio_compra: precio,
    aviso: precio >= Number(prod.precio_venta) ? `El precio de compra es mayor o igual al de venta ($${prod.precio_venta}).` : undefined
  });
}));

// DELETE /api/proveedores/:id/productos/:productoId - quita el producto del proveedor
router.delete('/:id/productos/:productoId', asyncHandler(async (req, res) => {
  const proveedorId = v.id(req.params.id, 'El proveedor');
  const productoId = v.id(req.params.productoId, 'El producto');
  const [result] = await pool.query('DELETE FROM Proveedor_Productos WHERE proveedor_id = ? AND producto_id = ?', [proveedorId, productoId]);
  if (result.affectedRows === 0) throw notFound('Ese producto no está asignado al proveedor.');
  await registrarBitacora(req.user.id_empleado, `Quitó producto #${productoId} del proveedor #${proveedorId}`, 'PROVEEDORES');
  res.json({ mensaje: 'Producto desvinculado del proveedor.' });
}));

module.exports = router;
