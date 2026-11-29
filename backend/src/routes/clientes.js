const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { validarNombres, validarNombreEstricto } = require('../middleware/validateNames');
const { analizarRFC, mensajeErrorRFC, validarInicialesRFC } = require('../utils/validators');
const { RFC_PUBLICO_GENERAL } = require('../utils/cfdiGenerator');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
router.use(authenticateToken);

const validarNombresCliente = validarNombres([
  { field: 'nombre', label: 'El nombre', required: false, max: 60 },
  { field: 'apellido_paterno', label: 'El apellido paterno', required: false, max: 60 },
  { field: 'apellido_materno', label: 'El apellido materno', required: false, max: 60 },
  { field: 'nombre_razon_social', label: 'El nombre o razón social', required: false, max: 150 }
]);

const SELECT_CLIENTES = `
  SELECT c.*, r.clave_sat AS regimen_clave_sat, r.descripcion AS regimen_descripcion,
         u.descripcion AS uso_cfdi_descripcion
  FROM Clientes c
  JOIN Regimenes_Fiscales r ON c.regimen_fiscal_id = r.id_regimen
  JOIN Usos_CFDI u ON c.uso_cfdi = u.clave_sat`;

// Valida y normaliza los datos del cliente, incluyendo las reglas cruzadas del SAT:
// el régimen y el uso de CFDI deben corresponder al tipo de RFC (física / moral),
// y las iniciales del RFC deben corresponder al nombre o razón social.
async function validarCliente(body) {
  const rfc = analizarRFC(body.rfc);
  if (!rfc.valido) throw badRequest(mensajeErrorRFC(rfc), rfc.errores);
  const generico = rfc.tipo === 'Genérico';
  const fisica = rfc.tipo === 'Persona física';
  const fisicaOReg = fisica || generico;

  let nombre = null;
  let apellidoPaterno = null;
  let apellidoMaterno = null;
  let nombreRazonSocial;
  let emailCliente;

  if (fisica) {
    nombre = validarNombreEstricto(body.nombre, 'El nombre', { required: true, max: 60 }).toUpperCase();
    apellidoPaterno = validarNombreEstricto(body.apellido_paterno, 'El apellido paterno', { required: true, max: 60 }).toUpperCase();
    apellidoMaterno = validarNombreEstricto(body.apellido_materno, 'El apellido materno', { required: true, max: 60 }).toUpperCase();
    nombreRazonSocial = `${nombre} ${apellidoPaterno} ${apellidoMaterno}`;
    if (nombreRazonSocial.length > 150) {
      throw badRequest('El nombre completo no puede exceder 150 caracteres.');
    }
    const ini = validarInicialesRFC({
      rfc: rfc.rfc,
      tipo: rfc.tipo,
      nombre,
      apellido_paterno: apellidoPaterno,
      apellido_materno: apellidoMaterno
    });
    if (!ini.valido) throw badRequest(ini.mensaje);
    emailCliente = v.email(body.email, { required: true });
  } else if (rfc.tipo === 'Persona moral') {
    nombreRazonSocial = validarNombreEstricto(body.nombre_razon_social, 'La razón social', { required: true, max: 150 }).toUpperCase();
    const ini = validarInicialesRFC({
      rfc: rfc.rfc,
      tipo: rfc.tipo,
      nombre_razon_social: nombreRazonSocial
    });
    if (!ini.valido) throw badRequest(ini.mensaje);
    emailCliente = v.email(body.email, { required: true });
  } else {
    nombreRazonSocial = validarNombreEstricto(body.nombre_razon_social, 'El nombre o razón social', { required: true, max: 150 }).toUpperCase();
    // Público en general nunca guarda ni recibe correo
    emailCliente = rfc.rfc === RFC_PUBLICO_GENERAL ? null : v.email(body.email, { required: false });
  }

  const regimenId = v.id(body.regimen_fiscal_id, 'El régimen fiscal');
  const [[regimen]] = await pool.query('SELECT * FROM Regimenes_Fiscales WHERE id_regimen = ?', [regimenId]);
  if (!regimen) throw badRequest('El régimen fiscal seleccionado no existe en el catálogo SAT.');

  const usoClave = v.text(body.uso_cfdi, 'El uso de CFDI', { max: 4 });
  const [[uso]] = await pool.query('SELECT * FROM Usos_CFDI WHERE clave_sat = ?', [usoClave]);
  if (!uso) throw badRequest(`El uso de CFDI "${usoClave}" no existe en el catálogo SAT.`);

  if (generico) {
    if (regimen.clave_sat !== '616') throw badRequest('Para el RFC genérico el régimen fiscal debe ser 616 (Sin obligaciones fiscales).');
    if (uso.clave_sat !== 'S01') throw badRequest('Para el RFC genérico el uso de CFDI debe ser S01 (Sin efectos fiscales).');
  } else {
    if (fisicaOReg && !regimen.aplica_fisica) {
      throw badRequest(`El régimen ${regimen.clave_sat} (${regimen.descripcion}) es solo para personas morales, y el RFC ${rfc.rfc} es de persona física.`);
    }
    if (!fisicaOReg && !regimen.aplica_moral) {
      throw badRequest(`El régimen ${regimen.clave_sat} (${regimen.descripcion}) es solo para personas físicas, y el RFC ${rfc.rfc} es de persona moral.`);
    }
    if (fisicaOReg ? !uso.aplica_fisica : !uso.aplica_moral) {
      throw badRequest(`El uso de CFDI ${uso.clave_sat} no aplica a ${fisicaOReg ? 'personas físicas' : 'personas morales'}.`);
    }
  }

  return {
    nombre_razon_social: nombreRazonSocial,
    nombre,
    apellido_paterno: apellidoPaterno,
    apellido_materno: apellidoMaterno,
    rfc: rfc.rfc,
    regimen_fiscal_id: regimenId,
    codigo_postal: v.codigoPostal(body.codigo_postal),
    uso_cfdi: uso.clave_sat,
    email: emailCliente,
    estatus: v.estatus(body.estatus)
  };
}

// GET /api/clientes
router.get('/', asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`${SELECT_CLIENTES} ORDER BY c.id_cliente DESC`);
  res.json(rows);
}));

// POST /api/clientes - cualquier empleado puede registrar clientes desde la caja
router.post('/', validarNombresCliente, asyncHandler(async (req, res) => {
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
router.put('/:id', soloAdmin, validarNombresCliente, asyncHandler(async (req, res) => {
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
