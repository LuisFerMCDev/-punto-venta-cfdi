const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { analizarRFC, mensajeErrorRFC } = require('../utils/validators');

const router = express.Router();

// GET /api/clientes - Listar clientes con régimen fiscal
router.get('/', authenticateToken, async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, r.clave_sat AS regimen_clave_sat, r.descripcion AS regimen_descripcion
      FROM Clientes c
      JOIN Regimenes_Fiscales r ON c.regimen_fiscal_id = r.id_regimen
      ORDER BY c.id_cliente DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/clientes - Registrar cliente con validación estricta de RFC del SAT
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { nombre_razon_social, rfc, regimen_fiscal_id, email, estatus } = req.body;
    const analisisRfc = analizarRFC(rfc);
    const cleanRfc = analisisRfc.rfc;

    if (!analisisRfc.valido) {
      return res.status(400).json({ error: mensajeErrorRFC(analisisRfc), detalles: analisisRfc.errores });
    }

    if (!nombre_razon_social || !nombre_razon_social.trim()) {
      return res.status(400).json({ error: 'La razón social o nombre completo es obligatorio.' });
    }

    const [reg] = await pool.query('SELECT id_regimen FROM Regimenes_Fiscales WHERE id_regimen = ?', [regimen_fiscal_id]);
    if (reg.length === 0) {
      return res.status(400).json({ error: 'El régimen fiscal seleccionado no existe en el catálogo SAT.' });
    }

    const [result] = await pool.query(
      `INSERT INTO Clientes (nombre_razon_social, rfc, regimen_fiscal_id, email, estatus)
       VALUES (?, ?, ?, ?, ?)`,
      [nombre_razon_social.trim().toUpperCase(), cleanRfc, Number(regimen_fiscal_id), email || null, estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Registró cliente ${cleanRfc} - ${nombre_razon_social}`, 'CLIENTES');

    res.status(201).json({
      mensaje: 'Cliente validado y registrado exitosamente.',
      id_cliente: result.insertId,
      rfc: cleanRfc,
      nombre_razon_social: nombre_razon_social.trim().toUpperCase()
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un cliente con ese mismo RFC registrado.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/clientes/:id - Actualizar cliente
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre_razon_social, rfc, regimen_fiscal_id, email, estatus } = req.body;
    const analisisRfc = analizarRFC(rfc);
    const cleanRfc = analisisRfc.rfc;

    if (!analisisRfc.valido) {
      return res.status(400).json({ error: mensajeErrorRFC(analisisRfc), detalles: analisisRfc.errores });
    }

    await pool.query(
      `UPDATE Clientes
       SET nombre_razon_social = ?, rfc = ?, regimen_fiscal_id = ?, email = ?, estatus = ?
       WHERE id_cliente = ?`,
      [nombre_razon_social.trim().toUpperCase(), cleanRfc, regimen_fiscal_id, email || null, estatus || 'ACTIVO', id]
    );

    await registrarBitacora(req.user.id_empleado, `Actualizó cliente #${id}`, 'CLIENTES');
    res.json({ message: 'Cliente actualizado.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
