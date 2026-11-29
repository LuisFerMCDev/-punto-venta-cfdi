// Capturas de la app sin modificar datos (no cobra ni guarda formularios).
import puppeteer from 'puppeteer-core';

const OUT = '/out';
const BASE = 'http://localhost:5173';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const errors = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const want = (name) => !ONLY || ONLY.some((o) => name.startsWith(o));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--lang=es-MX']
});

async function newPage(who, width, height, scheme = 'light') {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  page.on('console', (m) => {
    const url = m.location()?.url || '';
    if (m.type() === 'error' && !url.endsWith('/favicon.ico')) errors.push(`[${who}] ${m.text()} ${url}`);
  });
  page.on('pageerror', (e) => errors.push(`[${who}] ${e.message}`));
  return page;
}

async function shot(page, name, fullPage = false) {
  if (!want(name)) return;
  await wait(700);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

async function go(page, tab) {
  await page.evaluate((t) => { window.location.hash = t; }, tab);
  await page.waitForSelector('.page-header, .pos', { timeout: 8000 });
  await wait(500);
}

async function clickText(page, selector, text) {
  for (const el of await page.$$(selector)) {
    if ((await el.evaluate((n) => n.textContent)).includes(text)) return el.click();
  }
  throw new Error(`No encontré ${selector} con "${text}"`);
}

async function login(page, idx) {
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.login');
  const demos = await page.$$('.demo-btn');
  await demos[idx].click();
  await clickText(page, 'button', 'Abrir caja');
  await page.waitForSelector('.product', { timeout: 10000 });
  await page.evaluate(() => document.fonts.ready);
}

// Escribe en el input que sigue a una etiqueta con ese texto
async function typeByLabel(page, label, value) {
  const handle = await page.evaluateHandle((l) => {
    const lbl = [...document.querySelectorAll('.modal .field-label')].find((n) => n.textContent.trim() === l);
    return lbl?.closest('.field')?.querySelector('input');
  }, label);
  const el = handle.asElement();
  if (!el) throw new Error(`No encontré el campo "${label}"`);
  await el.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await el.type(value);
}

try {
  const page = await newPage('admin', 1440, 900);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.login');
  await page.evaluate(() => document.fonts.ready);
  await shot(page, '01-login');
  await login(page, 0);
  await shot(page, '02a-pos-vacio');
  const tiles = await page.$$('.product:not([disabled])');
  await tiles[0].click();
  await tiles[0].click();
  await tiles[1].click();
  await tiles[3].click();
  const efectivo = await page.$('.input-prefix input');
  if (efectivo) await efectivo.type('3000');
  await shot(page, '02b-pos');

  for (const tab of ['ventas', 'corte', 'productos', 'clientes', 'proveedores', 'catalogos', 'empleados', 'bitacora']) {
    await go(page, tab);
    await shot(page, `03-${tab}`);
  }

  if (want('04') || want('05')) {
    await go(page, 'clientes');
    await clickText(page, 'button', 'Nuevo cliente');
    await page.waitForSelector('#rfc-input');
    await page.type('#rfc-input', '14589QUEDNY53');
    await shot(page, '04-cliente-rfc-error');
    await page.click('#rfc-input', { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type('#rfc-input', 'GODE561231GR8');
    await wait(300);
    await typeByLabel(page, 'Nombre(s)', 'Juan2');
    await typeByLabel(page, 'Apellido paterno', 'Perez');
    await typeByLabel(page, 'Apellido materno', 'Lopez');
    // Intentar guardar para ver los avisos del navegador
    await clickText(page, '.modal button', 'Registrar cliente');
    await shot(page, '05-cliente-validaciones');
    await page.keyboard.press('Escape');
  }

  if (want('06')) {
    await go(page, 'productos');
    await page.click('button[title="Registrar entrada de inventario"]');
    await page.waitForSelector('.modal input[type=number]');
    await page.type('.modal input[type=number]', '12');
    await shot(page, '06-entrada');
    await page.keyboard.press('Escape');
  }

  if (want('07')) {
    await go(page, 'ventas');
    if (await page.$('button[title="Cancelar venta"]')) {
      await page.click('button[title="Cancelar venta"]');
      await shot(page, '07-cancelar');
      await page.keyboard.press('Escape');
    }
  }

  if (want('09') || want('10')) {
    await page.click('button[aria-label="Cambiar tema"]');
    await go(page, 'pos');
    const t2 = await page.$$('.product:not([disabled])');
    await t2[1].click();
    await t2[2].click();
    await shot(page, '09-pos-dark');
    await go(page, 'ventas');
    await shot(page, '10-ventas-dark');
  }

  if (want('11') || want('12')) {
    const c = await newPage('cajero', 1280, 800);
    await login(c, 1);
    await shot(c, '11-cajero-pos');
    await go(c, 'productos');
    await shot(c, '12-cajero-productos');
  }

  if (want('13') || want('14')) {
    const m = await newPage('movil', 390, 844);
    await login(m, 0);
    const mt = await m.$$('.product:not([disabled])');
    await mt[0].click();
    await shot(m, '13-movil-pos', true);
    await go(m, 'ventas');
    await shot(m, '14-movil-ventas');
  }
} catch (err) {
  errors.push(`[script] ${err.message}`);
} finally {
  console.log('ERRORES:', errors.length ? '\n' + errors.join('\n') : 'ninguno');
  await browser.close();
}
