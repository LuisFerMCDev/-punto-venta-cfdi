// Plantilla del correo de factura (HTML + texto plano).
// HTML con tablas y estilos en línea: es lo único que Outlook / Office 365 respeta.
const { config } = require('../config');

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (n) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Fecha de emisión en la zona de la sucursal, p. ej. "29 de noviembre de 2026, 11:26 p.m."
function fechaLarga(valor) {
  let d = valor instanceof Date ? valor : new Date(`${String(valor || '').replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) d = new Date();
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: config.timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(d);
}

// Paleta del sistema
const C = {
  tinta: '#1E3A5F',
  folio: '#C21F32',
  texto: '#17202B',
  texto2: '#44505D',
  tenue: '#66727E',
  linea: '#D3DAE1',
  fondo: '#EEF1F4',
  hoja: '#FFFFFF',
  suave: '#F3F5F8'
};
const FUENTE = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "Consolas, 'Courier New', monospace";

function construirCorreoFactura({ venta, cliente, comprobante, detalles = [], formasPago = [], archivos }) {
  const { emisor } = config;
  const fecha = fechaLarga(comprobante.fecha_timbrado);
  const nombre = cliente.nombre_razon_social;
  const forma = [...formasPago].sort((a, b) => Number(b.monto) - Number(a.monto))[0];
  const formaTexto = forma ? `${forma.descripcion} (${forma.clave_sat})` : '';
  const metodoTexto = venta.metodo_pago_clave === 'PPD' ? 'Pago en parcialidades o diferido (PPD)' : 'Pago en una sola exhibición (PUE)';

  const asunto = `Tu factura ${venta.folio} de ${emisor.nombre}`;

  const filaDato = (etiqueta, valor, estilo = '') => `
            <tr>
              <td style="padding:7px 0;font:14px ${FUENTE};color:${C.tenue};width:140px;vertical-align:top;">${etiqueta}</td>
              <td style="padding:7px 0;font:14px ${FUENTE};color:${C.texto};${estilo}">${valor}</td>
            </tr>`;

  const filasConceptos = detalles
    .map(
      (d) => `
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid ${C.linea};font:14px ${FUENTE};color:${C.texto};">
                ${esc(d.producto_nombre)}
                <div style="font:12px ${FUENTE};color:${C.tenue};margin-top:2px;">${Number(d.cantidad)} x ${money(d.precio_unitario)} &nbsp;&middot;&nbsp; Clave SAT ${esc(d.clave_sat_id)}</div>
              </td>
              <td align="right" style="padding:10px 0;border-bottom:1px solid ${C.linea};font:14px ${FUENTE};color:${C.texto};white-space:nowrap;">${money(d.importe)}</td>
            </tr>`
    )
    .join('');

  const filaTotal = (etiqueta, valor, fuerte = false) => `
            <tr>
              <td align="right" style="padding:4px 16px 4px 0;font:${fuerte ? 'bold 16px' : '14px'} ${FUENTE};color:${fuerte ? C.texto : C.texto2};">${etiqueta}</td>
              <td align="right" style="padding:4px 0;font:${fuerte ? 'bold 16px' : '14px'} ${FUENTE};color:${C.texto};white-space:nowrap;width:120px;">${valor}</td>
            </tr>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(asunto)}</title>
</head>
<body style="margin:0;padding:0;background:${C.fondo};">
  <!-- Texto de vista previa en la bandeja de entrada -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Factura ${esc(venta.folio)} por ${money(venta.total)} MXN. Adjuntamos el PDF y el XML.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.fondo};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${C.hoja};border:1px solid ${C.linea};border-radius:10px;overflow:hidden;">

          <!-- Encabezado -->
          <tr>
            <td style="background:${C.tinta};padding:20px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font:bold 19px ${FUENTE};color:#FFFFFF;">${esc(emisor.nombre)}</td>
                  <td align="right" style="font:13px ${FUENTE};color:#C9D6E6;">Factura electrónica CFDI 4.0</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Saludo y total -->
          <tr>
            <td style="padding:28px 28px 8px;">
              <p style="margin:0 0 12px;font:16px ${FUENTE};color:${C.texto};">Hola, <strong>${esc(nombre)}</strong>:</p>
              <p style="margin:0;font:15px/1.55 ${FUENTE};color:${C.texto2};">
                Gracias por tu compra. Te enviamos la factura correspondiente; el PDF y el XML vienen adjuntos a este correo.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.suave};border:1px solid ${C.linea};border-radius:8px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font:13px ${FUENTE};color:${C.tenue};">Total pagado</div>
                    <div style="font:bold 30px ${FUENTE};color:${C.texto};margin-top:2px;white-space:nowrap;">${money(venta.total)} <span style="font:15px ${FUENTE};color:${C.tenue};">MXN</span></div>
                  </td>
                  <td align="right" style="padding:18px 20px;vertical-align:top;">
                    <div style="font:13px ${FUENTE};color:${C.tenue};">Folio</div>
                    <div style="font:bold 17px ${MONO};color:${C.folio};margin-top:4px;white-space:nowrap;">${esc(venta.folio)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Datos de la factura -->
          <tr>
            <td style="padding:20px 28px 4px;">
              <div style="font:bold 15px ${FUENTE};color:${C.texto};padding-bottom:6px;border-bottom:2px solid ${C.tinta};">Datos de la factura</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px;">
                ${filaDato('Fecha de emisión', esc(fecha))}
                ${filaDato('Receptor', `${esc(nombre)}<br><span style="color:${C.tenue};">RFC ${esc(cliente.rfc)}</span>`)}
                ${formaTexto ? filaDato('Forma de pago', esc(formaTexto)) : ''}
                ${filaDato('Método de pago', esc(metodoTexto))}
                ${filaDato('Folio fiscal (UUID)', esc(comprobante.uuid_folio_fiscal), `font:13px ${MONO};word-break:break-all;`)}
              </table>
            </td>
          </tr>

          ${detalles.length ? `
          <!-- Conceptos -->
          <tr>
            <td style="padding:20px 28px 4px;">
              <div style="font:bold 15px ${FUENTE};color:${C.texto};padding-bottom:6px;border-bottom:2px solid ${C.tinta};">Conceptos</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${filasConceptos}
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;">
                ${filaTotal('Subtotal', money(venta.subtotal))}
                ${filaTotal('IVA', money(venta.iva))}
                ${filaTotal('Total', `${money(venta.total)} MXN`, true)}
              </table>
            </td>
          </tr>` : ''}

          <!-- Archivos adjuntos -->
          <tr>
            <td style="padding:22px 28px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px dashed ${C.linea};border-radius:8px;">
                <tr>
                  <td style="padding:14px 18px;font:14px/1.6 ${FUENTE};color:${C.texto2};">
                    <strong style="color:${C.texto};">Archivos adjuntos</strong><br>
                    <span style="font:13px ${MONO};color:${C.texto};">${esc(archivos.pdf)}</span> &nbsp;Representación impresa (PDF)<br>
                    <span style="font:13px ${MONO};color:${C.texto};">${esc(archivos.xml)}</span> &nbsp;Comprobante fiscal (XML)
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Pie -->
          <tr>
            <td style="background:${C.suave};border-top:1px solid ${C.linea};padding:18px 28px;font:12px/1.6 ${FUENTE};color:${C.tenue};">
              <strong style="color:${C.texto2};">${esc(emisor.nombre)}</strong> &nbsp;&middot;&nbsp; Lugar de expedición CP ${esc(emisor.lugarExpedicion)}<br>
              Este correo se generó automáticamente al emitir tu factura; por favor no respondas a este mensaje.<br>
              Comprobante con timbrado simulado para fines de demostración.
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const texto = [
    `Hola, ${nombre}:`,
    '',
    'Gracias por tu compra. Te enviamos la factura correspondiente; el PDF y el XML vienen adjuntos a este correo.',
    '',
    `Folio: ${venta.folio}`,
    `Fecha de emisión: ${fecha}`,
    `Total pagado: ${money(venta.total)} MXN`,
    formaTexto ? `Forma de pago: ${formaTexto}` : null,
    `Método de pago: ${metodoTexto}`,
    `Folio fiscal (UUID): ${comprobante.uuid_folio_fiscal}`,
    '',
    detalles.length ? 'Conceptos:' : null,
    ...detalles.map((d) => `  - ${d.producto_nombre}: ${Number(d.cantidad)} x ${money(d.precio_unitario)} = ${money(d.importe)}`),
    detalles.length ? '' : null,
    `Adjuntos: ${archivos.pdf} y ${archivos.xml}`,
    '',
    emisor.nombre,
    'Este correo se generó automáticamente; por favor no respondas a este mensaje.'
  ]
    .filter((l) => l !== null)
    .join('\n');

  return { asunto, html, texto };
}

module.exports = { construirCorreoFactura };
