// Mensajes de validación nativa del navegador siempre en español.
export function mensajeValidacionEspanol(el) {
  const v = el.validity;
  if (!v || v.valid) return '';

  if (v.valueMissing) {
    return el.tagName === 'SELECT'
      ? 'Por favor, selecciona una opción de la lista.'
      : 'Por favor, completa este campo.';
  }
  if (v.typeMismatch) {
    if (el.type === 'email') return 'Ingresa un correo electrónico válido (ej. nombre@dominio.com).';
    if (el.type === 'url') return 'Ingresa una dirección web válida.';
    return 'El formato ingresado no es válido.';
  }
  if (v.patternMismatch) {
    return el.dataset?.msg || el.title || 'El formato ingresado no coincide con lo solicitado.';
  }
  if (v.tooShort) {
    return `Debe tener al menos ${el.minLength} caracteres (actualmente tiene ${el.value.length}).`;
  }
  if (v.tooLong) {
    return `No puede exceder ${el.maxLength} caracteres.`;
  }
  if (v.rangeUnderflow) {
    return `El valor debe ser mayor o igual a ${el.min}.`;
  }
  if (v.rangeOverflow) {
    return `El valor debe ser menor o igual a ${el.max}.`;
  }
  if (v.stepMismatch) {
    return Number(el.step) === 1 || !el.step
      ? 'Solo se permiten números enteros (sin decimales).'
      : 'Usa como máximo dos decimales (ej. 12.50).';
  }
  if (v.badInput) {
    return 'Ingresa un número válido.';
  }
  return 'El valor ingresado no es válido.';
}

// Un error propio del campo (nombre con números, iniciales del RFC que no coinciden…)
// se guarda en data-custom-msg para que no se pierda al traducir los avisos.
export function fijarErrorPropio(el, mensaje) {
  if (!el || typeof el.setCustomValidity !== 'function') return;
  if (mensaje) el.dataset.customMsg = mensaje;
  else delete el.dataset.customMsg;
  el.setCustomValidity(mensaje || '');
}

export function onInvalidEspanol(e) {
  const el = e.target;
  if (!el || typeof el.setCustomValidity !== 'function') return;
  if (el.dataset?.customMsg) {
    el.setCustomValidity(el.dataset.customMsg);
    return;
  }
  el.setCustomValidity('');
  if (!el.validity.valid) {
    el.setCustomValidity(mensajeValidacionEspanol(el));
  }
}

export function onInputLimpiarValidez(e) {
  const el = e.target;
  if (el && typeof el.setCustomValidity === 'function') {
    el.setCustomValidity(el.dataset?.customMsg || '');
  }
}

export function aplicarValidezNombre(el, validatorFn, campo) {
  if (!el || typeof el.setCustomValidity !== 'function') return;
  const msg = validatorFn(el.value, campo);
  el.setCustomValidity(msg || '');
}
