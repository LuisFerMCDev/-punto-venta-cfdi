require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { pool, waitForDatabase } = require('./config/db');

const authRoutes = require('./routes/auth');
const datosRoutes = require('./routes/datos');
const catalogosRoutes = require('./routes/catalogos');
const productosRoutes = require('./routes/productos');
const clientesRoutes = require('./routes/clientes');
const proveedoresRoutes = require('./routes/proveedores');
const ventasRoutes = require('./routes/ventas');
const bitacoraRoutes = require('./routes/bitacora');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'punto-venta-cfdi-backend' });
});

app.use('/api/auth', authRoutes);
app.use('/api/datos', datosRoutes);
app.use('/api/catalogos', catalogosRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/clientes', clientesRoutes);
app.use('/api/proveedores', proveedoresRoutes);
app.use('/api/ventas', ventasRoutes);
app.use('/api/bitacora', bitacoraRoutes);

async function ensureDemoPasswords() {
  const adminHash = await bcrypt.hash('admin123', 10);
  const cajeroHash = await bcrypt.hash('cajero123', 10);
  await pool.query('UPDATE Empleados SET password_hash = ? WHERE usuario = "admin"', [adminHash]);
  await pool.query('UPDATE Empleados SET password_hash = ? WHERE usuario = "cajero1"', [cajeroHash]);
}

async function start() {
  await waitForDatabase();
  await ensureDemoPasswords();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Backend POS-CFDI escuchando en http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('❌ Error fatal al iniciar el backend:', err);
  process.exit(1);
});
