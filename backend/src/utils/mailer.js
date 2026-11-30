// Envío de factura CFDI (PDF + XML) por correo electrónico al cliente.
// Para Público en general (XAXX010101000) nunca se envía correo.
const nodemailer = require('nodemailer');
const { config } = require('../config');
const { RFC_PUBLICO_GENERAL } = require('./cfdiGenerator');
const { construirCorreoFactura } = require('./emailTemplate');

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

async function enviarCfdiPorCorreo({ venta, cliente, comprobante, pdfBuffer, destinatario, detalles = [], formasPago = [] }) {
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
  const archivos = { pdf: `${baseName}.pdf`, xml: `${baseName}.xml` };
  const correo = construirCorreoFactura({ venta, cliente, comprobante, detalles, formasPago, archivos });
  // Remitente con nombre visible: "EMPRESA DEMO POS SA DE CV <facturacion@...>"
  const from = config.smtp.from.includes('<') ? config.smtp.from : { name: config.emisor.nombre, address: config.smtp.from };
  try {
    await transporter.sendMail({
      from,
      to: para,
      subject: correo.asunto,
      text: correo.texto,
      html: correo.html,
      attachments: [
        { filename: archivos.pdf, content: pdfBuffer, contentType: 'application/pdf' },
        { filename: archivos.xml, content: comprobante.xml_timbrado, contentType: 'application/xml' }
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
