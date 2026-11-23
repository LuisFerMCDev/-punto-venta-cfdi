const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

function escapeXml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generarComprobanteCFDI({ venta, cliente, detalles, formasPago, certificado }) {
  const uuid = uuidv4().toUpperCase();
  const fechaTimbrado = new Date().toISOString().slice(0, 19);
  const formaPagoPrincipal = formasPago.length > 0 ? formasPago[0].clave_sat : '01';
  const metodoPago = venta.metodo_pago_clave || (formaPagoPrincipal === '99' ? 'PPD' : 'PUE');

  const cadenaOriginal = `||4.0|${venta.folio}|${fechaTimbrado}|${formaPagoPrincipal}|${Number(venta.subtotal).toFixed(2)}|MXN|${Number(venta.total).toFixed(2)}|I|${metodoPago}|64000|${certificado.rfc_emisor}|601|${cliente.rfc}|${cliente.regimen_clave_sat}|${uuid}||`;

  const selloEmisor = crypto
    .createHash('sha256')
    .update(cadenaOriginal + '|EMISOR|' + certificado.no_serie)
    .digest('base64');

  const selloSat = crypto
    .createHash('sha256')
    .update(cadenaOriginal + '|SAT|' + uuid)
    .digest('base64');

  const noCertificadoSat = '00001000000509846663';
  const rfcProvCertif = 'SAT970701NN3';

  const conceptosXml = detalles
    .map((d) => {
      const base = Number(d.importe).toFixed(2);
      const ivaConcepto = (Number(d.importe) * 0.16).toFixed(2);
      return `    <cfdi:Concepto ClaveProdServ="${escapeXml(d.clave_sat_id)}" Cantidad="${Number(d.cantidad).toFixed(2)}" ClaveUnidad="${escapeXml(d.unidad_clave_sat)}" Unidad="${escapeXml(d.unidad_descripcion)}" Descripcion="${escapeXml(d.producto_nombre)}" ValorUnitario="${Number(d.precio_unitario).toFixed(2)}" Importe="${base}" ObjetoImp="02">
      <cfdi:Impuestos>
        <cfdi:Traslados>
          <cfdi:Traslado Base="${base}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${ivaConcepto}"/>
        </cfdi:Traslados>
      </cfdi:Impuestos>
    </cfdi:Concepto>`;
    })
    .join('\n');

  const xmlTimbrado = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4"
  xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  Version="4.0"
  Folio="${escapeXml(venta.folio)}"
  Fecha="${fechaTimbrado}"
  FormaPago="${escapeXml(formaPagoPrincipal)}"
  NoCertificado="${escapeXml(certificado.no_serie)}"
  SubTotal="${Number(venta.subtotal).toFixed(2)}"
  Moneda="MXN"
  Total="${Number(venta.total).toFixed(2)}"
  TipoDeComprobante="I"
  Exportacion="01"
  MetodoPago="${metodoPago}"
  LugarExpedicion="64000"
  Sello="${selloEmisor}">
  <cfdi:Emisor Rfc="${escapeXml(certificado.rfc_emisor)}" Nombre="EMPRESA DEMO POS SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${escapeXml(cliente.rfc)}" Nombre="${escapeXml(cliente.nombre_razon_social)}" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="${escapeXml(cliente.regimen_clave_sat)}" UsoCFDI="G03"/>
  <cfdi:Conceptos>
${conceptosXml}
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${Number(venta.iva).toFixed(2)}">
    <cfdi:Traslados>
      <cfdi:Traslado Base="${Number(venta.subtotal).toFixed(2)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${Number(venta.iva).toFixed(2)}"/>
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="${fechaTimbrado}" RfcProvCertif="${rfcProvCertif}" SelloCFD="${selloEmisor}" NoCertificadoSAT="${noCertificadoSat}" SelloSAT="${selloSat}"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

  return {
    uuid_folio_fiscal: uuid,
    cadena_original: cadenaOriginal,
    sello_emisor: selloEmisor,
    sello_sat: selloSat,
    no_certificado_sat: noCertificadoSat,
    fecha_timbrado: fechaTimbrado.replace('T', ' '),
    rfc_prov_certif: rfcProvCertif,
    xml_timbrado: xmlTimbrado
  };
}

module.exports = { generarComprobanteCFDI };
