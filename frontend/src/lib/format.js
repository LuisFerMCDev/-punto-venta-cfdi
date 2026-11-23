import { analizarRFC } from './rfc';

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

export const fmtMoney = (n) => money.format(Number(n) || 0);
export const fmtDate = (d) => dateTime.format(new Date(d));

export function fmtRelative(d) {
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'hace un momento';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return fmtDate(d);
}

export function initials(nombre = '') {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function tipoRFC(rfc) {
  const a = analizarRFC(rfc);
  return a.valido ? a.nota || a.tipo : null;
}

export const includesText = (haystack, needle) =>
  String(haystack ?? '').toLowerCase().includes(String(needle ?? '').toLowerCase());

export const toneFromId = (id) => `tone-${Number(id) % 6}`;
