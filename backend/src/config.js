// Configuración del emisor del CFDI y de la zona horaria.
// Se puede sobreescribir con variables de entorno (ver .env.example).
const config = {
  emisor: {
    nombre: process.env.EMISOR_NOMBRE || 'EMPRESA DEMO POS SA DE CV',
    regimenFiscal: process.env.EMISOR_REGIMEN || '601',
    lugarExpedicion: process.env.EMISOR_CP || '64000'
  },
  // Zona horaria de la sucursal. México centro no tiene horario de verano desde 2022.
  timeZone: process.env.TZ_SUCURSAL || 'America/Mexico_City',
  utcOffset: process.env.UTC_OFFSET_SUCURSAL || '-06:00',
  jwtSecret: process.env.JWT_SECRET || null,
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@cajacfdi.local',
    // Buzón de prueba (Mailpit): permite mostrar el botón "Ver correo enviado"
    buzonPrueba: process.env.SMTP_HOST === 'mail' || process.env.SMTP_BUZON_PRUEBA === 'true'
  }
};

// Fecha local de la sucursal en formato CFDI: AAAA-MM-DDThh:mm:ss
function fechaLocalISO(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(date).map((x) => [x.type, x.value])
  );
  const hour = p.hour === '24' ? '00' : p.hour;
  return `${p.year}-${p.month}-${p.day}T${hour}:${p.minute}:${p.second}`;
}

module.exports = { config, fechaLocalISO };
