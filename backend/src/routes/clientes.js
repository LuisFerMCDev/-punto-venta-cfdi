const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { analizarRFC, mensajeErrorRFC } = require('../utils/validators');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
router.use(authenticateToken);

const SELECT_CLIENTES = `
  SELECT c.*, r.clave_sat AS regimen_clave_sat, r.descripcion AS regimen_descripcion,
         u.descripcion AS uso_cfdi_descripcion
  FROM Clientes c
  JOIN Regimenes_Fiscales r ON c.regimen_fiscal_id = r.id_regimen
  JOIN Usos_CFDI u ON c.uso_cfdi = u.clave_sat`;

// Valida y normaliza los datos del cliente, incluyendo las reglas cruzadas del SAT:
// el régimen y el uso de CFDI deben corresponder al tipo de RFC (física / moral).
async function validarCliente(body) {
  const nombre = v.text(body.nombre_razon_social, 'El nombre o razón social', { max: 150 });

  const rfc = analizarRFC(body.rfc);
  if (!rfc.valido) throw badRequest(mensajeErrorRFC(rfc), rfc.errores);
  const generico = rfc.tipo === 'Genérico';
  const fisica = rfc.tipo === 'Persona física' || generico;

  const regimenId = v.id(body.regimen_fiscal_id, 'El régimen fiscal');
  const [[regimen]] = await pool.query('SELECT * FROM Regimenes_Fiscales WHERE id_regimen = ?', [regimenId]);
  if (!regimen) throw badRequest('El régimen fiscal seleccionado no existe en el catálogo SAT.');

  const usoClave = v.text(body.uso_cfdi || (generico ? 'S01' : 'G03'), 'El uso de CFDI', { max: 4 });
  const [[uso]] = await pool.query('SELECT * FROM Usos_CFDI WHERE clave_sat = ?', [usoClave]);
  if (!uso) throw badRequest(`El uso de CFDI "${usoClave}" no existe en el catálogo SAT.`);

  if (generico) {
    if (regimen.clave_sat !== '616') throw badRequest('Para el RFC genérico el régimen fiscal debe ser 616 (Sin obligaciones fiscales).');
    if (uso.clave_sat !== 'S01') throw badRequest('Para el RFC genérico el uso de CFDI debe ser S01 (Sin efectos fiscales).');
  } else {
    if (fisica && !regimen.aplica_fisica) {
      throw badRequest(`El régimen ${regimen.clave_sat} (${regimen.descripcion}) es solo para personas morales, y el RFC ${rfc.rfc} es de persona física.`);
    }
    if (!fisica && !regimen.aplica_moral) {
      throw badRequest(`El régimen ${regimen.clave_sat} (${regimen.descripcion}) es solo para personas físicas, y el RFC ${rfc.rfc} es de persona moral.`);
    }
    if (fisica ? !uso.aplica_fisica : !uso.aplica_moral) {
      throw badRequest(`El uso de CFDI ${uso.clave_sat} no aplica a ${fisica ? 'personas físicas' : 'personas morales'}.`);
    }
  }

  return {
    nombre_razon_social: nombre.toUpperCase(),
    rfc: rfc.rfc,
    regimen_fiscal_id: regimenId,
    codigo_postal: v.codigoPostal(body.codigo_postal),
    uso_cfdi: uso.clave_sat,
    email: v.email(body.email),
    estatus: v.estatus(body.estatus)
  };
}

// GET /api/clientes
router.get('/', asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`${SELECT_CLIENTES} ORDER BY c.id_cliente DESC`);
  res.json(rows);
}));

// POST /api/clientes - cualquier empleado puede registrar clientes desde la caja
router.post('/', asyncHandler(async (req, res) => {
  const data = await validarCliente(req.body || {});
  try {
    const [result] = await pool.query('INSERT INTO Clientes SET ?', [data]);
    await registrarBitacora(req.user.id_empleado, `Registró cliente ${data.rfc} - ${data.nombre_razon_social}`, 'CLIENTES');
    res.status(201).json({ mensaje: 'Cliente registrado.', id_cliente: result.insertId, ...data });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe un cliente con el RFC ${data.rfc}.`);
    throw err;
  }
}));

// PUT /api/clientes/:id - solo administradores. Acepta cambios parciales.
router.put('/:id', soloAdmin, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'El cliente');
  const [[actual]] = await pool.query('SELECT * FROM Clientes WHERE id_cliente = ?', [id]);
  if (!actual) throw notFound('El cliente no existe.');

  const data = await validarCliente({ ...actual, ...req.body });
  try {
    await pool.query('UPDATE Clientes SET ? WHERE id_cliente = ?', [data, id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict(`Ya existe otro cliente con el RFC ${data.rfc}.`);
    throw err;
  }
  await registrarBitacora(req.user.id_empleado, `Actualizó cliente #${id} (${data.rfc})`, 'CLIENTES');
  res.json({ mensaje: 'Cliente actualizado.', id_cliente: id, ...data });
}));

module.exports = router;
