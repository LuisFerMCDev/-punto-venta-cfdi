// Validación de nombres en el navegador (espejo de backend/src/middleware/validateNames.js).
const REGEX_ESTRICTO = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?: [A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*$/;
const REGEX_PRODUCTO = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9().\-/]+(?: [A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9().\-/]+)*$/;
const TIENE_LETRA = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;

export function errorNombreEstricto(valor, campo = 'Este campo') {
  const s = String(valor ?? '').trim();
  if (!s) return null;
  if (/[\t\r\n]/.test(s) || / {2,}/.test(s)) {
    return `${campo} solo puede tener un espacio entre palabras.`;
  }
  if (/\d/.test(s)) {
    return `${campo} no puede contener números.`;
  }
  if (!REGEX_ESTRICTO.test(s)) {
    return `${campo} no puede contener caracteres especiales; solo letras y un espacio entre palabras.`;
  }
  return null;
}

export function errorNombreProducto(valor, campo = 'El nombre del producto') {
  const s = String(valor ?? '').trim();
  if (!s) return null;
  if (/[\t\r\n]/.test(s) || / {2,}/.test(s)) {
    return `${campo} solo puede tener un espacio entre palabras.`;
  }
  if (!REGEX_PRODUCTO.test(s)) {
    return `${campo} no puede contener caracteres especiales (como @, #, $, etc.).`;
  }
  if (!TIENE_LETRA.test(s)) {
    return `${campo} debe contener al menos una letra.`;
  }
  return null;
}
