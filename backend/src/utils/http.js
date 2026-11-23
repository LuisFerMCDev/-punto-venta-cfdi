// Errores HTTP y traducción de errores de MySQL a mensajes entendibles.
// Nunca se envía al cliente el mensaje interno de MySQL (revela la estructura de la BD).

class HttpError extends Error {
  constructor(status, message, detalles) {
    super(message);
    this.status = status;
    this.detalles = detalles;
  }
}

const badRequest = (msg, detalles) => new HttpError(400, msg, detalles);
const notFound = (msg) => new HttpError(404, msg);
const conflict = (msg) => new HttpError(409, msg);

function handleError(res, err) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.detalles ? { detalles: err.detalles } : {}) });
  }
  switch (err.code) {
    case 'ER_DUP_ENTRY':
      return res.status(409).json({ error: 'Ya existe un registro con ese valor.' });
    case 'ER_NO_REFERENCED_ROW_2':
      return res.status(400).json({ error: 'Se hace referencia a un registro que no existe.' });
    case 'ER_ROW_IS_REFERENCED_2':
      return res.status(409).json({ error: 'El registro está en uso y no se puede eliminar.' });
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return res.status(400).json({ error: 'Algún valor no cumple las reglas de la base de datos.' });
    default:
      console.error('[ERROR]', err);
      return res.status(500).json({ error: 'Error interno del servidor. Intenta de nuevo.' });
  }
}

// Envuelve un handler async para que cualquier error termine en handleError
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((err) => handleError(res, err));

module.exports = { HttpError, badRequest, notFound, conflict, handleError, asyncHandler };
