// Generación de la representación impresa en PDF de un CFDI 4.0 (timbrado simulado).
const PDFDocument = require('pdfkit');
const { config, fechaLocalISO } = require('../config');

const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function generarPdfCFDI({ venta, cliente, detalles, formasPago, certificado, comprobante }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { emisor } = config;
    const publicoGeneral = cliente.rfc === 'XAXX010101000';
    const receptorNombre = publicoGeneral ? 'PUBLICO EN GENERAL' : cliente.nombre_razon_social;
    const receptorCp = publicoGeneral ? emisor.lugarExpedicion : cliente.codigo_postal;
    const receptorRegimen = publicoGeneral ? '616' : cliente.regimen_clave_sat;
    const receptorUso = publicoGeneral ? 'S01' : cliente.uso_cfdi;

    const formaPrincipal = [...formasPago].sort((a, b) => Number(b.monto) - Number(a.monto))[0];
    const formaTexto = formaPrincipal ? `${formaPrincipal.clave_sat} - ${formaPrincipal.descripcion}` : '01 - Efectivo';
    const metodoTexto = venta.metodo_pago_clave || 'PUE';
    // Misma fecha que el XML: la del timbrado (en BD está en UTC)
    const ft = comprobante.fecha_timbrado;
    const fechaTimbrado = ft instanceof Date ? ft : new Date(`${String(ft).replace(' ', 'T')}Z`);
    const fechaEmision = fechaLocalISO(Number.isNaN(fechaTimbrado.getTime()) ? new Date(venta.fecha_hora) : fechaTimbrado);

    // Encabezado
    doc.rect(40, 40, 532, 54).fill('#1E3A5F');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text('REPRESENTACIÓN IMPRESA DE CFDI 4.0', 54, 52);
    doc.font('Helvetica').fontSize(9.5).text(`Folio: ${venta.folio}   ·   Tipo: I - Ingreso   ·   Estatus: ${comprobante.estatus_fiscal}`, 54, 72);

    doc.fillColor('#17202B');
    let y = 110;

    // Datos Emisor y Timbre
    doc.font('Helvetica-Bold').fontSize(10).text('EMISOR', 40, y);
    doc.text('TIMBRE FISCAL DIGITAL', 310, y);
    y += 14;

    doc.font('Helvetica').fontSize(9);
    doc.text(`Nombre: ${emisor.nombre}`, 40, y, { width: 255 });
    doc.text(`RFC: ${certificado.rfc_emisor}`, 40, y + 14);
    doc.text(`Régimen fiscal: ${emisor.regimenFiscal}`, 40, y + 28);
    doc.text(`Lugar de expedición: CP ${emisor.lugarExpedicion}`, 40, y + 42);
    doc.text(`Fecha de emisión: ${fechaEmision}`, 40, y + 56);

    doc.text(`UUID: ${comprobante.uuid_folio_fiscal}`, 310, y, { width: 262 });
    doc.text(`No. Certificado Emisor: ${certificado.no_serie}`, 310, y + 24);
    doc.text(`No. Certificado SAT: ${comprobante.no_certificado_sat}`, 310, y + 38);
    doc.text(`RFC Proveedor Certif.: ${comprobante.rfc_prov_certif}`, 310, y + 52);

    y += 80;
    doc.moveTo(40, y).lineTo(572, y).strokeColor('#D3DAE1').stroke();
    y += 12;

    // Datos Receptor y Pago
    doc.font('Helvetica-Bold').fontSize(10).text('RECEPTOR', 40, y);
    doc.text('PAGO', 360, y);
    y += 14;

    doc.font('Helvetica').fontSize(9);
    doc.text(`Nombre / Razón social: ${receptorNombre}`, 40, y, { width: 305 });
    doc.text(`RFC: ${cliente.rfc}`, 40, y + 22);
    doc.text(`Domicilio fiscal (CP): ${receptorCp}   ·   Régimen: ${receptorRegimen}   ·   Uso CFDI: ${receptorUso}`, 40, y + 36, { width: 305 });

    doc.text(`Método de pago: ${metodoTexto}`, 360, y);
    doc.text(`Forma de pago: ${formaTexto}`, 360, y + 14, { width: 212 });
    doc.text('Moneda: MXN', 360, y + 38);

    y += 64;

    // Tabla de conceptos
    doc.rect(40, y, 532, 20).fill('#F3F5F8');
    doc.fillColor('#17202B').font('Helvetica-Bold').fontSize(8.5);
    doc.text('Clave SAT', 46, y + 6, { width: 56 });
    doc.text('Cant.', 104, y + 6, { width: 38, align: 'right' });
    doc.text('Unidad', 148, y + 6, { width: 42 });
    doc.text('Descripción', 194, y + 6, { width: 176 });
    doc.text('P. Unit.', 374, y + 6, { width: 62, align: 'right' });
    doc.text('IVA', 440, y + 6, { width: 58, align: 'right' });
    doc.text('Importe', 502, y + 6, { width: 64, align: 'right' });
    y += 24;

    doc.font('Helvetica').fontSize(8.5);
    for (const d of detalles) {
      if (y > 670) {
        doc.addPage();
        y = 40;
      }
      const descHeight = doc.heightOfString(d.producto_nombre, { width: 176 });
      const rowHeight = Math.max(16, descHeight + 4);
      doc.text(d.clave_sat_id, 46, y, { width: 56 });
      doc.text(String(Number(d.cantidad)), 104, y, { width: 38, align: 'right' });
      doc.text(d.unidad_clave_sat, 148, y, { width: 42 });
      doc.text(d.producto_nombre, 194, y, { width: 176 });
      doc.text(money(d.precio_unitario), 374, y, { width: 62, align: 'right' });
      doc.text(money(d.iva), 440, y, { width: 58, align: 'right' });
      doc.text(money(d.importe), 502, y, { width: 64, align: 'right' });
      y += rowHeight;
      doc.moveTo(40, y - 2).lineTo(572, y - 2).strokeColor('#EEF2F5').stroke();
    }

    y += 10;
    doc.font('Helvetica').fontSize(9.5);
    doc.text('Subtotal:', 400, y, { width: 96, align: 'right' });
    doc.text(money(venta.subtotal), 500, y, { width: 66, align: 'right' });
    y += 15;
    doc.text('IVA trasladado:', 400, y, { width: 96, align: 'right' });
    doc.text(money(venta.iva), 500, y, { width: 66, align: 'right' });
    y += 16;
    doc.font('Helvetica-Bold').fontSize(11);
    doc.text('Total:', 340, y, { width: 120, align: 'right' });
    doc.text(`${money(venta.total)} MXN`, 462, y, { width: 104, align: 'right' });

    y += 28;
    if (y > 640) {
      doc.addPage();
      y = 40;
    }
    doc.moveTo(40, y).lineTo(572, y).strokeColor('#D3DAE1').stroke();
    y += 10;

    // Sellos y cadena original
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#44505D').text('Sello digital del CFDI:', 40, y);
    y += 10;
    doc.font('Courier').fontSize(7).text(comprobante.sello_emisor, 40, y, { width: 532 });
    y = doc.y + 6;

    doc.font('Helvetica-Bold').fontSize(7.5).text('Sello del SAT:', 40, y);
    y += 10;
    doc.font('Courier').fontSize(7).text(comprobante.sello_sat, 40, y, { width: 532 });
    y = doc.y + 6;

    doc.font('Helvetica-Bold').fontSize(7.5).text('Cadena original del complemento de certificación digital:', 40, y);
    y += 10;
    doc.font('Courier').fontSize(7).text(comprobante.cadena_original, 40, y, { width: 532 });

    doc.font('Helvetica').fontSize(7.5).fillColor('#66727E')
      .text('Este documento es una representación impresa de un CFDI (timbrado simulado para fines de demostración).', 40, 742, {
        width: 532,
        align: 'center'
      });

    doc.end();
  });
}

module.exports = { generarPdfCFDI };
