const express = require('express');
const { pool } = require('../config/db');
const { config } = require('../config');
const { authenticateToken, soloAdmin, registrarBitacora } = require('../middleware/auth');
const { generarComprobanteCFDI, RFC_PUBLICO_GENERAL } = require('../utils/cfdiGenerator');
const { generarPdfCFDI } = require('../utils/pdfGenerator');
const { enviarCfdiPorCorreo } = require('../utils/mailer');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/http');
const v = require('../utils/validate');

const router = express.Router();
router.use(authenticateToken);

const r2 = (n) => Math.round(Number(n) * 100) / 100;

async function cargarContextoCfdi(ventaId) {
  const [[venta]] = await pool.query(
    `SELECT v.*, mp.clave_sat AS metodo_pago_clave
     FROM Ventas v JOIN Metodos_Pago mp ON v.metodo_pago_id = mp.id_metodo_pago
     WHERE v.id_venta = ?`,
    [ventaId]
  );
  if (!venta) return null;

  const [[cliente]] = await pool.query(
    `SELECT c.*, r.clave_sat AS regimen_clave_sat FROM Clientes c
     JOIN Regimenes_Fiscales r ON c.regimen_fiscal_id = r.id_regimen WHERE c.id_cliente = ?`,
    [venta.cliente_id]
  );
  const [detalles] = await pool.query(
    `SELECT dv.*, p.nombre AS producto_nombre, p.clave_sat_id,
            u.clave_sat AS unidad_clave_sat, u.descripcion AS unidad_descripcion
     FROM Detalle_Ventas dv
     JOIN Productos p ON dv.producto_id = p.id_producto
     JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
     WHERE dv.venta_id = ?`,
    [ventaId]
  );
  const [formasPago] = await pool.query(
    `SELECT vfp.*, fp.clave_sat, fp.descripcion FROM Venta_Formas_Pago vfp
     JOIN Formas_Pago fp ON vfp.forma_pago_id = fp.id_forma_pago WHERE vfp.venta_id = ?`,
    [ventaId]
  );
  const [[cert]] = await pool.query(
    'SELECT * FROM Certificados_CSD WHERE estatus = "ACTIVO" AND UTC_TIMESTAMP() BETWEEN valido_desde AND valido_hasta LIMIT 1'
  );
  return { venta, cliente, detalles, formasPago, cert };
}

// Certificado con el que se timbró el comprobante (aunque ya no esté vigente)
async function certificadoDelComprobante(comp, certVigente) {
  const [[cert]] = await pool.query('SELECT * FROM Certificados_CSD WHERE id_certificado = ?', [comp.certificado_id]);
  return cert || certVigente;
}

// GET /api/ventas
router.get('/', asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT v.*, c.nombre_razon_social AS cliente_nombre, c.rfc AS cliente_rfc, c.email AS cliente_email,
           e.nombre AS empleado_nombre, mp.clave_sat AS metodo_pago_clave,
           ec.nombre AS cancelada_por_nombre,
           cf.id_fiscal, cf.uuid_folio_fiscal, cf.estatus_fiscal, cf.fecha_timbrado,
           cf.estatus_envio, cf.correo_enviado_a, cf.fecha_envio, cf.error_envio,
           (SELECT GROUP_CONCAT(DISTINCT fp.clave_sat ORDER BY fp.clave_sat)
              FROM Venta_Formas_Pago vfp JOIN Formas_Pago fp ON fp.id_forma_pago = vfp.forma_pago_id
             WHERE vfp.venta_id = v.id_venta) AS formas_pago_claves
    FROM Ventas v
    JOIN Clientes c ON v.cliente_id = c.id_cliente
    JOIN Empleados e ON v.empleado_id = e.id_empleado
    JOIN Metodos_Pago mp ON v.metodo_pago_id = mp.id_metodo_pago
    LEFT JOIN Empleados ec ON v.cancelada_por = ec.id_empleado
    LEFT JOIN Comprobantes_Fiscales cf ON v.id_venta = cf.venta_id
    ORDER BY v.id_venta DESC
    LIMIT 500
  `);
  res.json(rows);
}));

// GET /api/ventas/:id - detalle de una venta
router.get('/:id', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');
  const [[venta]] = await pool.query('SELECT * FROM Ventas WHERE id_venta = ?', [id]);
  if (!venta) throw notFound('La venta no existe.');
  const [detalles] = await pool.query(
    `SELECT dv.*, p.nombre AS producto_nombre, p.clave_sat_id FROM Detalle_Ventas dv
     JOIN Productos p ON p.id_producto = dv.producto_id WHERE dv.venta_id = ?`,
    [id]
  );
  const [pagos] = await pool.query(
    `SELECT vfp.*, fp.clave_sat, fp.descripcion FROM Venta_Formas_Pago vfp
     JOIN Formas_Pago fp ON fp.id_forma_pago = vfp.forma_pago_id WHERE vfp.venta_id = ?`,
    [id]
  );
  res.json({ ...venta, detalles, formas_pago: pagos });
}));

// POST /api/ventas - venta en transacción (bloquea el stock con FOR UPDATE)
router.post('/', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const clienteId = v.id(body.cliente_id, 'El cliente');
  const metodoId = v.optionalId(body.metodo_pago_id, 'El método de pago') || 1;

  // Renglones: se validan y se agrupan si el mismo producto viene repetido
  const items = new Map();
  v.array(body.items, 'Los productos de la venta', { max: 200 }).forEach((it, i) => {
    const productoId = v.id(it && it.producto_id, `El producto del renglón ${i + 1}`);
    const cantidad = v.number(it.cantidad ?? null, `La cantidad del renglón ${i + 1}`, { gt: 0, max: 99999 });
    items.set(productoId, r2((items.get(productoId) || 0) + cantidad));
  });

  const pagos = v.array(body.formas_pago, 'Las formas de pago', { max: 5 }).map((fp, i) => ({
    forma_pago_id: v.id(fp && fp.forma_pago_id, `La forma de pago ${i + 1}`),
    monto: v.number((fp || {}).monto, `El monto de la forma de pago ${i + 1}`, { min: 0, max: 99999999 })
  }));

  // Cliente activo
  const [[cliente]] = await pool.query('SELECT nombre_razon_social, estatus FROM Clientes WHERE id_cliente = ?', [clienteId]);
  if (!cliente) throw badRequest('El cliente no existe.');
  if (cliente.estatus !== 'ACTIVO') throw badRequest(`El cliente ${cliente.nombre_razon_social} está inactivo.`);

  // Método y formas de pago (c_MetodoPago / c_FormaPago) con la regla SAT PUE/PPD
  const [[metodo]] = await pool.query('SELECT * FROM Metodos_Pago WHERE id_metodo_pago = ?', [metodoId]);
  if (!metodo) throw badRequest('El método de pago no existe en el catálogo SAT (c_MetodoPago).');
  const idsFormas = [...new Set(pagos.map((p) => p.forma_pago_id))];
  const [fps] = await pool.query('SELECT id_forma_pago, clave_sat FROM Formas_Pago WHERE id_forma_pago IN (?)', [idsFormas]);
  if (fps.length !== idsFormas.length) throw badRequest('Alguna forma de pago no existe en el catálogo SAT (c_FormaPago).');
  const usa99 = fps.some((f) => f.clave_sat === '99');
  if (metodo.clave_sat === 'PPD' && (!usa99 || fps.length > 1)) {
    throw badRequest('Con método PPD la forma de pago debe ser únicamente 99 (Por definir).');
  }
  if (metodo.clave_sat === 'PUE' && usa99) {
    throw badRequest('Con método PUE no se permite la forma de pago 99 (Por definir). Usa PPD.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let subtotal = 0;
    let iva = 0;
    const detalles = [];
    // Orden por id para que dos cajas bloqueen las filas en el mismo orden (evita interbloqueos)
    for (const productoId of [...items.keys()].sort((a, b) => a - b)) {
      const cantidad = items.get(productoId);
      const [[prod]] = await conn.query(
        `SELECT p.*, u.clave_sat AS unidad_clave, u.permite_fraccion
         FROM Productos p JOIN Unidades_Medida u ON u.id_unidad = p.unidad_medida_id
         WHERE p.id_producto = ? FOR UPDATE`,
        [productoId]
      );
      if (!prod) throw badRequest(`El producto #${productoId} no existe.`);
      if (prod.estatus !== 'ACTIVO') throw badRequest(`"${prod.nombre}" está inactivo y no se puede vender.`);
      if (!prod.permite_fraccion && !Number.isInteger(cantidad)) {
        throw badRequest(`"${prod.nombre}" se vende por ${prod.unidad_clave}: la cantidad debe ser entera.`);
      }
      if (Number(prod.stock) < cantidad) {
        throw conflict(`Stock insuficiente para "${prod.nombre}". Disponible: ${Number(prod.stock)}, solicitado: ${cantidad}.`);
      }

      const importe = r2(Number(prod.precio_venta) * cantidad);
      const ivaLinea = r2(importe * Number(prod.tasa_iva));
      subtotal = r2(subtotal + importe);
      iva = r2(iva + ivaLinea);
      detalles.push([productoId, cantidad, Number(prod.precio_venta), importe, Number(prod.tasa_iva), ivaLinea]);

      await conn.query('UPDATE Productos SET stock = stock - ? WHERE id_producto = ?', [cantidad, productoId]);
    }

    const total = r2(subtotal + iva);
    const totalPagos = r2(pagos.reduce((s, p) => s + p.monto, 0));
    if (Math.abs(totalPagos - total) > 0.01) {
      throw badRequest(`La suma de las formas de pago ($${totalPagos.toFixed(2)}) no coincide con el total ($${total.toFixed(2)}).`);
    }

    // Folio consecutivo a partir del id (se inserta con un folio temporal único)
    const [ventaRes] = await conn.query(
      `INSERT INTO Ventas (folio, cliente_id, empleado_id, metodo_pago_id, fecha_hora, subtotal, iva, total, estatus)
       VALUES (UUID(), ?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?, 'COMPLETADA')`,
      [clienteId, req.user.id_empleado, metodo.id_metodo_pago, subtotal, iva, total]
    );
    const idVenta = ventaRes.insertId;
    const folio = `V-${String(idVenta).padStart(6, '0')}`;
    await conn.query('UPDATE Ventas SET folio = ? WHERE id_venta = ?', [folio, idVenta]);

    await conn.query(
      'INSERT INTO Detalle_Ventas (venta_id, producto_id, cantidad, precio_unitario, importe, tasa_iva, iva) VALUES ?',
      [detalles.map((d) => [idVenta, ...d])]
    );
    await conn.query(
      'INSERT INTO Venta_Formas_Pago (venta_id, forma_pago_id, monto) VALUES ?',
      [pagos.map((p) => [idVenta, p.forma_pago_id, p.monto])]
    );

    await registrarBitacora(req.user.id_empleado, `Registró venta ${folio} por $${total.toFixed(2)}`, 'VENTAS', conn);
    await conn.commit();
    res.status(201).json({ id_venta: idVenta, folio, metodo_pago: metodo.clave_sat, subtotal, iva, total });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

// POST /api/ventas/:id/timbrar
router.post('/:id/timbrar', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');

  const [[existente]] = await pool.query('SELECT * FROM Comprobantes_Fiscales WHERE venta_id = ?', [id]);
  if (existente) return res.json(existente);

  const ctx = await cargarContextoCfdi(id);
  if (!ctx) throw notFound('La venta no existe.');
  const { venta, cliente, detalles, formasPago, cert } = ctx;
  if (venta.estatus === 'CANCELADA') throw conflict(`La venta ${venta.folio} está cancelada; no se puede timbrar.`);
  if (!cert) throw badRequest('No hay un Certificado CSD activo y vigente configurado.');

  const cfdi = generarComprobanteCFDI({ venta, cliente, detalles, formasPago, certificado: cert });

  let idFiscal;
  try {
    const [ins] = await pool.query(
      `INSERT INTO Comprobantes_Fiscales
       (venta_id, certificado_id, uuid_folio_fiscal, cadena_original, sello_emisor, sello_sat,
        no_certificado_sat, fecha_timbrado, rfc_prov_certif, xml_timbrado, estatus_fiscal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TIMBRADO')`,
      [id, cert.id_certificado, cfdi.uuid_folio_fiscal, cfdi.cadena_original, cfdi.sello_emisor, cfdi.sello_sat,
        cfdi.no_certificado_sat, cfdi.fecha_timbrado, cfdi.rfc_prov_certif, cfdi.xml_timbrado]
    );
    idFiscal = ins.insertId;
  } catch (err) {
    // Doble clic / dos cajas timbrando a la vez: se devuelve el comprobante que ganó
    if (err.code === 'ER_DUP_ENTRY') {
      const [[ganador]] = await pool.query('SELECT * FROM Comprobantes_Fiscales WHERE venta_id = ?', [id]);
      return res.json(ganador);
    }
    throw err;
  }

  await registrarBitacora(req.user.id_empleado, `Timbró CFDI ${cfdi.uuid_folio_fiscal} (venta ${venta.folio})`, 'CFDI');

  // Generar PDF y enviar PDF + XML por correo (a Público en general no se envía a nadie).
  // Un fallo de correo o del PDF no debe perder el timbrado ya guardado.
  const comprobanteCompleto = { id_fiscal: idFiscal, ...cfdi, estatus_fiscal: 'TIMBRADO' };
  let envio;
  try {
    const pdfBuffer = await generarPdfCFDI({
      venta,
      cliente,
      detalles,
      formasPago,
      certificado: cert,
      comprobante: comprobanteCompleto
    });
    envio = await enviarCfdiPorCorreo({ venta, cliente, comprobante: comprobanteCompleto, pdfBuffer, detalles, formasPago });
  } catch (err) {
    envio = {
      estatus_envio: 'ERROR',
      correo_enviado_a: cliente.email || null,
      fecha_envio: null,
      error_envio: String(err.message || err).slice(0, 255)
    };
  }

  await pool.query(
    `UPDATE Comprobantes_Fiscales
     SET estatus_envio = ?, correo_enviado_a = ?, fecha_envio = ?, error_envio = ?
     WHERE id_fiscal = ?`,
    [envio.estatus_envio, envio.correo_enviado_a, envio.fecha_envio, envio.error_envio, idFiscal]
  );

  if (envio.estatus_envio === 'ENVIADO') {
    await registrarBitacora(req.user.id_empleado, `Envió CFDI ${venta.folio} (PDF y XML) a ${envio.correo_enviado_a}`, 'CFDI');
  }

  res.status(201).json({ ...comprobanteCompleto, ...envio, buzon_prueba: config.smtp.buzonPrueba });
}));

// POST /api/ventas/:id/enviar-correo - envía o reenvía PDF y XML al cliente
router.post('/:id/enviar-correo', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');
  // Correo destino opcional (p. ej. el del profesor); si no se envía, se usa el del cliente
  const destinatario = v.email((req.body || {}).correo, { required: false });
  const [[comp]] = await pool.query('SELECT * FROM Comprobantes_Fiscales WHERE venta_id = ?', [id]);
  if (!comp) throw notFound('Esta venta aún no ha sido timbrada.');

  const ctx = await cargarContextoCfdi(id);
  if (!ctx) throw notFound('La venta no existe.');
  const { venta, cliente, detalles, formasPago, cert } = ctx;
  if (venta.estatus === 'CANCELADA') throw conflict(`La venta ${venta.folio} está cancelada.`);
  if (cliente.rfc === RFC_PUBLICO_GENERAL) {
    throw badRequest('Las ventas a Público en general no se envían por correo.');
  }

  const pdfBuffer = await generarPdfCFDI({
    venta,
    cliente,
    detalles,
    formasPago,
    certificado: await certificadoDelComprobante(comp, cert),
    comprobante: comp
  });
  const envio = await enviarCfdiPorCorreo({ venta, cliente, comprobante: comp, pdfBuffer, destinatario, detalles, formasPago });

  await pool.query(
    `UPDATE Comprobantes_Fiscales
     SET estatus_envio = ?, correo_enviado_a = ?, fecha_envio = ?, error_envio = ?
     WHERE id_fiscal = ?`,
    [envio.estatus_envio, envio.correo_enviado_a, envio.fecha_envio, envio.error_envio, comp.id_fiscal]
  );

  if (envio.estatus_envio === 'ENVIADO') {
    await registrarBitacora(req.user.id_empleado, `Reenvió CFDI ${venta.folio} (PDF y XML) a ${envio.correo_enviado_a}`, 'CFDI');
    return res.json({ mensaje: `Factura (PDF y XML) enviada a ${envio.correo_enviado_a}.`, ...envio, buzon_prueba: config.smtp.buzonPrueba });
  }
  throw badRequest(envio.error_envio || 'No se pudo enviar el correo.');
}));

// POST /api/ventas/:id/cancelar - devuelve el stock y cancela el CFDI (solo administradores)
router.post('/:id/cancelar', soloAdmin, asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');
  const motivo = v.text((req.body || {}).motivo, 'El motivo de cancelación', { min: 5, max: 255 });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[venta]] = await conn.query('SELECT * FROM Ventas WHERE id_venta = ? FOR UPDATE', [id]);
    if (!venta) throw notFound('La venta no existe.');
    if (venta.estatus === 'CANCELADA') throw conflict(`La venta ${venta.folio} ya estaba cancelada.`);

    const [detalles] = await conn.query(
      'SELECT producto_id, cantidad FROM Detalle_Ventas WHERE venta_id = ? ORDER BY producto_id',
      [id]
    );
    for (const d of detalles) {
      await conn.query('UPDATE Productos SET stock = stock + ? WHERE id_producto = ?', [d.cantidad, d.producto_id]);
    }
    await conn.query(
      `UPDATE Ventas SET estatus = 'CANCELADA', motivo_cancelacion = ?, cancelada_por = ?, fecha_cancelacion = UTC_TIMESTAMP()
       WHERE id_venta = ?`,
      [motivo, req.user.id_empleado, id]
    );
    const [cf] = await conn.query(
      `UPDATE Comprobantes_Fiscales SET estatus_fiscal = 'CANCELADO', fecha_cancelacion = UTC_TIMESTAMP()
       WHERE venta_id = ? AND estatus_fiscal = 'TIMBRADO'`,
      [id]
    );

    await registrarBitacora(
      req.user.id_empleado,
      `Canceló venta ${venta.folio} ($${Number(venta.total).toFixed(2)})${cf.affectedRows ? ' y su CFDI' : ''}. Motivo: ${motivo}`,
      'VENTAS',
      conn
    );
    await conn.commit();
    res.json({ mensaje: `Venta ${venta.folio} cancelada. Se regresó el stock de ${detalles.length} producto(s).`, cfdi_cancelado: cf.affectedRows > 0 });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

// GET /api/ventas/:id/xml
router.get('/:id/xml', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');
  const [[row]] = await pool.query(
    `SELECT cf.*, v.folio FROM Comprobantes_Fiscales cf JOIN Ventas v ON cf.venta_id = v.id_venta WHERE cf.venta_id = ?`,
    [id]
  );
  if (!row) throw notFound('Esta venta aún no ha sido timbrada.');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="CFDI_${row.folio}_${row.uuid_folio_fiscal}.xml"`);
  res.send(row.xml_timbrado);
}));

// GET /api/ventas/:id/pdf
router.get('/:id/pdf', asyncHandler(async (req, res) => {
  const id = v.id(req.params.id, 'La venta');
  const [[comp]] = await pool.query('SELECT * FROM Comprobantes_Fiscales WHERE venta_id = ?', [id]);
  if (!comp) throw notFound('Esta venta aún no ha sido timbrada.');

  const ctx = await cargarContextoCfdi(id);
  if (!ctx) throw notFound('La venta no existe.');
  const { venta, cliente, detalles, formasPago, cert } = ctx;

  const pdfBuffer = await generarPdfCFDI({
    venta,
    cliente,
    detalles,
    formasPago,
    certificado: await certificadoDelComprobante(comp, cert),
    comprobante: comp
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="CFDI_${venta.folio}_${comp.uuid_folio_fiscal}.pdf"`);
  res.send(pdfBuffer);
}));

module.exports = router;
