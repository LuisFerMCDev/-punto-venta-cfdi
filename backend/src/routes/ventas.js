const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { generarComprobanteCFDI } = require('../utils/cfdiGenerator');

const router = express.Router();

router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT v.*, c.nombre_razon_social AS cliente_nombre, c.rfc AS cliente_rfc,
             e.nombre AS empleado_nombre, mp.clave_sat AS metodo_pago_clave,
             cf.id_fiscal, cf.uuid_folio_fiscal, cf.estatus_fiscal, cf.fecha_timbrado
      FROM Ventas v
      JOIN Clientes c ON v.cliente_id = c.id_cliente
      JOIN Empleados e ON v.empleado_id = e.id_empleado
      JOIN Metodos_Pago mp ON v.metodo_pago_id = mp.id_metodo_pago
      LEFT JOIN Comprobantes_Fiscales cf ON v.id_venta = cf.venta_id
      ORDER BY v.id_venta DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { cliente_id, items, formas_pago, metodo_pago_id } = req.body;
    if (!cliente_id || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Se requiere cliente_id y al menos un producto en items.' });
    }
    if (!Array.isArray(formas_pago) || formas_pago.length === 0) {
      return res.status(400).json({ error: 'Se requiere al menos una forma de pago con su monto.' });
    }

    // Método de pago (c_MetodoPago). Por defecto PUE.
    const [metodos] = await conn.query(
      'SELECT * FROM Metodos_Pago WHERE id_metodo_pago = ?',
      [metodo_pago_id ? Number(metodo_pago_id) : 1]
    );
    if (metodos.length === 0) {
      return res.status(400).json({ error: 'El método de pago no existe en el catálogo SAT (c_MetodoPago).' });
    }
    const metodo = metodos[0];

    // Reglas SAT: PPD exige forma de pago 99 (Por definir); PUE no la permite.
    const [fps] = await conn.query(
      'SELECT id_forma_pago, clave_sat FROM Formas_Pago WHERE id_forma_pago IN (?)',
      [formas_pago.map((fp) => Number(fp.forma_pago_id))]
    );
    if (fps.length !== new Set(formas_pago.map((fp) => Number(fp.forma_pago_id))).size) {
      return res.status(400).json({ error: 'Alguna forma de pago no existe en el catálogo SAT (c_FormaPago).' });
    }
    const usa99 = fps.some((f) => f.clave_sat === '99');
    if (metodo.clave_sat === 'PPD' && (!usa99 || fps.length > 1)) {
      return res.status(400).json({ error: 'Con método PPD la forma de pago debe ser 99 (Por definir).' });
    }
    if (metodo.clave_sat === 'PUE' && usa99) {
      return res.status(400).json({ error: 'Con método PUE no se permite la forma de pago 99 (Por definir). Usa PPD.' });
    }

    await conn.beginTransaction();

    let subtotal = 0;
    const detallesCalculados = [];

    for (const item of items) {
      const [prodRows] = await conn.query(
        'SELECT * FROM Productos WHERE id_producto = ? FOR UPDATE',
        [item.producto_id]
      );
      if (prodRows.length === 0) {
        throw new Error(`Producto con ID ${item.producto_id} no existe.`);
      }
      const prod = prodRows[0];
      const cantidad = Number(item.cantidad);
      if (cantidad <= 0) throw new Error(`Cantidad inválida para producto "${prod.nombre}".`);
      if (Number(prod.stock) < cantidad) {
        throw new Error(`Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock}, Solicitado: ${cantidad}`);
      }

      const precioUnitario = Number(prod.precio_venta);
      const importe = Number((precioUnitario * cantidad).toFixed(2));
      subtotal += importe;

      detallesCalculados.push({
        producto_id: prod.id_producto,
        cantidad,
        precio_unitario: precioUnitario,
        importe
      });

      await conn.query(
        'UPDATE Productos SET stock = stock - ? WHERE id_producto = ?',
        [cantidad, prod.id_producto]
      );
    }

    subtotal = Number(subtotal.toFixed(2));
    const iva = Number((subtotal * 0.16).toFixed(2));
    const total = Number((subtotal + iva).toFixed(2));

    const totalPagos = formas_pago.reduce((acc, fp) => acc + Number(fp.monto), 0);
    if (Math.abs(totalPagos - total) > 0.05) {
      throw new Error(`La suma de formas de pago ($${totalPagos.toFixed(2)}) no coincide con el total ($${total.toFixed(2)}).`);
    }

    const folio = `V-${Date.now().toString().slice(-8)}`;
    const [ventaRes] = await conn.query(
      `INSERT INTO Ventas (folio, cliente_id, empleado_id, metodo_pago_id, fecha_hora, subtotal, iva, total, estatus)
       VALUES (?, ?, ?, ?, NOW(), ?, ?, ?, 'COMPLETADA')`,
      [folio, cliente_id, req.user.id_empleado, metodo.id_metodo_pago, subtotal, iva, total]
    );
    const idVenta = ventaRes.insertId;

    for (const det of detallesCalculados) {
      await conn.query(
        `INSERT INTO Detalle_Ventas (venta_id, producto_id, cantidad, precio_unitario, importe)
         VALUES (?, ?, ?, ?, ?)`,
        [idVenta, det.producto_id, det.cantidad, det.precio_unitario, det.importe]
      );
    }

    for (const fp of formas_pago) {
      await conn.query(
        'INSERT INTO Venta_Formas_Pago (venta_id, forma_pago_id, monto) VALUES (?, ?, ?)',
        [idVenta, fp.forma_pago_id, Number(fp.monto)]
      );
    }

    await conn.commit();
    await registrarBitacora(req.user.id_empleado, `Registró venta ${folio} por $${total}`, 'VENTAS');

    res.status(201).json({ id_venta: idVenta, folio, metodo_pago: metodo.clave_sat, subtotal, iva, total });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ error: err.message });
  } finally {
    conn.release();
  }
});

router.post('/:id/timbrar', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const [existing] = await pool.query('SELECT * FROM Comprobantes_Fiscales WHERE venta_id = ?', [id]);
    if (existing.length > 0) {
      return res.json(existing[0]);
    }

    const [ventas] = await pool.query(
      `SELECT v.*, mp.clave_sat AS metodo_pago_clave
       FROM Ventas v JOIN Metodos_Pago mp ON v.metodo_pago_id = mp.id_metodo_pago
       WHERE v.id_venta = ?`,
      [id]
    );
    if (ventas.length === 0) {
      return res.status(404).json({ error: 'Venta no encontrada.' });
    }
    const venta = ventas[0];

    const [clientes] = await pool.query(`
      SELECT c.*, r.clave_sat AS regimen_clave_sat
      FROM Clientes c
      JOIN Regimenes_Fiscales r ON c.regimen_fiscal_id = r.id_regimen
      WHERE c.id_cliente = ?
    `, [venta.cliente_id]);

    const [detalles] = await pool.query(`
      SELECT dv.*, p.nombre AS producto_nombre, p.clave_sat_id,
             u.clave_sat AS unidad_clave_sat, u.descripcion AS unidad_descripcion
      FROM Detalle_Ventas dv
      JOIN Productos p ON dv.producto_id = p.id_producto
      JOIN Unidades_Medida u ON p.unidad_medida_id = u.id_unidad
      WHERE dv.venta_id = ?
    `, [id]);

    const [formasPago] = await pool.query(`
      SELECT vfp.*, fp.clave_sat, fp.descripcion
      FROM Venta_Formas_Pago vfp
      JOIN Formas_Pago fp ON vfp.forma_pago_id = fp.id_forma_pago
      WHERE vfp.venta_id = ?
    `, [id]);

    const [certs] = await pool.query('SELECT * FROM Certificados_CSD WHERE estatus = "ACTIVO" LIMIT 1');
    if (certs.length === 0) {
      return res.status(400).json({ error: 'No hay Certificado CSD activo configurado.' });
    }

    const cfdi = generarComprobanteCFDI({
      venta,
      cliente: clientes[0],
      detalles,
      formasPago,
      certificado: certs[0]
    });

    const [insertRes] = await pool.query(
      `INSERT INTO Comprobantes_Fiscales
       (venta_id, certificado_id, uuid_folio_fiscal, cadena_original, sello_emisor, sello_sat,
        no_certificado_sat, fecha_timbrado, rfc_prov_certif, xml_timbrado, estatus_fiscal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TIMBRADO')`,
      [
        id,
        certs[0].id_certificado,
        cfdi.uuid_folio_fiscal,
        cfdi.cadena_original,
        cfdi.sello_emisor,
        cfdi.sello_sat,
        cfdi.no_certificado_sat,
        cfdi.fecha_timbrado,
        cfdi.rfc_prov_certif,
        cfdi.xml_timbrado
      ]
    );

    await registrarBitacora(req.user.id_empleado, `Timbró CFDI ${cfdi.uuid_folio_fiscal} (Venta ${venta.folio})`, 'CFDI');

    res.status(201).json({
      id_fiscal: insertRes.insertId,
      ...cfdi,
      estatus_fiscal: 'TIMBRADO'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/xml', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query(
      `SELECT cf.*, v.folio FROM Comprobantes_Fiscales cf
       JOIN Ventas v ON cf.venta_id = v.id_venta
       WHERE cf.venta_id = ?`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Esta venta aún no ha sido timbrada.' });
    }
    res.setHeader('Content-Type', 'application/xml');
    res.setHeader('Content-Disposition', `attachment; filename="CFDI_${rows[0].folio}_${rows[0].uuid_folio_fiscal}.xml"`);
    res.send(rows[0].xml_timbrado);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
