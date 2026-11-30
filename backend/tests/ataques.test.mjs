// Pruebas "de ataque": valores hostiles en cada campo de cada formulario.
// Ninguno debe provocar un error 500 ni exponer detalles internos.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API || 'http://localhost:4100/api';

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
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

function sinFallas(r, contexto) {
  assert.ok(r.status < 500, `${contexto} → ${r.status} ${JSON.stringify(r.data)}`);
  const msg = JSON.stringify(r.data);
  assert.doesNotMatch(msg, /Duplicate entry|foreign key|constraint|Unknown column|SQL|ER_|Cannot read|undefined|Out of range|at \w+ \(/i, `${contexto}: ${msg}`);
  // NaN calculado por el servidor (no el texto "NaN" que escribió el usuario)
  assert.doesNotMatch(msg, /\$NaN|: ?NaN[,}]|NaN\.\d/, `${contexto}: ${msg}`);
}

// Valores hostiles genéricos
const HOSTILES = [
  null,
  '',
  '   ',
  'a'.repeat(10000),
  '<script>alert(1)</script>',
  "'; DROP TABLE Clientes; --",
  '😀🔥',
  -1,
  0,
  1e308,
  -1e308,
  0.001,
  '1e999',
  'NaN',
  'Infinity',
  true,
  [],
  {},
  { $gt: '' },
  '١٢٣' // dígitos arábigos
];

let admin;
let cajero;

before(async () => {
  const a = await call('POST', '/auth/login', { body: { usuario: 'admin', password: 'admin123' } });
  admin = a.data.token;
  const c = await call('POST', '/auth/login', { body: { usuario: 'cajero1', password: 'cajero123' } });
  cajero = c.data.token;
});

// Cuerpos base válidos: se reemplaza un campo a la vez por un valor hostil
const FORMULARIOS = [
  ['POST', '/clientes', { nombre: 'Juan', apellido_paterno: 'Perez', apellido_materno: 'Lopez', rfc: 'PELJ800101AB1', regimen_fiscal_id: 3, codigo_postal: '06600', uso_cfdi: 'G03', email: 'juan@correo.com' }],
  ['PUT', '/clientes/3', { email: 'x@correo.com' }],
  ['POST', '/productos', { nombre: 'Producto X', clave_sat_id: '43211708', categoria_id: 1, unidad_medida_id: 1, precio_venta: 10, tasa_iva: 0.16, stock: 5 }],
  ['PUT', '/productos/1', { precio_venta: 289 }],
  ['POST', '/productos/1/entradas', { cantidad: 1, proveedor_id: 1, costo_unitario: 100, nota: 'Compra' }],
  ['POST', '/proveedores', { razon_social: 'Proveedor Nuevo SA de CV', rfc: 'PNU800101AB1', telefono: '5512345678' }],
  ['PUT', '/proveedores/1', { telefono: '5512345678' }],
  ['POST', '/proveedores/1/productos', { producto_id: 2, precio_compra: 100, codigo_proveedor: 'ABC' }],
  ['POST', '/catalogos/categorias', { nombre_categoria: 'Nueva Categoria', descripcion: 'Desc' }],
  ['PUT', '/catalogos/categorias/1', { descripcion: 'Desc' }],
  ['POST', '/catalogos/unidades', { clave_sat: 'MTK', descripcion: 'Metro cuadrado', permite_fraccion: true }],
  ['PUT', '/catalogos/unidades/2', { descripcion: 'Kilogramo' }],
  ['POST', '/empleados', { nombre: 'Ana Ruiz', usuario: 'ana.ruiz', password: 'secreta1', rol: 'CAJERO', estatus: 'ACTIVO' }],
  ['POST', '/ventas', { cliente_id: 1, metodo_pago_id: 1, items: [{ producto_id: 5, cantidad: 1 }], formas_pago: [{ forma_pago_id: 1, monto: 18 }] }],
  ['POST', '/auth/login', { usuario: 'nadie', password: 'x' }]
];

describe('Ningún valor hostil provoca error 500 ni fuga de detalles internos', () => {
  for (const [metodo, ruta, base] of FORMULARIOS) {
    test(`${metodo} ${ruta}`, async () => {
      for (const campo of Object.keys(base)) {
        for (const valor of HOSTILES) {
          const r = await call(metodo, ruta, { token: admin, body: { ...base, [campo]: valor } });
          sinFallas(r, `${metodo} ${ruta} ${campo}=${JSON.stringify(valor)?.slice(0, 40)}`);
        }
      }
    });
  }
});

describe('Cuerpos y rutas malformados', () => {
  const cuerpos = ['[]', '"texto"', '123', 'null', '{"a":', '{"__proto__":{"rol":"ADMIN"}}', '{"constructor":{"prototype":{"x":1}}}'];
  for (const [metodo, ruta] of FORMULARIOS) {
    test(`${metodo} ${ruta} con cuerpos raros`, async () => {
      for (const raw of cuerpos) {
        sinFallas(await call(metodo, ruta, { token: admin, raw }), `${ruta} raw=${raw}`);
      }
    });
  }

  for (const id of ['0', '-1', '1.5', 'abc', '99999999999999999999', '%27', '1%20OR%201=1', 'null']) {
    test(`IDs inválidos: ${id}`, async () => {
      for (const ruta of [`/productos/${id}`, `/clientes/${id}`, `/proveedores/${id}`, `/catalogos/categorias/${id}`, `/catalogos/unidades/${id}`, `/empleados/${id}`]) {
        sinFallas(await call('PUT', ruta, { token: admin, body: {} }), `PUT ${ruta}`);
      }
      for (const ruta of [`/ventas/${id}`, `/ventas/${id}/xml`, `/ventas/${id}/pdf`]) {
        sinFallas(await call('GET', ruta, { token: admin }), `GET ${ruta}`);
      }
      for (const ruta of [`/ventas/${id}/timbrar`, `/ventas/${id}/cancelar`, `/ventas/${id}/enviar-correo`, `/productos/${id}/entradas`]) {
        sinFallas(await call('POST', ruta, { token: admin, body: { motivo: 'Prueba de motivo', cantidad: 1 } }), `POST ${ruta}`);
      }
    });
  }

  test('corte de caja con fechas absurdas', async () => {
    for (const q of ['desde=2026-02-30', 'desde=2026-13-01', 'desde=0000-00-00', 'desde=9999-12-31', 'desde=2026-01-01&hasta=2030-01-01', 'desde[]=1', 'empleado_id=abc', 'empleado_id=-5']) {
      sinFallas(await call('GET', `/reportes/corte?${q}`, { token: admin }), `corte ${q}`);
    }
  });

  test('búsqueda de claves con comodines y texto enorme', async () => {
    for (const q of ['%', '_', "'", 'a'.repeat(5000), '%25%25']) {
      sinFallas(await call('GET', `/catalogos/claves-productos?q=${encodeURIComponent(q)}`, { token: admin }), `q=${q.slice(0, 10)}`);
    }
  });

  test('token manipulado', async () => {
    for (const t of ['x', 'Bearer', 'eyJhbGciOiJub25lIn0.eyJpZF9lbXBsZWFkbyI6MSwicm9sIjoiQURNSU4ifQ.', 'a.b.c']) {
      const r = await call('GET', '/productos', { token: t });
      assert.equal(r.status, 401, `token ${t}`);
    }
  });
});

describe('Datos que parecen válidos pero no lo son', () => {
  const base = { nombre: 'Juan', apellido_paterno: 'Perez', apellido_materno: 'Lopez', rfc: 'PELJ800101AB1', regimen_fiscal_id: 3, codigo_postal: '06600', uso_cfdi: 'G03', email: 'juan@correo.com' };
  for (const [caso, cambio] of [
    ['CP 00000', { codigo_postal: '00000' }],
    ['correo con <', { email: '<script>@x.com' }],
    ['correo sin dominio', { email: 'juan@correo' }],
    ['nombre con número', { nombre: 'Juan2' }],
    ['nombre con doble espacio', { nombre: 'Juan  Carlos' }],
    ['nombre con emoji', { nombre: 'Juan 😀' }],
    ['apellido con guion', { apellido_paterno: 'Perez-Gomez' }]
  ]) {
    test(`rechaza ${caso}`, async () => {
      const r = await call('POST', '/clientes', { token: admin, body: { ...base, ...cambio } });
      assert.equal(r.status, 400, JSON.stringify(r.data));
    });
  }
});

describe('Todos los campos son obligatorios', () => {
  test('entrada de inventario sin proveedor o sin costo se rechaza', async () => {
    for (const body of [{ cantidad: 1, costo_unitario: 10, nota: 'x' }, { cantidad: 1, proveedor_id: 1, nota: 'x' }, { cantidad: 1, proveedor_id: 1, costo_unitario: 10 }]) {
      const r = await call('POST', '/productos/1/entradas', { token: admin, body });
      assert.equal(r.status, 400, JSON.stringify(r.data));
    }
  });

  test('cliente extranjero (XEXX) sin correo se rechaza', async () => {
    const r = await call('POST', '/clientes', {
      token: admin,
      body: { nombre_razon_social: 'Cliente Extranjero', rfc: 'XEXX010101000', regimen_fiscal_id: 4, codigo_postal: '06600', uso_cfdi: 'S01' }
    });
    assert.equal(r.status, 400, JSON.stringify(r.data));
  });
});

describe('Montos y cantidades extremos', () => {
  test('una venta gigantesca se rechaza con mensaje claro (no 500)', async () => {
    const p = await call('POST', '/productos', {
      token: admin,
      body: { nombre: 'Equipo Caro', clave_sat_id: '43211503', categoria_id: 1, unidad_medida_id: 1, precio_venta: 9999999, tasa_iva: 0.16, stock: 9999999 }
    });
    assert.equal(p.status, 201, JSON.stringify(p.data));
    const total = Math.round(9999999 * 99999 * 1.16 * 100) / 100;
    const r = await call('POST', '/ventas', {
      token: cajero,
      body: { cliente_id: 1, items: [{ producto_id: p.data.id_producto, cantidad: 99999 }], formas_pago: [{ forma_pago_id: 1, monto: total }] }
    });
    sinFallas(r, 'venta gigantesca');
    assert.equal(r.status, 400);
  });

  test('una entrada que desborda la existencia se rechaza (no 500)', async () => {
    const lista = (await call('GET', '/productos', { token: admin })).data;
    const caro = lista.find((x) => x.nombre === 'Equipo Caro');
    for (let i = 0; i < 2; i++) {
      const r = await call('POST', `/productos/${caro.id_producto}/entradas`, { token: admin, body: { cantidad: 9999999, proveedor_id: 1, costo_unitario: 10, nota: 'Prueba' } });
      sinFallas(r, 'entrada enorme');
    }
  });

  test('dos cajas venden la última pieza al mismo tiempo: solo una gana', async () => {
    const p = await call('POST', '/productos', {
      token: admin,
      body: { nombre: 'Ultima Pieza', clave_sat_id: '43211708', categoria_id: 1, unidad_medida_id: 1, precio_venta: 100, tasa_iva: 0.16, stock: 1 }
    });
    const cuerpo = { cliente_id: 1, items: [{ producto_id: p.data.id_producto, cantidad: 1 }], formas_pago: [{ forma_pago_id: 1, monto: 116 }] };
    const rs = await Promise.all([1, 2, 3, 4].map(() => call('POST', '/ventas', { token: cajero, body: cuerpo })));
    rs.forEach((r) => sinFallas(r, 'venta concurrente'));
    assert.equal(rs.filter((r) => r.status === 201).length, 1);
  });

  test('timbrar y cancelar en paralelo no rompe nada', async () => {
    const v = (await call('POST', '/ventas', { token: cajero, body: { cliente_id: 1, items: [{ producto_id: 5, cantidad: 1 }], formas_pago: [{ forma_pago_id: 1, monto: 18 }] } })).data;
    const rs = await Promise.all([
      call('POST', `/ventas/${v.id_venta}/timbrar`, { token: cajero }),
      call('POST', `/ventas/${v.id_venta}/timbrar`, { token: cajero }),
      call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'Prueba paralela' } }),
      call('POST', `/ventas/${v.id_venta}/cancelar`, { token: admin, body: { motivo: 'Prueba paralela' } })
    ]);
    rs.forEach((r, i) => sinFallas(r, `paralelo ${i}`));
    assert.equal(rs.slice(2).filter((r) => r.status === 200).length, 1, 'solo una cancelación debe aplicar');
  });
});
