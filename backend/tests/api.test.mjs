// Pruebas de integración de la API. Se ejecutan con scripts/test.sh contra una base temporal
// creada desde database/init.sql (nunca contra la base de desarrollo).
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API || 'http://localhost:4100/api';

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function login(usuario, password) {
  const r = await call('POST', '/auth/login', { body: { usuario, password } });
  assert.equal(r.status, 200, `login ${usuario}: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

// Ningún error debe exponer detalles internos de MySQL
function assertSinFugaSQL(r) {
  const msg = JSON.stringify(r.data);
  assert.doesNotMatch(msg, /Duplicate entry|foreign key|constraint fails|Unknown column|SQL|ER_|Cannot read/i, msg);
}

let admin;
let cajero;
const venta = (items, pagos, extra = {}) => ({ cliente_id: 1, items, formas_pago: pagos, ...extra });

before(async () => {
  admin = await login('admin', 'admin123');
  cajero = await login('cajero1', 'cajero123');
});

describe('Errores y formato de respuesta', () => {
  test('JSON malformado responde 400 en JSON', async () => {
    const r = await call('POST', '/clientes', { token: admin, raw: '{malo' });
    assert.equal(r.status, 400);
    assert.equal(typeof r.data, 'object');
  });

  test('ruta inexistente responde 404 en JSON', async () => {
    const r = await call('GET', '/no-existe', { token: admin });
    assert.equal(r.status, 404);
    assert.ok(r.data.error);
  });

  test('sin token responde 401', async () => {
    assert.equal((await call('GET', '/productos')).status, 401);
  });
});

describe('Autenticación', () => {
  test('usuario no-texto responde 400 (antes tronaba con 500)', async () => {
    const r = await call('POST', '/auth/login', { body: { usuario: 123, password: 'x' } });
    assert.equal(r.status, 400);
  });

  test('bloquea tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/auth/login', { body: { usuario: 'intruso', password: 'x' } });
      assert.equal(r.status, 401);
    }
    const r = await call('POST', '/auth/login', { body: { usuario: 'intruso', password: 'x' } });
    assert.equal(r.status, 429);
  });

  test('un empleado desactivado pierde el acceso de inmediato', async () => {
    const alta = await call('POST', '/empleados', {
      token: admin,
      body: { nombre: 'Temporal', usuario: 'temporal', password: 'secreta1', rol: 'CAJERO' }
    });
    assert.equal(alta.status, 201);
    const tok = await login('temporal', 'secreta1');
    assert.equal((await call('GET', '/productos', { token: tok })).status, 200);

    await call('PUT', `/empleados/${alta.data.id_empleado}`, {
      token: admin,
      body: { nombre: 'Temporal', usuario: 'temporal', rol: 'CAJERO', estatus: 'INACTIVO' }
    });
    assert.equal((await call('GET', '/productos', { token: tok })).status, 401);
  });
});

describe('Permisos del cajero', () => {
  for (const [metodo, ruta, body] of [
    ['PUT', '/productos/1', { precio_venta: 1 }],
    ['POST', '/productos', {}],
    ['POST', '/productos/1/entradas', { cantidad: 1 }],
    ['GET', '/proveedores'],
    ['GET', '/bitacora'],
    ['GET', '/empleados'],
    ['PUT', '/clientes/2', { email: 'x@y.com' }],
    ['POST', '/catalogos/categorias', { nombre_categoria: 'X' }],
    ['POST', '/ventas/1/cancelar', { motivo: 'prueba de permiso' }]
  ]) {
    test(`cajero no puede ${metodo} ${ruta}`, async () => {
      assert.equal((await call(metodo, ruta, { token: cajero, body })).status, 403);
    });
  }

  test('cajero sí puede consultar productos y registrar clientes', async () => {
    assert.equal((await call('GET', '/productos', { token: cajero })).status, 200);
    const r = await call('POST', '/clientes', {
      token: cajero,
      body: {
        nombre_razon_social: 'COMERCIALIZADORA DEL VALLE SA DE CV',
        rfc: 'CVA010101AB1',
        regimen_fiscal_id: 1,
        codigo_postal: '06600',
        uso_cfdi: 'G03',
        email: 'caja@ejemplo.com'
      }
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
  });
});

describe('Productos', () => {
  test('editar un producto inexistente responde 404', async () => {
    assert.equal((await call('PUT', '/productos/9999', { token: admin, body: { precio_venta: 5 } })).status, 404);
  });

  test('edición parcial conserva los demás campos', async () => {
    const r = await call('PUT', '/productos/2', { token: admin, body: { precio_venta: 820 } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.precio_venta, 820);
    assert.equal(r.data.nombre, 'Teclado Mecánico USB RGB');
  });

  for (const [caso, body] of [
    ['categoría inexistente', { categoria_id: 999 }],
    ['stock negativo', { stock: -5 }],
    ['stock fraccionario en piezas', { stock: 1.5 }],
    ['precio cero', { precio_venta: 0 }],
    ['tasa de IVA inválida', { tasa_iva: 0.08 }],
    ['clave SAT fuera del catálogo', { clave_sat_id: '12345678' }],
    ['clave SAT de 9 dígitos', { clave_sat_id: '123456789' }],
    ['nombre con caracteres especiales', { nombre: '@@@@' }],
    ['estatus inválido', { estatus: 'LOQUESEA' }]
  ]) {
    test(`rechaza ${caso}`, async () => {
      const r = await call('PUT', '/productos/1', { token: admin, body });
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assertSinFugaSQL(r);
    });
  }
});

describe('Clientes', () => {
  const base = {
    nombre_razon_social: 'SERVICIOS ADMINISTRATIVOS TRIBUTARIOS SA DE CV',
    rfc: 'SAT970701NN3',
    regimen_fiscal_id: 1,
    codigo_postal: '64000',
    uso_cfdi: 'G03',
    email: 'cliente@ejemplo.com'
  };

  for (const [caso, cambio] of [
    ['correo inválido', { email: 'no-es-correo' }],
    ['sin correo', { email: '' }],
    ['CP de 3 dígitos', { codigo_postal: '123' }],
    ['persona moral con régimen de física (612)', { regimen_fiscal_id: 3 }],
    ['uso de CFDI inexistente', { uso_cfdi: 'ZZZ' }],
    ['uso D01 en persona moral', { uso_cfdi: 'D01' }],
    ['RFC con fecha imposible', { rfc: 'SAT971301NN3' }],
    ['sin nombre', { nombre_razon_social: '   ' }],
    ['nombre con números', { nombre_razon_social: 'EMPRESA 123 SA DE CV' }],
    ['nombre con caracteres especiales', { nombre_razon_social: 'EMPRESA @ SA DE CV' }],
    ['nombre con doble espacio', { nombre_razon_social: 'EMPRESA  SA DE CV' }],
    ['iniciales que no corresponden', { nombre_razon_social: 'OTRA EMPRESA SA DE CV' }]
  ]) {
    test(`rechaza ${caso}`, async () => {
      const r = await call('POST', '/clientes', { token: admin, body: { ...base, ...cambio } });
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assertSinFugaSQL(r);
    });
  }

  test('registra persona física con nombre separado, correo e iniciales correctas', async () => {
    const r = await call('POST', '/clientes', {
      token: admin,
      body: {
        nombre: 'MARÍA FERNANDA',
        apellido_paterno: 'LÓPEZ',
        apellido_materno: 'PÉREZ',
        rfc: 'LOPF920415HD1',
        regimen_fiscal_id: 3,
        codigo_postal: '06600',
        uso_cfdi: 'G03',
        email: 'mflopez2@correo.com'
      }
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.nombre_razon_social, 'MARÍA FERNANDA LÓPEZ PÉREZ');
    assert.equal(r.data.nombre, 'MARÍA FERNANDA');
  });

  test('rechaza persona física con iniciales que no corresponden', async () => {
    const r = await call('POST', '/clientes', {
      token: admin,
      body: {
        nombre: 'MARÍA FERNANDA',
        apellido_paterno: 'LÓPEZ',
        apellido_materno: 'PÉREZ',
        rfc: 'PERE920415HD1',
        regimen_fiscal_id: 3,
        codigo_postal: '06600',
        uso_cfdi: 'G03',
        email: 'mflopez3@correo.com'
      }
    });
    assert.equal(r.status, 400, JSON.stringify(r.data));
  });

  test('RFC genérico exige régimen 616', async () => {
    const r = await call('POST', '/clientes', { token: admin, body: { ...base, rfc: 'XEXX010101000', regimen_fiscal_id: 1 } });
    assert.equal(r.status, 400);
  });

  test('RFC duplicado al editar responde 409 sin fuga de SQL', async () => {
    const r = await call('PUT', '/clientes/3', {
      token: admin,
      body: {
        nombre_razon_social: 'TECNOLOGÍA AVANZADA DEL NORTE SA DE CV',
        rfc: 'TAN200512AB4',
        regimen_fiscal_id: 1,
        uso_cfdi: 'G03',
        email: 'duplicado@ejemplo.com'
      }
    });
    assert.equal(r.status, 409, JSON.stringify(r.data));
    assertSinFugaSQL(r);
  });

  test('editar cliente inexistente responde 404', async () => {
    assert.equal((await call('PUT', '/clientes/9999', { token: admin, body: {} })).status, 404);
  });
});

describe('Proveedores', () => {
  test('rechaza proveedor sin razón social y teléfono inválido', async () => {
    assert.equal((await call('POST', '/proveedores', { token: admin, body: { rfc: 'SAT970701NN3' } })).status, 400);
    const r = await call('POST', '/proveedores', { token: admin, body: { razon_social: 'X', rfc: 'SAT970701NN3', telefono: '123' } });
    assert.equal(r.status, 400);
  });

  test('asignar el mismo producto dos veces actualiza el precio (no duplica)', async () => {
    const a = await call('POST', '/proveedores/1/productos', {
      token: admin,
      body: { producto_id: 1, precio_compra: 200, codigo_proveedor: 'LOG-M185' }
    });
    assert.equal(a.status, 200, JSON.stringify(a.data));
    const lista = await call('GET', '/proveedores', { token: admin });
    const prov = lista.data.find((p) => p.id_proveedor === 1);
    const vinculos = prov.productos.filter((p) => p.producto_id === 1);
    assert.equal(vinculos.length, 1);
    assert.equal(Number(vinculos[0].precio_compra), 200);
  });

  test('rechaza código de proveedor vacío al asignar producto', async () => {
    const r = await call('POST', '/proveedores/1/productos', { token: admin, body: { producto_id: 1, precio_compra: 10 } });
    assert.equal(r.status, 400, JSON.stringify(r.data));
  });

  test('proveedor inexistente responde 404', async () => {
    assert.equal((await call('POST', '/proveedores/999/productos', {
      token: admin,
      body: { producto_id: 1, precio_compra: 10, codigo_proveedor: 'TEST-999' }
    })).status, 404);
  });
});

describe('Ventas', () => {
  for (const [caso, body] of [
    ['cliente inexistente', venta([{ producto_id: 1, cantidad: 1 }], [{ forma_pago_id: 1, monto: 1 }], { cliente_id: 999 })],
    ['cantidad no numérica', venta([{ producto_id: 1, cantidad: 'abc' }], [{ forma_pago_id: 1, monto: 1 }])],
    ['cantidad cero', venta([{ producto_id: 1, cantidad: 0 }], [{ forma_pago_id: 1, monto: 1 }])],
    ['fracción de pieza', venta([{ producto_id: 1, cantidad: 1.5 }], [{ forma_pago_id: 1, monto: 1 }])],
    ['forma de pago no numérica', venta([{ producto_id: 1, cantidad: 1 }], [{ forma_pago_id: 'abc', monto: 1 }])],
    ['forma de pago nula', venta([{ producto_id: 1, cantidad: 1 }], [null])],
    ['PUE con forma 99', venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 5, monto: 18 }], { metodo_pago_id: 1 })],
    ['PPD con efectivo', venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 1, monto: 18 }], { metodo_pago_id: 2 })],
    ['monto que no cuadra', venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 1, monto: 10 }])]
  ]) {
    test(`rechaza ${caso}`, async () => {
      const r = await call('POST', '/ventas', { token: cajero, body });
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assertSinFugaSQL(r);
    });
  }

  test('stock insuficiente responde 409', async () => {
    const r = await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 2, cantidad: 9999 }], [{ forma_pago_id: 1, monto: 1 }]) });
    assert.equal(r.status, 409);
  });

  test('no vende productos inactivos', async () => {
    await call('PUT', '/productos/4', { token: admin, body: { estatus: 'INACTIVO' } });
    const r = await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 4, cantidad: 1 }], [{ forma_pago_id: 1, monto: 98.6 }]) });
    assert.equal(r.status, 400);
    await call('PUT', '/productos/4', { token: admin, body: { estatus: 'ACTIVO' } });
  });

  test('IVA por renglón con tasa 0% y 16%, folio consecutivo y descuento de stock', async () => {
    const antes = (await call('GET', '/productos', { token: admin })).data;
    const stockAgua = Number(antes.find((p) => p.id_producto === 5).stock);
    // Agua (tasa 0) $18 x2 + mouse (16%) $289 x1, el agua repetida en dos renglones se agrupa
    const r = await call('POST', '/ventas', {
      token: cajero,
      body: venta(
        [{ producto_id: 5, cantidad: 1 }, { producto_id: 1, cantidad: 1 }, { producto_id: 5, cantidad: 1 }],
        [{ forma_pago_id: 1, monto: 371.24 }]
      )
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.subtotal, 325);
    assert.equal(r.data.iva, 46.24);
    assert.equal(r.data.total, 371.24);
    assert.match(r.data.folio, /^V-\d{6}$/);

    const despues = (await call('GET', '/productos', { token: admin })).data;
    assert.equal(Number(despues.find((p) => p.id_producto === 5).stock), stockAgua - 2);

    const det = await call('GET', `/ventas/${r.data.id_venta}`, { token: admin });
    assert.equal(det.data.detalles.length, 2);
  });
});

describe('CFDI', () => {
  let ventaPublico;
  let ventaCliente;

  before(async () => {
    ventaPublico = (await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 1, cantidad: 1 }], [{ forma_pago_id: 1, monto: 335.24 }]) })).data;
    ventaCliente = (await call('POST', '/ventas', {
      token: cajero,
      body: venta([{ producto_id: 5, cantidad: 3 }, { producto_id: 1, cantidad: 1 }], [{ forma_pago_id: 3, monto: 389.24 }], { cliente_id: 3 })
    })).data;
  });

  test('público en general: S01, régimen 616, CP de expedición e InformacionGlobal', async () => {
    const timbre = await call('POST', `/ventas/${ventaPublico.id_venta}/timbrar`, { token: cajero });
    assert.equal(timbre.status, 201, JSON.stringify(timbre.data));
    assert.equal(timbre.data.estatus_envio, 'NO_APLICA');
    assert.equal(timbre.data.correo_enviado_a, null);
    const xml = (await call('GET', `/ventas/${ventaPublico.id_venta}/xml`, { token: cajero })).data;
    assert.match(xml, /<cfdi:Receptor Rfc="XAXX010101000" Nombre="PUBLICO EN GENERAL" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="616" UsoCFDI="S01"\/>/);
    assert.match(xml, /<cfdi:InformacionGlobal Periodicidad="01" Meses="\d{2}" Año="\d{4}"\/>/);
  });

  test('a público en general no se le puede reenviar correo', async () => {
    const r = await call('POST', `/ventas/${ventaPublico.id_venta}/enviar-correo`, { token: cajero });
    assert.equal(r.status, 400, JSON.stringify(r.data));
  });

  test('la fecha del CFDI está en hora local (no UTC)', async () => {
    const xml = (await call('GET', `/ventas/${ventaPublico.id_venta}/xml`, { token: cajero })).data;
    const fecha = xml.match(/ Fecha="([^"]+)"/)[1];
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', hour: '2-digit', hour12: false }).format(new Date());
    assert.equal(fecha.slice(11, 13), local.padStart(2, '0').replace('24', '00'));
  });

  test('cliente con CP y uso propios; la suma del IVA por concepto cuadra con el total', async () => {
    const timbre = await call('POST', `/ventas/${ventaCliente.id_venta}/timbrar`, { token: cajero });
    assert.equal(timbre.status, 201, JSON.stringify(timbre.data));
    assert.equal(timbre.data.correo_enviado_a, 'mflopez@correo.com');
    if (process.env.MAILPIT_API) {
      // Con el buzón de prueba conectado, el envío debe completarse con PDF y XML adjuntos
      assert.equal(timbre.data.estatus_envio, 'ENVIADO', JSON.stringify(timbre.data));
      assert.equal(timbre.data.buzon_prueba, true, 'el recibo debe poder enlazar al buzón de prueba');
      const buzon = await (await fetch(`${process.env.MAILPIT_API}/search?query=${encodeURIComponent(ventaCliente.folio)}`)).json();
      const correo = buzon.messages.find((m) => m.To.some((t) => t.Address === 'mflopez@correo.com'));
      assert.ok(correo, 'no llegó el correo al buzón de prueba');
      assert.equal(correo.Attachments, 2, 'el correo debe traer PDF y XML');
    } else {
      assert.notEqual(timbre.data.estatus_envio, 'NO_APLICA');
    }
    const xml = (await call('GET', `/ventas/${ventaCliente.id_venta}/xml`, { token: cajero })).data;
    assert.match(xml, /DomicilioFiscalReceptor="06600" RegimenFiscalReceptor="612" UsoCFDI="G03"/);
    assert.match(xml, /TasaOCuota="0.000000"/);
    const conceptos = [...xml.matchAll(/<cfdi:Concepto[\s\S]*?Importe="([\d.]+)"\/>/g)].map((m) => Number(m[1]));
    const total = Number(xml.match(/TotalImpuestosTrasladados="([\d.]+)"/)[1]);
    assert.equal(Math.round(conceptos.reduce((a, b) => a + b, 0) * 100) / 100, total);
    assert.equal(total, ventaCliente.iva);
  });

  test('descarga el PDF del CFDI timbrado', async () => {
    const res = await fetch(`${API}/ventas/${ventaCliente.id_venta}/pdf`, {
      headers: { Authorization: `Bearer ${cajero}` }
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/pdf/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), '%PDF');
  });

  test('reenviar la factura a otro correo (p. ej. el del profesor)', async () => {
    const r = await call('POST', `/ventas/${ventaCliente.id_venta}/enviar-correo`, { token: cajero, body: { correo: 'profe@escuela.edu.mx' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.correo_enviado_a, 'profe@escuela.edu.mx');
    if (process.env.MAILPIT_API) {
      const buzon = await (await fetch(`${process.env.MAILPIT_API}/search?query=${encodeURIComponent('to:profe@escuela.edu.mx')}`)).json();
      assert.ok(buzon.messages.some((m) => m.Attachments === 2), 'no llegó al correo indicado con PDF y XML');
    }
    const malo = await call('POST', `/ventas/${ventaCliente.id_venta}/enviar-correo`, { token: cajero, body: { correo: 'no-es-correo' } });
    assert.equal(malo.status, 400);
  });

  test('timbrar dos veces devuelve el mismo UUID', async () => {
    const a = await call('POST', `/ventas/${ventaCliente.id_venta}/timbrar`, { token: cajero });
    const b = await call('POST', `/ventas/${ventaCliente.id_venta}/timbrar`, { token: cajero });
    assert.equal(a.data.uuid_folio_fiscal, b.data.uuid_folio_fiscal);
  });
});

describe('Fechas y zona horaria (el servidor puede correr en cualquier zona)', () => {
  test('la venta se registra con la hora actual, no 6 horas adelante', async () => {
    const v = (await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 1, monto: 18 }]) })).data;
    const lista = (await call('GET', '/ventas', { token: admin })).data;
    const fila = lista.find((x) => x.id_venta === v.id_venta);
    const diffMin = Math.abs(new Date(fila.fecha_hora).getTime() - Date.now()) / 60000;
    assert.ok(diffMin < 5, `la fecha de la venta difiere ${diffMin.toFixed(0)} minutos de la hora actual (${fila.fecha_hora})`);
  });

  test('el PDF y el XML tienen la misma fecha de emisión', async () => {
    const v = (await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 1, monto: 18 }], { cliente_id: 3 }) })).data;
    await call('POST', `/ventas/${v.id_venta}/timbrar`, { token: cajero });
    const xml = (await call('GET', `/ventas/${v.id_venta}/xml`, { token: cajero })).data;
    const fechaXml = xml.match(/ Fecha="([^"]+)"/)[1];
    const res = await fetch(`${API}/ventas/${v.id_venta}/pdf`, { headers: { Authorization: `Bearer ${cajero}` } });
    // El contenido del PDF va comprimido (FlateDecode): se descomprime cada stream y se busca la fecha
    const { inflateSync } = await import('node:zlib');
    const bin = Buffer.from(await res.arrayBuffer());
    const raw = bin.toString('latin1');
    let texto = '';
    for (const m of raw.matchAll(/stream\r?\n/g)) {
      const ini = m.index + m[0].length;
      const fin = raw.indexOf('endstream', ini);
      try {
        texto += inflateSync(bin.subarray(ini, fin)).toString('latin1');
      } catch {
        /* stream no comprimido */
      }
    }
    // pdfkit escribe el texto en hexadecimal dentro de <...> o como (texto)
    const hex = Buffer.from(`Fecha de emisión: ${fechaXml}`, 'latin1').toString('hex');
    const enHex = texto.replace(/[<>\s]/g, '').toLowerCase().includes(hex.slice(-38));
    assert.ok(texto.includes(fechaXml) || enHex, `el PDF no contiene la fecha del XML ${fechaXml}`);
  });

  test('el corte de hoy incluye la venta recién hecha', async () => {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    const corte = (await call('GET', `/reportes/corte?desde=${hoy}&hasta=${hoy}`, { token: admin })).data;
    assert.ok(corte.totales.ventas > 0, `el corte de hoy (${hoy}) no tiene ventas`);
  });
});

describe('Cancelación de ventas', () => {
  test('regresa el stock, cancela el CFDI y no permite cancelar dos veces', async () => {
    const stock = async () => Number((await call('GET', '/productos', { token: admin })).data.find((p) => p.id_producto === 2).stock);
    const inicial = await stock();
    const v = (await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 2, cantidad: 2 }], [{ forma_pago_id: 1, monto: 1902.4 }]) })).data;
    assert.equal(await stock(), inicial - 2);
    await call('POST', `/ventas/${v.id_venta}/timbrar`, { token: cajero });

    assert.equal((await call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'no' } })).status, 400);
    const c = await call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'Error en el cobro' } });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(c.data.cfdi_cancelado, true);
    assert.equal(await stock(), inicial);

    assert.equal((await call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'Otra vez' } })).status, 409);
    const lista = (await call('GET', '/ventas', { token: admin })).data;
    const fila = lista.find((x) => x.id_venta === v.id_venta);
    assert.equal(fila.estatus, 'CANCELADA');
    assert.equal(fila.estatus_fiscal, 'CANCELADO');
  });

  test('no se puede timbrar una venta cancelada', async () => {
    const v = (await call('POST', '/ventas', { token: cajero, body: venta([{ producto_id: 5, cantidad: 1 }], [{ forma_pago_id: 1, monto: 18 }]) })).data;
    await call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'Prueba de cancelación' } });
    assert.equal((await call('POST', `/ventas/${v.id_venta}/timbrar`, { token: cajero })).status, 409);
  });
});

describe('Entradas de inventario', () => {
  test('suben el stock y actualizan el precio de compra del proveedor', async () => {
    const antes = Number((await call('GET', '/productos', { token: admin })).data.find((p) => p.id_producto === 3).stock);
    const r = await call('POST', '/productos/3/entradas', { token: admin, body: { cantidad: 10, proveedor_id: 2, costo_unitario: 470, nota: 'Compra' } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.stock, antes + 10);
    const prov = (await call('GET', '/proveedores', { token: admin })).data.find((p) => p.id_proveedor === 2);
    assert.equal(Number(prov.productos.find((p) => p.producto_id === 3).precio_compra), 470);
  });

  test('rechaza fracciones en piezas y cantidades no positivas', async () => {
    assert.equal((await call('POST', '/productos/1/entradas', { token: admin, body: { cantidad: 2.5, proveedor_id: 1, costo_unitario: 10, nota: 'Prueba' } })).status, 400);
    assert.equal((await call('POST', '/productos/1/entradas', { token: admin, body: { cantidad: -1, proveedor_id: 1, costo_unitario: 10, nota: 'Prueba' } })).status, 400);
  });

  test('la nota de la entrada es obligatoria', async () => {
    assert.equal((await call('POST', '/productos/1/entradas', { token: admin, body: { cantidad: 1 } })).status, 400);
  });
});

describe('Catálogos', () => {
  test('categorías duplicadas responden 409', async () => {
    const r = await call('POST', '/catalogos/categorias', { token: admin, body: { nombre_categoria: 'Papelería', descripcion: 'Artículos de oficina' } });
    assert.equal(r.status, 409);
  });

  test('categoría sin descripción responde 400', async () => {
    const r = await call('POST', '/catalogos/categorias', { token: admin, body: { nombre_categoria: 'Nueva categoría' } });
    assert.equal(r.status, 400);
  });

  test('alta y edición de unidad de medida', async () => {
    const a = await call('POST', '/catalogos/unidades', { token: admin, body: { clave_sat: 'MTR', descripcion: 'Metro', permite_fraccion: true } });
    assert.equal(a.status, 201, JSON.stringify(a.data));
    const b = await call('PUT', `/catalogos/unidades/${a.data.id_unidad}`, { token: admin, body: { descripcion: 'Metro lineal' } });
    assert.equal(b.status, 200);
    assert.equal((await call('POST', '/catalogos/unidades', { token: admin, body: { clave_sat: 'MTR', descripcion: 'x' } })).status, 409);
  });

  test('no permite desactivar una unidad usada por productos activos', async () => {
    assert.equal((await call('PUT', '/catalogos/unidades/1', { token: admin, body: { estatus: 'INACTIVO' } })).status, 409);
  });
});

describe('Corte de caja', () => {
  test('el total excluye canceladas y el cajero solo ve sus ventas', async () => {
    const adm = await call('GET', '/reportes/corte', { token: admin });
    assert.equal(adm.status, 200, JSON.stringify(adm.data));
    assert.ok(adm.data.totales.ventas > 0);
    assert.ok(adm.data.totales.canceladas >= 2);
    const sumaFormas = adm.data.por_forma_pago.reduce((s, f) => s + f.total, 0);
    assert.equal(Math.round(sumaFormas * 100) / 100, adm.data.totales.total);

    const caj = await call('GET', '/reportes/corte', { token: cajero });
    assert.ok(caj.data.por_empleado.every((e) => e.nombre === 'Luis Cajero'));
  });

  test('fechas inválidas responden 400', async () => {
    assert.equal((await call('GET', '/reportes/corte?desde=ayer', { token: admin })).status, 400);
    assert.equal((await call('GET', '/reportes/corte?desde=2026-02-10&hasta=2026-02-01', { token: admin })).status, 400);
  });
});
