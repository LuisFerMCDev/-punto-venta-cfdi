require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { pool, waitForDatabase } = require('./config/db');
const { config } = require('./config');

const authRoutes = require('./routes/auth');
const datosRoutes = require('./routes/datos');
const catalogosRoutes = require('./routes/catalogos');
const productosRoutes = require('./routes/productos');
const clientesRoutes = require('./routes/clientes');
const proveedoresRoutes = require('./routes/proveedores');
const ventasRoutes = require('./routes/ventas');
const bitacoraRoutes = require('./routes/bitacora');
const empleadosRoutes = require('./routes/empleados');
const reportesRoutes = require('./routes/reportes');

const app = express();
const PORT = process.env.PORT || 4000;

app.disable('x-powered-by');
// El frontend llama a la API por el proxy de Vite (mismo origen); CORS solo permite los orígenes configurados
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: '200kb' }));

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
app.use('/api/empleados', empleadosRoutes);
app.use('/api/reportes', reportesRoutes);

// Rutas inexistentes y errores: siempre JSON (nunca la página HTML de Express)
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.originalUrl}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'La petición es demasiado grande.' });
  }
  console.error('[ERROR]', err);
  res.status(500).json({ error: 'Error interno del servidor. Intenta de nuevo.' });
});

// Hash de ejemplo de init.sql: solo se reemplaza mientras siga sin cambiar,
// para no pisar contraseñas que se modifiquen desde el módulo de Empleados.
const SEED_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

async function ensureDemoPasswords() {
  const demos = [['admin', 'admin123'], ['cajero1', 'cajero123']];
  for (const [usuario, password] of demos) {
    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      'UPDATE Empleados SET password_hash = ? WHERE usuario = ? AND password_hash = ?',
      [hash, usuario, SEED_HASH]
    );
  }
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
