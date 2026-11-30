const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'pos_user',
  password: process.env.DB_PASSWORD || 'pos_pass123',
  database: process.env.DB_NAME || 'punto_venta_cfdi',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
  // Todas las fechas se guardan en UTC. Sin esto, mysql2 las interpreta en la zona horaria de la
  // computadora donde corre el servidor (p. ej. México) y las ventas aparecían 6 horas adelante.
  timezone: 'Z',
  // MySQL 8 usa caching_sha2_password: con una base recién creada, mysql2 necesita pedir la llave
  // pública del servidor para el primer inicio de sesión. Sin esto el backend no conecta al arrancar.
  // (La conexión es dentro de la red privada de Docker / la misma computadora.)
  allowPublicKeyRetrieval: true
});

// La sesión de MySQL también en UTC (CURRENT_TIMESTAMP, NOW()), sin importar la zona del servidor de BD
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

async function waitForDatabase(retries = 20, delayMs = 3000) {
  for (let i = 1; i <= retries; i++) {
    try {
      const conn = await pool.getConnection();
      await conn.ping();
      conn.release();
      console.log('✅ Conexión a MySQL establecida correctamente.');
      return;
    } catch (err) {
      console.log(`⏳ Esperando a MySQL (intento ${i}/${retries}): ${err.message}`);
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }
  throw new Error('No se pudo conectar a MySQL después de varios intentos.');
}

module.exports = { pool, waitForDatabase };
