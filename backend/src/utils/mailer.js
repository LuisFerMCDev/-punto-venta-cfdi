// Envío de factura CFDI (PDF + XML) por correo electrónico al cliente.
// Para Público en general (XAXX010101000) nunca se envía correo.
const nodemailer = require('nodemailer');
const { config } = require('../config');
const { RFC_PUBLICO_GENERAL } = require('./cfdiGenerator');

let transporterCache = null;

function getTransporter() {
  if (!config.smtp.host) return null;
  if (!transporterCache) {
    transporterCache = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      // Sin estos límites nodemailer puede esperar ~2 minutos si el servidor no responde
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 15000,
      ...(config.smtp.user
        ? { auth: { user: config.smtp.user, pass: config.smtp.pass } }
        : {})
    });
  }
  return transporterCache;
}

async function enviarCfdiPorCorreo({ venta, cliente, comprobante, pdfBuffer, destinatario }) {
  // Destino: el correo indicado al reenviar o, por defecto, el registrado del cliente
  const para = destinatario || cliente.email;
  if (cliente.rfc === RFC_PUBLICO_GENERAL) {
    return {
      estatus_envio: 'NO_APLICA',
      correo_enviado_a: null,
      fecha_envio: null,
      error_envio: null
    };
  }

  if (!para) {
    return {
      estatus_envio: 'SIN_CORREO',
      correo_enviado_a: null,
      fecha_envio: null,
      error_envio: 'El cliente no tiene correo electrónico registrado.'
    };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return {
      estatus_envio: 'ERROR',
      correo_enviado_a: para,
      fecha_envio: null,
      error_envio: 'Servidor de correo (SMTP_HOST) no configurado.'
    };
  }

  const baseName = `CFDI_${venta.folio}_${comprobante.uuid_folio_fiscal}`;
  try {
    await transporter.sendMail({
      from: config.smtp.from,
      to: para,
      subject: `Factura CFDI ${venta.folio} - ${config.emisor.nombre}`,
      text: [
        `Estimado(a) ${cliente.nombre_razon_social}:`,
        '',
        `Adjuntamos su comprobante fiscal digital (PDF y XML) correspondiente a la venta ${venta.folio}.`,
        `UUID: ${comprobante.uuid_folio_fiscal}`,
        `Total: $${Number(venta.total).toFixed(2)} MXN`,
        '',
        `Atentamente,`,
        config.emisor.nombre
      ].join('\n'),
      attachments: [
        { filename: `${baseName}.pdf`, content: pdfBuffer, contentType: 'application/pdf' },
        { filename: `${baseName}.xml`, content: comprobante.xml_timbrado, contentType: 'application/xml' }
      ]
    });

    return {
      estatus_envio: 'ENVIADO',
      correo_enviado_a: para,
      fecha_envio: new Date().toISOString().slice(0, 19).replace('T', ' '),
      error_envio: null
    };
  } catch (err) {
    return {
      estatus_envio: 'ERROR',
      correo_enviado_a: para,
      fecha_envio: null,
      error_envio: String(err.message || err).slice(0, 255)
    };
  }
}

module.exports = { enviarCfdiPorCorreo };
