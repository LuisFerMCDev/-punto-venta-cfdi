-- Migración 005: limpieza de datos de prueba que no cumplen las validaciones nuevas.
-- Ejecutar UNA sola vez sobre la base de desarrollo existente (init.sql ya nace limpio).
-- Uso: docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/005_limpieza_datos_invalidos.sql
SET NAMES utf8mb4;
USE punto_venta_cfdi;

-- Cliente de prueba con nombre numérico e iniciales que no corresponden.
-- Se desactiva para conservar su historial de ventas, pero ya no aparece en la caja.
UPDATE Clientes
   SET estatus = 'INACTIVO'
 WHERE rfc = 'ABCD090909090'
    OR nombre_razon_social REGEXP '^[0-9]+$';

-- Cliente 4: las iniciales del RFC (PJCH) no corresponden al nombre
-- (PAOLA CAMPOS HERNANDEZ → CAHP). No se inventa un RFC: se desactiva y conserva su historial.
UPDATE Clientes
   SET estatus = 'INACTIVO'
 WHERE rfc = 'PJCH112603128';

-- Producto y proveedor de prueba con nombres sin letras.
UPDATE Productos
   SET estatus = 'INACTIVO'
 WHERE nombre REGEXP '^[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$';

UPDATE Proveedores
   SET estatus = 'INACTIVO'
 WHERE razon_social REGEXP '^[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$';

-- Público en general no recibe correo: se limpia el correo que hubiera quedado guardado.
UPDATE Clientes
   SET email = NULL
 WHERE rfc = 'XAXX010101000';
