const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { validarNombres, validarNombreEstricto } = require('../middleware/validateNames');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
router.use(authenticateToken);

const validarNombreUnidad = validarNombres([
  { field: 'descripcion', label: 'La descripción', required: true, max: 50 }
]);
const validarNombreCategoria = validarNombres([
  { field: 'nombre_categoria', label: 'El nombre de la categoría', required: true, max: 100 }
]);

const lista = (sql) => asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(sql);
  res.json(rows);
});

// ---------- Consultas (todos los empleados) ----------
router.get('/regimenes', lista('SELECT * FROM Regimenes_Fiscales ORDER BY clave_sat'));        // c_RegimenFiscal
router.get('/usos-cfdi', lista('SELECT * FROM Usos_CFDI ORDER BY clave_sat'));                  // c_UsoCFDI
router.get('/unidades', lista('SELECT * FROM Unidades_Medida ORDER BY clave_sat'));             // c_ClaveUnidad
router.get('/formas-pago', lista('SELECT * FROM Formas_Pago ORDER BY clave_sat'));              // c_FormaPago
router.get('/metodos-pago', lista('SELECT * FROM Metodos_Pago ORDER BY id_metodo_pago'));       // c_MetodoPago
router.get('/categorias', lista('SELECT * FROM Categorias ORDER BY nombre_categoria'));

// Claves de producto (c_ClaveProdServ). ?q= busca por clave o descripción
router.get('/claves-productos', asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 50) : '';
  const [rows] = q
    ? await pool.query(
        'SELECT * FROM Claves_Productos_SAT WHERE clave_sat LIKE ? OR descripcion LIKE ? ORDER BY clave_sat LIMIT 50',
        [`${q}%`, `%${q}%`]
      )
    : await pool.query('SELECT * FROM Claves_Productos_SAT ORDER BY clave_sat');
  res.json(rows);
}));

// ---------- Unidades de medida (solo administradores) ----------
function validarUnidad(body) {
  const clave = v.text(body.clave_sat, 'La clave de unidad', { max: 3 }).toUpperCase();
  if (!/^[A-Z0-9]{2,3}$/.test(clave)) throw badRequest(`La clave de unidad "${clave}" debe tener 2 o 3 letras/números (ej. H87, KGM).`);
  return {
    clave_sat: clave,
    descripcion: validarNombreEstricto(body.descripcion, 'La descripción', { required: true, max: 50 }),
    permite_fraccion: v.bool(body.permite_fraccion),
    estatus: v.estatus(body.estatus)
  };
}

router.post('/unidades', soloAdmin, validarNombreUnidad, asyncHandler(async (req, res) => {
  const data = validarUnidad(req.body || {});
  try {
    const [r] = await pool.query('INSERT INTO Unidades_Medida SET ?', [data]);
    await registrarBitacora(req.user.id_empleado, `Registró unidad ${data.clave_sat} (${data.descripcion})`, 'CATALOGOS');
    res.status(201).json({ mensaje: 'Unidad registrada.', id_unidad: r.insertId, ...data });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`La unidad ${data.clave_sat} ya existe.`);
    throw err;
  }
}));

router.put('/unidades/:id', soloAdmin, validarNombreUnidad, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La unidad');
  const [[actual]] = await pool.query('SELECT * FROM Unidades_Medida WHERE id_unidad = ?', [id]);
  if (!actual) throw notFound('La unidad no existe.');
  const data = validarUnidad({ ...actual, ...req.body });
  if (data.estatus === 'INACTIVO') {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM Productos WHERE unidad_medida_id = ? AND estatus = "ACTIVO"', [id]);
    if (n > 0) throw conflict(`No se puede desactivar: ${n} producto(s) activo(s) usan la unidad ${data.clave_sat}.`);
  }
  if (actual.permite_fraccion && !data.permite_fraccion) {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM Productos WHERE unidad_medida_id = ? AND stock <> FLOOR(stock)', [id]);
    if (n > 0) throw conflict(`No se puede quitar la opción de fracciones: ${n} producto(s) tienen existencia fraccionaria.`);
  }
  try {
    await pool.query('UPDATE Unidades_Medida SET ? WHERE id_unidad = ?', [data, id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`La unidad ${data.clave_sat} ya existe.`);
    throw err;
  }
  await registrarBitacora(req.user.id_empleado, `Actualizó unidad ${data.clave_sat}`, 'CATALOGOS');
  res.json({ mensaje: 'Unidad actualizada.', id_unidad: id, ...data });
}));

// ---------- Categorías (solo administradores) ----------
function validarCategoria(body) {
  return {
    nombre_categoria: validarNombreEstricto(body.nombre_categoria, 'El nombre de la categoría', { required: true, max: 100 }),
    descripcion: v.text(body.descripcion, 'La descripción', { required: true, max: 500 })
  };
}

router.post('/categorias', soloAdmin, validarNombreCategoria, asyncHandler(async (req, res) => {
  const data = validarCategoria(req.body || {});
  try {
    const [r] = await pool.query('INSERT INTO Categorias SET ?', [data]);
    await registrarBitacora(req.user.id_empleado, `Registró categoría "${data.nombre_categoria}"`, 'CATALOGOS');
    res.status(201).json({ mensaje: 'Categoría creada.', id_categoria: r.insertId, ...data });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe la categoría "${data.nombre_categoria}".`);
    throw err;
  }
}));

router.put('/categorias/:id', soloAdmin, validarNombreCategoria, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La categoría');
  const [[actual]] = await pool.query('SELECT * FROM Categorias WHERE id_categoria = ?', [id]);
  if (!actual) throw notFound('La categoría no existe.');
  const data = validarCategoria({ ...actual, ...req.body });
  try {
    await pool.query('UPDATE Categorias SET ? WHERE id_categoria = ?', [data, id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe la categoría "${data.nombre_categoria}".`);
    throw err;
  }
  await registrarBitacora(req.user.id_empleado, `Actualizó categoría "${data.nombre_categoria}"`, 'CATALOGOS');
  res.json({ mensaje: 'Categoría actualizada.', id_categoria: id, ...data });
}));

module.exports = router;
