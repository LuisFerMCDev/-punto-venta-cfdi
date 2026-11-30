// Validadores de entrada: lanzan HttpError 400 con un mensaje que dice qué campo está mal.
const { badRequest } = require('./http');

const ESTATUS = ['ACTIVO', 'INACTIVO'];
// "El nombre" -> "el nombre" para usarlo a mitad de frase
const minus = (campo) => campo.charAt(0).toLowerCase() + campo.slice(1);

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

function id(value, campo) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${campo} debe ser un identificador numérico válido.`);
  return n;
}

function optionalId(value, campo) {
  return value === undefined || value === null || value === '' ? null : id(value, campo);
}

function number(value, campo, { min, gt, max, integer = false } = {}) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    throw badRequest(`Falta ${minus(campo)}.`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${campo} debe ser un número.`);
  if (integer && !Number.isInteger(n)) throw badRequest(`${campo} debe ser un número entero.`);
  if (gt !== undefined && !(n > gt)) throw badRequest(`${campo} debe ser mayor a ${gt}.`);
  if (min !== undefined && n < min) throw badRequest(`${campo} no puede ser menor a ${min}.`);
  if (max !== undefined && n > max) throw badRequest(`${campo} no puede ser mayor a ${max}.`);
  if (Math.round(n * 100) / 100 !== n) throw badRequest(`${campo} admite máximo 2 decimales.`);
  return n;
}

function text(value, campo, { required = true, max = 150, min = 1 } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
    if (required) throw badRequest(`Falta ${minus(campo)}.`);
    return null;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw badRequest(`${campo} debe ser texto.`);
  const s = String(value).trim().replace(/\s+/g, ' ');
  if (s.length < min) throw badRequest(`${campo} debe tener al menos ${min} caracteres.`);
  if (s.length > max) throw badRequest(`${campo} no puede exceder ${max} caracteres.`);
  return s;
}

function estatus(value, campo = 'El estatus') {
  if (value === undefined || value === null || value === '') return 'ACTIVO';
  if (!ESTATUS.includes(value)) throw badRequest(`${campo} debe ser ACTIVO o INACTIVO.`);
  return value;
}

function email(value, { required = false } = {}) {
  const s = text(value, 'El correo electrónico', { required, max: 100 });
  if (s && !EMAIL_REGEX.test(s)) throw badRequest(`El correo "${s}" no tiene un formato válido (ej. nombre@dominio.com).`);
  return s ? s.toLowerCase() : null;
}

function telefono(value, { required = false } = {}) {
  const s = text(value, 'El teléfono', { required, max: 20 });
  if (!s) return null;
  const digits = s.replace(/[\s()+-]/g, '');
  if (!/^\d{10}$/.test(digits)) throw badRequest(`El teléfono debe tener 10 dígitos (se recibió "${s}").`);
  return digits;
}

function codigoPostal(value) {
  const s = text(value, 'El código postal', { max: 5 });
  if (!/^\d{5}$/.test(s)) throw badRequest(`El código postal debe tener exactamente 5 dígitos (se recibió "${s}").`);
  if (Number(s) < 1000) throw badRequest(`El código postal "${s}" no existe (los códigos postales de México van del 01000 al 99999).`);
  return s;
}

function array(value, campo, { min = 1, max = 100 } = {}) {
  if (!Array.isArray(value)) throw badRequest(`${campo} debe ser una lista.`);
  if (value.length < min) throw badRequest(`${campo} debe tener al menos ${min} elemento(s).`);
  if (value.length > max) throw badRequest(`${campo} no puede tener más de ${max} elementos.`);
  return value;
}

function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

module.exports = { ESTATUS, id, optionalId, number, text, estatus, email, telefono, codigoPostal, array, bool };
