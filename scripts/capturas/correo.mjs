// Vista previa del correo de factura (escritorio y celular).
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
const html = readFileSync('/out/correo.html', 'utf8');
const b = await puppeteer.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
for (const [nombre, w, h] of [['correo-escritorio', 800, 1100], ['correo-celular', 390, 1400]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h });
  await p.setContent(html, { waitUntil: 'load' });
  await p.screenshot({ path: `/out/${nombre}.png`, fullPage: true });
}
await b.close();
console.log('listo');
