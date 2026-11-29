// Generación del XML CFDI 4.0 (timbrado SIMULADO: los sellos son hashes, no firmas con CSD real).
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { config, fechaLocalISO } = require('../config');

const RFC_PUBLICO_GENERAL = 'XAXX010101000';

function escapeXml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const m2 = (n) => Number(n).toFixed(2);
const tasa6 = (t) => Number(t).toFixed(6);

function generarComprobanteCFDI({ venta, cliente, detalles, formasPago, certificado }) {
  const { emisor } = config;
  const uuid = uuidv4().toUpperCase();
  const ahora = new Date();
  const fecha = fechaLocalISO(ahora); // hora local de la sucursal (el SAT rechaza fechas "futuras")

  // FormaPago: la de mayor monto cuando hay varias
  const formaPrincipal = [...formasPago].sort((a, b) => Number(b.monto) - Number(a.monto))[0];
  const formaPago = formaPrincipal ? formaPrincipal.clave_sat : '01';
  const metodoPago = venta.metodo_pago_clave || (formaPago === '99' ? 'PPD' : 'PUE');

  // Receptor. Público en general: régimen 616, uso S01 y CP del lugar de expedición (regla CFDI 4.0)
  const publicoGeneral = cliente.rfc === RFC_PUBLICO_GENERAL;
  const receptor = publicoGeneral
    ? { rfc: cliente.rfc, nombre: 'PUBLICO EN GENERAL', cp: emisor.lugarExpedicion, regimen: '616', uso: 'S01' }
    : { rfc: cliente.rfc, nombre: cliente.nombre_razon_social, cp: cliente.codigo_postal, regimen: cliente.regimen_clave_sat, uso: cliente.uso_cfdi };

  // Impuestos: el IVA viene calculado por renglón; se agrupa por tasa a nivel comprobante
  const porTasa = new Map();
  for (const d of detalles) {
    const key = tasa6(d.tasa_iva);
    const acc = porTasa.get(key) || { base: 0, importe: 0 };
    acc.base += Number(d.importe);
    acc.importe += Number(d.iva);
    porTasa.set(key, acc);
  }
  const totalIva = [...porTasa.values()].reduce((s, t) => s + t.importe, 0);

  const cadenaOriginal = [
    '', '4.0', venta.folio, fecha, formaPago, m2(venta.subtotal), 'MXN', m2(venta.total), 'I', '01', metodoPago,
    emisor.lugarExpedicion, certificado.rfc_emisor, emisor.nombre, emisor.regimenFiscal,
    receptor.rfc, receptor.nombre, receptor.cp, receptor.regimen, receptor.uso, uuid, ''
  ].join('|') + '|';

  const selloEmisor = crypto.createHash('sha256').update(`${cadenaOriginal}|EMISOR|${certificado.no_serie}`).digest('base64');
  const selloSat = crypto.createHash('sha256').update(`${cadenaOriginal}|SAT|${uuid}`).digest('base64');
  const noCertificadoSat = '00001000000509846663';
  const rfcProvCertif = 'SAT970701NN3';

  const conceptosXml = detalles
    .map(
      (d) => `    <cfdi:Concepto ClaveProdServ="${escapeXml(d.clave_sat_id)}" Cantidad="${m2(d.cantidad)}" ClaveUnidad="${escapeXml(d.unidad_clave_sat)}" Unidad="${escapeXml(d.unidad_descripcion)}" Descripcion="${escapeXml(d.producto_nombre)}" ValorUnitario="${m2(d.precio_unitario)}" Importe="${m2(d.importe)}" ObjetoImp="02">
      <cfdi:Impuestos>
        <cfdi:Traslados>
          <cfdi:Traslado Base="${m2(d.importe)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa6(d.tasa_iva)}" Importe="${m2(d.iva)}"/>
        </cfdi:Traslados>
      </cfdi:Impuestos>
    </cfdi:Concepto>`
    )
    .join('\n');

  const trasladosXml = [...porTasa.entries()]
    .map(([tasa, t]) => `      <cfdi:Traslado Base="${m2(t.base)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa}" Importe="${m2(t.importe)}"/>`)
    .join('\n');

  const [anio, mes] = fecha.split('-');
  const informacionGlobal = publicoGeneral
    ? `\n  <cfdi:InformacionGlobal Periodicidad="01" Meses="${mes}" Año="${anio}"/>`
    : '';

  const xmlTimbrado = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4"
  xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  Version="4.0"
  Folio="${escapeXml(venta.folio)}"
  Fecha="${fecha}"
  FormaPago="${escapeXml(formaPago)}"
  NoCertificado="${escapeXml(certificado.no_serie)}"
  SubTotal="${m2(venta.subtotal)}"
  Moneda="MXN"
  Total="${m2(venta.total)}"
  TipoDeComprobante="I"
  Exportacion="01"
  MetodoPago="${metodoPago}"
  LugarExpedicion="${escapeXml(emisor.lugarExpedicion)}"
  Sello="${selloEmisor}">${informacionGlobal}
  <cfdi:Emisor Rfc="${escapeXml(certificado.rfc_emisor)}" Nombre="${escapeXml(emisor.nombre)}" RegimenFiscal="${escapeXml(emisor.regimenFiscal)}"/>
  <cfdi:Receptor Rfc="${escapeXml(receptor.rfc)}" Nombre="${escapeXml(receptor.nombre)}" DomicilioFiscalReceptor="${escapeXml(receptor.cp)}" RegimenFiscalReceptor="${escapeXml(receptor.regimen)}" UsoCFDI="${escapeXml(receptor.uso)}"/>
  <cfdi:Conceptos>
${conceptosXml}
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${m2(totalIva)}">
    <cfdi:Traslados>
${trasladosXml}
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="${fecha}" RfcProvCertif="${rfcProvCertif}" SelloCFD="${selloEmisor}" NoCertificadoSAT="${noCertificadoSat}" SelloSAT="${selloSat}"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

  return {
    uuid_folio_fiscal: uuid,
    cadena_original: cadenaOriginal,
    sello_emisor: selloEmisor,
    sello_sat: selloSat,
    no_certificado_sat: noCertificadoSat,
    fecha_timbrado: ahora.toISOString().slice(0, 19).replace('T', ' '), // en BD todo se guarda en UTC
    rfc_prov_certif: rfcProvCertif,
    xml_timbrado: xmlTimbrado
  };
}

module.exports = { generarComprobanteCFDI, RFC_PUBLICO_GENERAL };
