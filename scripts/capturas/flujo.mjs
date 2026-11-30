// Prueba de punta a punta desde la pantalla (SÍ registra datos: usar en una base de prueba).
import puppeteer from 'puppeteer-core';

const OUT = '/out';
const BASE = 'http://localhost:5173';
const MAILPIT = 'http://localhost:8025/api/v1';
const fallas = [];
const pasos = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=es-MX']
});

async function newPage(who) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (m) => {
    const url = m.location()?.url || '';
    // El 401 de la contraseña incorrecta (probada a propósito) es esperado
    if (m.type() === 'error' && !url.endsWith('/favicon.ico') && !(who === 'anon' && /401/.test(m.text()))) fallas.push(`[${who}] consola: ${m.text()}`);
  });
  page.on('pageerror', (e) => fallas.push(`[${who}] excepción: ${e.message}`));
  return page;
}

async function clickText(page, selector, text) {
  for (const el of await page.$$(selector)) {
    if ((await el.evaluate((n) => n.textContent)).includes(text)) return el.click();
  }
  throw new Error(`No encontré ${selector} con "${text}"`);
}

// Espera un aviso NUEVO que cumpla el patrón (los anteriores pueden seguir en pantalla)
async function toast(page, patron) {
  try {
    await page.waitForFunction(
      (src) => [...document.querySelectorAll('.toast')].some((n) => new RegExp(src, 'i').test(n.textContent)),
      { timeout: 10000 },
      patron.source
    );
    return 'ok';
  } catch {
    const t = await page.$$eval('.toast', (ns) => ns.map((n) => n.textContent));
    throw new Error(`no apareció "${patron.source}". Avisos: ${t.join(' | ')}`);
  }
}

async function campo(page, label, value) {
  const handle = await page.evaluateHandle((l) => {
    const lbl = [...document.querySelectorAll('.modal .field-label')].find((n) => n.textContent.trim() === l);
    return lbl?.closest('.field')?.querySelector('input, select, textarea');
  }, label);
  const el = handle.asElement();
  if (!el) throw new Error(`No encontré el campo "${label}"`);
  const tag = await el.evaluate((n) => n.tagName);
  if (tag === 'SELECT') {
    const val = await el.evaluate((n, v) => [...n.options].find((o) => o.textContent.includes(v))?.value, value);
    if (!val) throw new Error(`No hay opción "${value}" en "${label}"`);
    await el.select(val);
  } else {
    await el.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await el.type(value);
  }
}

async function login(page, usuario, password) {
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.type('input[autocomplete=username]', usuario);
  await page.type('input[type=password]', password);
  await clickText(page, 'button', 'Abrir caja');
  await page.waitForSelector('.product', { timeout: 10000 });
}

async function paso(nombre, fn) {
  try {
    await fn();
    pasos.push(`✅ ${nombre}`);
  } catch (err) {
    pasos.push(`❌ ${nombre}: ${err.message}`);
    fallas.push(`${nombre}: ${err.message}`);
  }
}

const admin = await newPage('admin');

await paso('Login de administrador', () => login(admin, 'admin', 'admin123'));

await paso('Cobrar y facturar a María Fernanda (envía PDF y XML por correo)', async () => {
  const tiles = await admin.$$('.product:not([disabled])');
  await tiles[0].click();
  await tiles[0].click();
  await tiles[4].click(); // agua (IVA 0%)
  const sel = await admin.$('.counter select');
  const val = await sel.evaluate((n) => [...n.options].find((o) => o.textContent.includes('MARÍA'))?.value);
  await sel.select(val);
  await admin.type('.input-prefix input', '2000');
  await clickText(admin, 'button', 'Cobrar y facturar');
  await admin.waitForSelector('.stamp', { timeout: 15000 });
  const texto = await admin.$eval('.modal', (n) => n.textContent);
  if (!/PDF y XML enviados a mflopez@correo\.com/.test(texto)) throw new Error(`recibo sin confirmación de correo: ${texto.slice(0, 200)}`);
  if (!/V-000001/.test(texto)) throw new Error('folio inesperado');
  await wait(400);
  await admin.screenshot({ path: `${OUT}/e2e-01-recibo.png` });
  await clickText(admin, '.modal button', 'Nueva venta');
});

await paso('El correo llegó al buzón con PDF y XML', async () => {
  const r = await (await fetch(`${MAILPIT}/search?query=V-000001`)).json();
  const m = r.messages?.find((x) => x.To.some((t) => t.Address === 'mflopez@correo.com'));
  if (!m) throw new Error('no llegó el correo');
  if (m.Attachments !== 2) throw new Error(`adjuntos: ${m.Attachments}`);
});

await paso('Cobrar en efectivo a Público en general (sin correo)', async () => {
  const tiles = await admin.$$('.product:not([disabled])');
  await tiles[1].click();
  await admin.type('.input-prefix input', '5000');
  await clickText(admin, 'button', 'Cobrar $');
  await admin.waitForSelector('.stamp', { timeout: 15000 });
  await clickText(admin, '.modal button', 'Nueva venta');
});

await paso('Registrar cliente persona física con iniciales correctas', async () => {
  await admin.evaluate(() => { window.location.hash = 'clientes'; });
  await clickText(admin, 'button', 'Nuevo cliente');
  await admin.type('#rfc-input', 'GODE561231GR8');
  await wait(200);
  await campo(admin, 'Nombre(s)', 'Eduardo');
  await campo(admin, 'Apellido paterno', 'Godínez');
  await campo(admin, 'Apellido materno', 'Díaz');
  await campo(admin, 'Régimen fiscal (SAT)', '612');
  await campo(admin, 'Código postal fiscal', '44100');
  await campo(admin, 'Correo electrónico', 'eduardo@correo.com');
  await clickText(admin, '.modal button', 'Registrar cliente');
  await toast(admin, /Cliente GODE561231GR8 registrado/);
});

await paso('El navegador bloquea un nombre con números (aviso en español)', async () => {
  await clickText(admin, 'button', 'Nuevo cliente');
  await admin.type('#rfc-input', 'PELJ800101AB1');
  await wait(200);
  await campo(admin, 'Nombre(s)', 'Juan2');
  await clickText(admin, '.modal button', 'Registrar cliente');
  const msg = await admin.evaluate(() => [...document.querySelectorAll('.modal input')].map((i) => i.validationMessage).filter(Boolean)[0]);
  if (!msg || /please|fill out/i.test(msg)) throw new Error(`mensaje: ${msg}`);
  await admin.screenshot({ path: `${OUT}/e2e-02-validacion.png` });
  await admin.keyboard.press('Escape');
});

await paso('Alta de producto con clave SAT', async () => {
  await admin.evaluate(() => { window.location.hash = 'productos'; });
  await clickText(admin, 'button', 'Nuevo producto');
  await campo(admin, 'Nombre', 'Monitor 24 pulgadas');
  await campo(admin, 'Clave SAT de producto/servicio', '43211902');
  await campo(admin, 'Categoría', 'Electrónica');
  await campo(admin, 'Unidad de medida (SAT)', 'H87');
  await campo(admin, 'Precio de venta (sin IVA)', '2999.90');
  await campo(admin, 'Existencia', '10');
  await clickText(admin, '.modal button', 'Agregar producto');
  await toast(admin, /Monitor 24 pulgadas.*agregado/);
});

await paso('Entrada de inventario', async () => {
  const sel = 'button[aria-label="Registrar entrada de Monitor 24 pulgadas"]';
  await admin.waitForSelector(sel, { timeout: 8000 });
  await admin.click(sel);
  await campo(admin, 'Cantidad que entra', '5');
  await campo(admin, 'Proveedor', 'MAYORISTA');
  await campo(admin, 'Costo unitario', '2100');
  await campo(admin, 'Nota', 'Factura A-123');
  await clickText(admin, '.modal button', 'Registrar entrada');
  await toast(admin, /Monitor 24 pulgadas.*ahora tiene 15/);
});

await paso('Cancelar la venta de Público en general', async () => {
  await admin.evaluate(() => { window.location.hash = 'ventas'; });
  await admin.waitForSelector('button[title="Cancelar venta"]');
  await admin.click('button[title="Cancelar venta"]');
  await admin.type('.modal textarea', 'El cliente devolvió el producto');
  await clickText(admin, '.modal button', 'Cancelar venta');
  await toast(admin, /Venta V-0+\d+ cancelada/);
  await wait(500);
  await admin.screenshot({ path: `${OUT}/e2e-03-ventas.png` });
});

await paso('Corte de caja refleja la venta y la cancelación', async () => {
  await admin.evaluate(() => { window.location.hash = 'corte'; });
  await admin.waitForSelector('.stat-value');
  await wait(800);
  const valores = await admin.$$eval('.stat-value', (ns) => ns.map((n) => n.textContent));
  if (valores[1] !== '1' || valores[3] !== '1') throw new Error(`corte: ${valores.join(', ')}`);
  await admin.screenshot({ path: `${OUT}/e2e-04-corte.png` });
});

const cajero = await newPage('cajero');
await paso('Cajero vende y no ve módulos de administrador', async () => {
  await login(cajero, 'cajero1', 'cajero123');
  const tabs = await cajero.$$eval('.nav-btn', (ns) => ns.map((n) => n.title));
  if (tabs.some((t) => /Proveedores|Empleados|Bitácora/.test(t))) throw new Error(`ve: ${tabs.join(', ')}`);
  const tiles = await cajero.$$('.product:not([disabled])');
  await tiles[2].click();
  await clickText(cajero, 'button', 'Cobrar $');
  await cajero.waitForSelector('.stamp', { timeout: 15000 });
});

await paso('El ticket sobrevive a recargar la página (F5)', async () => {
  const tiles = await cajero.$$('.product:not([disabled])');
  await tiles[0].click();
  await cajero.reload({ waitUntil: 'networkidle0' });
  await cajero.waitForSelector('.product');
  await cajero.waitForSelector('.line', { timeout: 5000 });
});

await paso('Contraseña incorrecta muestra mensaje claro', async () => {
  const p = await newPage('anon');
  await p.goto(BASE, { waitUntil: 'networkidle0' });
  await p.type('input[autocomplete=username]', 'admin');
  await p.type('input[type=password]', 'mala');
  await clickText(p, 'button', 'Abrir caja');
  await p.waitForSelector('.alert-error');
  const t = await p.$eval('.alert-error', (n) => n.textContent);
  if (!/incorrectos/.test(t)) throw new Error(t);
});

console.log(pasos.join('\n'));
console.log('\nFALLAS:', fallas.length ? '\n' + fallas.join('\n') : 'ninguna');
await browser.close();
