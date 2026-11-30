// Prueba rápida: el ticket sobrevive a F5 (no registra datos).
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
await page.goto('http://localhost:5173', { waitUntil: 'networkidle0' });
await page.type('input[autocomplete=username]', 'cajero1');
await page.type('input[type=password]', 'cajero123');
for (const b of await page.$$('button')) if ((await b.evaluate((n) => n.textContent)).includes('Abrir caja')) { await b.click(); break; }
await page.waitForSelector('.product');
const tiles = await page.$$('.product:not([disabled])');
await tiles[0].click();
await tiles[1].click();
const antes = await page.$$eval('.line', (n) => n.length);
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForSelector('.product');
await new Promise((r) => setTimeout(r, 800));
const despues = await page.$$eval('.line', (n) => n.length);
const total = await page.$eval('.paper-total span:last-child', (n) => n.textContent);
// Al cerrar sesión el ticket se descarta
await page.click('button[aria-label="Cerrar sesión"]');
await page.waitForSelector('.login');
const guardado = await page.evaluate(() => sessionStorage.getItem('pos_ticket'));
console.log(`renglones antes=${antes} después de F5=${despues} total=${total} ticket tras cerrar sesión=${guardado}`);
console.log('errores:', errores.length ? errores : 'ninguno');
await browser.close();
