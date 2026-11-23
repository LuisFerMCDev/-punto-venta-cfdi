// Validación oficial de RFC Persona Física (13 car.) o Moral (12 car.) según SAT
const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i;

function validarRFC(rfc) {
  if (!rfc || typeof rfc !== 'string') return false;
  const clean = rfc.trim().toUpperCase();
  return RFC_REGEX.test(clean);
}

// Validación de Clave Producto/Servicio del catálogo c_ClaveProdServ del SAT (8 dígitos)
function validarClaveProductoSAT(clave) {
  if (!clave || typeof clave !== 'string') return false;
  return /^\d{8}$/.test(clave.trim());
}

module.exports = { validarRFC, validarClaveProductoSAT };
