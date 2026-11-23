const express = require('express');
const { pool } = require('../config/db');
const { authenticateToken, registrarBitacora } = require('../middleware/auth');
const { validarRFC } = require('../utils/validators');

const router = express.Router();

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

router.post('/', authenticateToken, async (req, res) => {
  try {
    const { nombre_razon_social, rfc, regimen_fiscal_id, email, estatus } = req.body;
    const cleanRfc = (rfc || '').trim().toUpperCase();

    if (!validarRFC(cleanRfc)) {
      return res.status(400).json({ error: 'RFC inválido. Debe cumplir con el formato SAT (12 o 13 caracteres).' });
    }
    if (!nombre_razon_social || !regimen_fiscal_id) {
      return res.status(400).json({ error: 'Razón social y régimen fiscal son obligatorios.' });
    }

    const [reg] = await pool.query('SELECT id_regimen FROM Regimenes_Fiscales WHERE id_regimen = ?', [regimen_fiscal_id]);
    if (reg.length === 0) {
      return res.status(400).json({ error: 'Régimen fiscal SAT inválido.' });
    }

    const [result] = await pool.query(
      `INSERT INTO Clientes (nombre_razon_social, rfc, regimen_fiscal_id, email, estatus)
       VALUES (?, ?, ?, ?, ?)`,
      [nombre_razon_social.trim().toUpperCase(), cleanRfc, regimen_fiscal_id, email || null, estatus || 'ACTIVO']
    );

    await registrarBitacora(req.user.id_empleado, `Registró cliente ${cleanRfc}`, 'CLIENTES');
    res.status(201).json({ id_cliente: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un cliente registrado con ese RFC.' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre_razon_social, rfc, regimen_fiscal_id, email, estatus } = req.body;
    const cleanRfc = (rfc || '').trim().toUpperCase();

    if (!validarRFC(cleanRfc)) {
      return res.status(400).json({ error: 'RFC inválido.' });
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
