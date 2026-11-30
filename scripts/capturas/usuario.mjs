// Revisa el campo Usuario del alta de empleado (no guarda nada).
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
await p.goto('http://localhost:5173', { waitUntil: 'networkidle0' });
await p.type('input[autocomplete=username]', 'admin');
await p.type('input[type=password]', 'admin123');
for (const x of await p.$$('button')) if ((await x.evaluate((n) => n.textContent)).includes('Abrir caja')) { await x.click(); break; }
await p.waitForSelector('.product');
await p.evaluate(() => { window.location.hash = 'empleados'; });
await p.waitForSelector('.page-header');
for (const x of await p.$$('button')) if ((await x.evaluate((n) => n.textContent)).includes('Nuevo empleado')) { await x.click(); break; }
await p.waitForSelector('.modal');
const campo = await p.evaluateHandle(() => [...document.querySelectorAll('.modal .field')].find((f) => f.querySelector('.field-label')?.textContent === 'Usuario').querySelector('input'));
await campo.type('Pedro.Lopez');
await new Promise((r) => setTimeout(r, 400));
console.log('valor en el campo:', await campo.evaluate((n) => n.value));
await p.screenshot({ path: '/out/usuario-mayusculas.png' });
await campo.click({ clickCount: 3 });
await campo.type('pedro lopez');
for (const x of await p.$$('.modal button')) if ((await x.evaluate((n) => n.textContent)).includes('Registrar empleado')) { await x.click(); break; }
console.log('aviso con espacio:', await campo.evaluate((n) => n.validationMessage));
await b.close();
