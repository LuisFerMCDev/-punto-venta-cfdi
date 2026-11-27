-- Migración 004: nombre separado de personas físicas (validación de iniciales del RFC)
-- y registro del envío por correo del PDF/XML. Ejecutar UNA sola vez.
-- Uso: docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/004_nombres_y_envio_correo.sql
SET NAMES utf8mb4;
USE punto_venta_cfdi;

ALTER TABLE Clientes
  ADD COLUMN nombre VARCHAR(60) NULL AFTER nombre_razon_social,
  ADD COLUMN apellido_paterno VARCHAR(60) NULL AFTER nombre,
  ADD COLUMN apellido_materno VARCHAR(60) NULL AFTER apellido_paterno;

ALTER TABLE Comprobantes_Fiscales
  ADD COLUMN estatus_envio VARCHAR(20) NULL,
  ADD COLUMN correo_enviado_a VARCHAR(100) NULL,
  ADD COLUMN fecha_envio DATETIME NULL,
  ADD COLUMN error_envio VARCHAR(255) NULL;

-- Cliente de ejemplo con iniciales corregidas (María → se usa el segundo nombre: LOPF)
UPDATE Clientes
   SET nombre = 'MARÍA FERNANDA', apellido_paterno = 'LÓPEZ', apellido_materno = 'PÉREZ', rfc = 'LOPF920415HD0'
 WHERE rfc = 'LOPM920415HDF';
