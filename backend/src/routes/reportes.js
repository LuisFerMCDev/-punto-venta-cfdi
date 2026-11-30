const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { config, fechaLocalISO } = require('../config');
const { asyncHandler, badRequest } = require('../utils/http');

const router = express.Router();
router.use(authenticateToken);

// Las fechas se guardan en UTC; los reportes se agrupan por día LOCAL de la sucursal.
const LOCAL = `CONVERT_TZ(v.fecha_hora, '+00:00', '${config.utcOffset}')`;

function fechaParam(value, campo) {
  if (value === undefined || value === '') return fechaLocalISO().slice(0, 10);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw badRequest(`${campo} debe tener el formato AAAA-MM-DD.`);
  }
  // Fecha real (JavaScript acepta "2026-02-30" pero MySQL no): se reconstruye y se compara
  const [y, m, d] = value.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) {
    throw badRequest(`${campo} (${value}) no es una fecha válida.`);
  }
  return value;
}

// GET /api/reportes/corte?desde=AAAA-MM-DD&hasta=AAAA-MM-DD&empleado_id=
// Cajero: solo ve sus propias ventas. Administrador: todas, o filtra por empleado.
router.get('/corte', asyncHandler(async (req, res) => {
  const desde = fechaParam(req.query.desde, 'La fecha inicial');
  const hasta = fechaParam(req.query.hasta || desde, 'La fecha final');
  if (hasta < desde) throw badRequest('La fecha final no puede ser anterior a la inicial.');
  if ((Date.parse(hasta) - Date.parse(desde)) / 86400000 > 366) throw badRequest('El rango máximo es de un año.');

  let empleadoId = null;
  if (req.user.rol !== 'ADMIN') empleadoId = req.user.id_empleado;
  else if (req.query.empleado_id) {
    empleadoId = Number(req.query.empleado_id);
    if (!Number.isInteger(empleadoId) || empleadoId <= 0) throw badRequest('empleado_id inválido.');
  }

  const where = `DATE(${LOCAL}) BETWEEN ? AND ?${empleadoId ? ' AND v.empleado_id = ?' : ''}`;
  const params = empleadoId ? [desde, hasta, empleadoId] : [desde, hasta];

  const [[totales]] = await pool.query(
    `SELECT
       SUM(v.estatus = 'COMPLETADA') AS ventas,
       COALESCE(SUM(CASE WHEN v.estatus = 'COMPLETADA' THEN v.subtotal END), 0) AS subtotal,
       COALESCE(SUM(CASE WHEN v.estatus = 'COMPLETADA' THEN v.iva END), 0) AS iva,
       COALESCE(SUM(CASE WHEN v.estatus = 'COMPLETADA' THEN v.total END), 0) AS total,
       SUM(v.estatus = 'CANCELADA') AS canceladas,
       COALESCE(SUM(CASE WHEN v.estatus = 'CANCELADA' THEN v.total END), 0) AS total_cancelado
     FROM Ventas v WHERE ${where}`,
    params
  );

  const [porFormaPago] = await pool.query(
    `SELECT fp.clave_sat, fp.descripcion, COUNT(DISTINCT v.id_venta) AS ventas, SUM(vfp.monto) AS total
     FROM Ventas v
     JOIN Venta_Formas_Pago vfp ON vfp.venta_id = v.id_venta
     JOIN Formas_Pago fp ON fp.id_forma_pago = vfp.forma_pago_id
     WHERE ${where} AND v.estatus = 'COMPLETADA'
     GROUP BY fp.id_forma_pago ORDER BY total DESC`,
    params
  );

  const [porEmpleado] = await pool.query(
    `SELECT e.id_empleado, e.nombre, COUNT(*) AS ventas, SUM(v.total) AS total
     FROM Ventas v JOIN Empleados e ON e.id_empleado = v.empleado_id
     WHERE ${where} AND v.estatus = 'COMPLETADA'
     GROUP BY e.id_empleado ORDER BY total DESC`,
    params
  );

  const [topProductos] = await pool.query(
    `SELECT p.id_producto, p.nombre, SUM(dv.cantidad) AS cantidad, SUM(dv.importe) AS importe
     FROM Ventas v
     JOIN Detalle_Ventas dv ON dv.venta_id = v.id_venta
     JOIN Productos p ON p.id_producto = dv.producto_id
     WHERE ${where} AND v.estatus = 'COMPLETADA'
     GROUP BY p.id_producto ORDER BY importe DESC LIMIT 10`,
    params
  );

  const [porDia] = await pool.query(
    `SELECT DATE_FORMAT(DATE(${LOCAL}), '%Y-%m-%d') AS dia, COUNT(*) AS ventas, SUM(v.total) AS total
     FROM Ventas v WHERE ${where} AND v.estatus = 'COMPLETADA'
     GROUP BY dia ORDER BY dia`,
    params
  );

  const [canceladas] = await pool.query(
    `SELECT v.id_venta, v.folio, v.total, v.motivo_cancelacion, v.fecha_cancelacion, ec.nombre AS cancelada_por
     FROM Ventas v LEFT JOIN Empleados ec ON ec.id_empleado = v.cancelada_por
     WHERE ${where} AND v.estatus = 'CANCELADA' ORDER BY v.id_venta DESC`,
    params
  );

  const num = (x) => Number(x) || 0;
  res.json({
    desde,
    hasta,
    empleado_id: empleadoId,
    totales: {
      ventas: num(totales.ventas),
      subtotal: num(totales.subtotal),
      iva: num(totales.iva),
      total: num(totales.total),
      ticket_promedio: num(totales.ventas) ? Math.round((num(totales.total) / num(totales.ventas)) * 100) / 100 : 0,
      canceladas: num(totales.canceladas),
      total_cancelado: num(totales.total_cancelado)
    },
    por_forma_pago: porFormaPago.map((r) => ({ ...r, total: num(r.total) })),
    por_empleado: porEmpleado.map((r) => ({ ...r, total: num(r.total) })),
    top_productos: topProductos.map((r) => ({ ...r, cantidad: num(r.cantidad), importe: num(r.importe) })),
    por_dia: porDia.map((r) => ({ ...r, total: num(r.total) })),
    canceladas
  });
}));

module.exports = router;
