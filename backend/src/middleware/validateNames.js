// Middleware de validación de nombres: sin números ni caracteres especiales, y solo un espacio entre palabras.
const { badRequest, handleError } = require('../utils/http');

const REGEX_ESTRICT0 = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?: [A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*$/;
const REGEX_PRODUCTO = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9().\-/]+(?: [A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9().\-/]+)*$/;
const TIENE_LETRA = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;

const minus = (campo) => campo.charAt(0).toLowerCase() + campo.slice(1);

function validarTextoBase(valor, campo, { required = true, max = 150 } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (required) throw badRequest(`Falta ${minus(campo)}.`);
    return null;
  }
  if (typeof valor !== 'string') {
    throw badRequest(`${campo} debe ser texto.`);
  }
  const s = valor.trim();
  if (!s) {
    if (required) throw badRequest(`Falta ${minus(campo)}.`);
    return null;
  }
  if (/[\t\r\n]/.test(s) || / {2,}/.test(s)) {
    throw badRequest(`${campo} solo puede tener un espacio entre palabras.`);
  }
  if (s.length > max) {
    throw badRequest(`${campo} no puede exceder ${max} caracteres.`);
  }
  return s;
}

function validarNombreEstricto(valor, campo, opts = {}) {
  const s = validarTextoBase(valor, campo, opts);
  if (s === null) return null;
  if (/\d/.test(s)) {
    throw badRequest(`${campo} no puede contener números.`);
  }
  if (!REGEX_ESTRICT0.test(s)) {
    throw badRequest(`${campo} no puede contener caracteres especiales; solo se permiten letras y un espacio entre palabras.`);
  }
  return s;
}

function validarNombreProducto(valor, campo, opts = {}) {
  const s = validarTextoBase(valor, campo, opts);
  if (s === null) return null;
  if (!REGEX_PRODUCTO.test(s)) {
    throw badRequest(`${campo} no puede contener caracteres especiales (como @, #, $, etc.).`);
  }
  if (!TIENE_LETRA.test(s)) {
    throw badRequest(`${campo} debe contener al menos una letra.`);
  }
  return s;
}

/**
 * Crea un middleware Express para validar los campos de nombre en req.body.
 * Cada regla: { field, label, type?: 'estricto' | 'producto', required?: boolean, max?: number }
 * En peticiones PUT (parciales), los campos no enviados (undefined) se omiten.
 */
function validarNombres(reglas) {
  return (req, res, next) => {
    try {
      const body = req.body || {};
      const esParcial = req.method === 'PUT' || req.method === 'PATCH';

      for (const regla of reglas) {
        const valor = body[regla.field];
        if (esParcial && valor === undefined) continue;

        const fn = regla.type === 'producto' ? validarNombreProducto : validarNombreEstricto;
        const required = esParcial ? Boolean(regla.requiredOnUpdate) : Boolean(regla.required);
        const limpio = fn(valor, regla.label, { required, max: regla.max || 150 });
        if (limpio !== null && valor !== undefined) {
          req.body[regla.field] = limpio;
        }
      }
      next();
    } catch (err) {
      handleError(res, err);
    }
  };
}

module.exports = {
  validarNombreEstricto,
  validarNombreProducto,
  validarNombres
};
