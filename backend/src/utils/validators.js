// Validación de RFC según la estructura oficial del SAT.
// Solo valida el FORMATO (no consulta si el RFC está registrado ante el SAT).
//
//   Persona física (13):  AAAA 000000 XXX   →  4 letras + fecha AAMMDD + homoclave
//   Persona moral  (12):  AAA  000000 XXX   →  3 letras + fecha AAMMDD + homoclave
//
// El último carácter de la homoclave es un dígito verificador (módulo 11).
// Si no coincide se devuelve como ADVERTENCIA, no como error, porque los RFC
// de prueba inventados normalmente no lo cumplen.

const RFC_GENERICOS = {
  XAXX010101000: 'RFC genérico: público en general',
  XEXX010101000: 'RFC genérico: residente en el extranjero'
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function limpiarRFC(rfc) {
  return String(rfc || '').trim().toUpperCase().replace(/[\s-]/g, '');
}

function digitoVerificador(rfc) {
  const tabla = '0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ';
  const base = (rfc.length === 12 ? ' ' : '') + rfc.slice(0, -1); // moral: se rellena a 12 con un espacio
  let suma = 0;
  for (let i = 0; i < 12; i++) {
    suma += tabla.indexOf(base[i]) * (13 - i);
  }
  const dif = 11 - (suma % 11);
  if (dif === 11) return '0';
  if (dif === 10) return 'A';
  return String(dif);
}

function analizarRFC(rfcOriginal) {
  const rfc = limpiarRFC(rfcOriginal);
  const errores = [];
  const advertencias = [];

  if (!rfc) {
    return { rfc, valido: false, tipo: null, errores: ['El RFC es obligatorio.'], advertencias };
  }

  if (RFC_GENERICOS[rfc]) {
    return { rfc, valido: true, tipo: 'Genérico', errores, advertencias, nota: RFC_GENERICOS[rfc] };
  }

  const invalidos = [...new Set(rfc.replace(/[A-ZÑ&0-9]/g, ''))];
  if (invalidos.length) {
    errores.push(`Contiene caracteres no permitidos: ${invalidos.map((c) => `"${c}"`).join(', ')}. Solo se aceptan letras, números, Ñ y &.`);
  }

  if (rfc.length !== 12 && rfc.length !== 13) {
    errores.push(`Tiene ${rfc.length} caracteres; debe tener 13 (persona física) o 12 (persona moral).`);
    return { rfc, valido: false, tipo: null, errores, advertencias };
  }

  const fisica = rfc.length === 13;
  const tipo = fisica ? 'Persona física' : 'Persona moral';
  const nL = fisica ? 4 : 3;
  const letras = rfc.slice(0, nL);
  const fecha = rfc.slice(nL, nL + 6);
  const homoclave = rfc.slice(nL + 6);

  if (!/^[A-ZÑ&]+$/.test(letras)) {
    errores.push(
      fisica
        ? `Los primeros 4 caracteres ("${letras}") deben ser letras: iniciales del apellido paterno, materno y nombre.`
        : `Los primeros 3 caracteres ("${letras}") deben ser letras: iniciales de la razón social.`
    );
  }

  const posFecha = `${nL + 1}° al ${nL + 6}°`;
  if (!/^\d{6}$/.test(fecha)) {
    errores.push(`Los caracteres ${posFecha} ("${fecha}") deben ser 6 números con la fecha AAMMDD (${fisica ? 'nacimiento' : 'constitución'}).`);
  } else {
    const aa = Number(fecha.slice(0, 2));
    const mm = Number(fecha.slice(2, 4));
    const dd = Number(fecha.slice(4, 6));
    if (mm < 1 || mm > 12) {
      errores.push(`El mes "${fecha.slice(2, 4)}" de la fecha (${fecha}) no existe; debe ser de 01 a 12.`);
    } else {
      const diasMes = [31, aa % 4 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1];
      if (dd < 1 || dd > diasMes) {
        errores.push(`El día "${fecha.slice(4, 6)}" no existe en ${MESES[mm - 1]}; la fecha AAMMDD es ${fecha}.`);
      }
    }
  }

  if (!/^[A-Z0-9]{3}$/.test(homoclave)) {
    errores.push(`Los últimos 3 caracteres ("${homoclave}") son la homoclave y solo pueden ser letras sin acento o números.`);
  }

  if (!errores.length) {
    const esperado = digitoVerificador(rfc);
    if (rfc.slice(-1) !== esperado) {
      advertencias.push(`El dígito verificador debería ser "${esperado}" y es "${rfc.slice(-1)}". Revisa que el RFC esté bien escrito.`);
    }
  }

  return { rfc, valido: errores.length === 0, tipo, errores, advertencias };
}

// Mensaje listo para respuesta de la API
function mensajeErrorRFC(analisis) {
  return `RFC "${analisis.rfc}" inválido: ${analisis.errores.join(' ')}`;
}

function validarRFC(rfc) {
  return analizarRFC(rfc).valido;
}

// Validación de Clave Producto/Servicio del catálogo c_ClaveProdServ del SAT (8 dígitos)
function validarClaveProductoSAT(clave) {
  if (!clave || typeof clave !== 'string') return false;
  return /^\d{8}$/.test(clave.trim());
}

module.exports = { analizarRFC, mensajeErrorRFC, validarRFC, limpiarRFC, digitoVerificador, validarClaveProductoSAT };
