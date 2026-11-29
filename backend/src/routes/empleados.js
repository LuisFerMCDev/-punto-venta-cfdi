const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { authenticateToken, requireRole, registrarBitacora } = require('../middleware/auth');
const { validarNombres } = require('../middleware/validateNames');
const { handleError } = require('../utils/http');

const router = express.Router();

const ROLES = ['ADMIN', 'CAJERO'];
const ESTATUS = ['ACTIVO', 'INACTIVO'];
const USUARIO_REGEX = /^[a-z0-9._-]{3,50}$/i;

// Todo el módulo de empleados es exclusivo de administradores
router.use(authenticateToken, requireRole('ADMIN'));

const validarNombreEmp = validarNombres([
  { field: 'nombre', label: 'El nombre del empleado', required: true, max: 150 }
]);

// GET /api/empleados - Listar empleados (sin password_hash)
router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id_empleado, nombre, usuario, rol, estatus FROM Empleados ORDER BY id_empleado'
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err);
  }
});

function validarEmpleado({ nombre, usuario, rol, estatus, password }, { passwordRequerido }) {
  if ([nombre, usuario].some((x) => typeof x !== 'string') || (password !== undefined && password !== null && typeof password !== 'string')) {
    return 'Nombre, usuario y contraseña deben ser texto.';
  }
  if (!nombre || !nombre.trim()) return 'El nombre del empleado es obligatorio.';
  if (!usuario || !USUARIO_REGEX.test(usuario.trim())) {
    return 'El usuario debe tener de 3 a 50 caracteres (letras, números, punto, guion o guion bajo).';
  }
  if (!ROLES.includes(rol)) return `Rol inválido. Valores permitidos: ${ROLES.join(', ')}.`;
  if (estatus && !ESTATUS.includes(estatus)) return `Estatus inválido. Valores permitidos: ${ESTATUS.join(', ')}.`;
  if (passwordRequerido && !password) return 'La contraseña es obligatoria.';
  if (password && password.length < 6) return 'La contraseña debe tener al menos 6 caracteres.';
  if (password && password.length > 72) return 'La contraseña no puede exceder 72 caracteres.';
  return null;
}

// POST /api/empleados - Registrar empleado
router.post('/', validarNombreEmp, async (req, res) => {
  try {
    const { nombre, usuario, password, rol, estatus } = req.body;
    const error = validarEmpleado(req.body, { passwordRequerido: true });
    if (error) return res.status(400).json({ error });

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO Empleados (nombre, usuario, password_hash, rol, estatus) VALUES (?, ?, ?, ?, ?)',
      [nombre.trim(), usuario.trim().toLowerCase(), hash, rol, estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Registró empleado ${usuario} (${rol})`, 'EMPLEADOS');
    res.status(201).json({ mensaje: 'Empleado registrado correctamente.', id_empleado: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un empleado con ese nombre de usuario.' });
    }
    handleError(res, err);
  }
});

// PUT /api/empleados/:id - Actualizar empleado (password opcional)
router.put('/:id', validarNombreEmp, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { nombre, usuario, password, rol, estatus } = req.body;
    const error = validarEmpleado(req.body, { passwordRequerido: false });
    if (error) return res.status(400).json({ error });

    const [exist] = await pool.query('SELECT id_empleado FROM Empleados WHERE id_empleado = ?', [id]);
    if (exist.length === 0) return res.status(404).json({ error: 'Empleado no encontrado.' });

    // Evitar que el admin se bloquee a sí mismo
    if (id === req.user.id_empleado && (rol !== 'ADMIN' || (estatus && estatus !== 'ACTIVO'))) {
      return res.status(400).json({ error: 'No puedes quitarte el rol ADMIN ni desactivar tu propia cuenta.' });
    }

    const campos = ['nombre = ?', 'usuario = ?', 'rol = ?', 'estatus = ?'];
    const valores = [nombre.trim(), usuario.trim().toLowerCase(), rol, estatus || 'ACTIVO'];
    if (password) {
      campos.push('password_hash = ?');
      valores.push(await bcrypt.hash(password, 10));
    }
    valores.push(id);

    await pool.query(`UPDATE Empleados SET ${campos.join(', ')} WHERE id_empleado = ?`, valores);

    await registrarBitacora(
      req.user.id_empleado,
      `Actualizó empleado #${id} (${usuario})${password ? ' y su contraseña' : ''}`,
      'EMPLEADOS'
    );
    res.json({ mensaje: 'Empleado actualizado correctamente.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un empleado con ese nombre de usuario.' });
    }
    handleError(res, err);
  }
});

module.exports = router;
