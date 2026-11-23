-- Migración 001: catálogos Claves_Productos_SAT y Metodos_Pago
-- Para bases creadas ANTES de este cambio (init.sql ya lo incluye en instalaciones nuevas).
-- Uso: docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 punto_venta_cfdi < database/migraciones/001_claves_sat_y_metodos_pago.sql
SET NAMES utf8mb4; -- El cliente de MySQL en Docker usa latin1 por defecto: sin esto los acentos se corrompen
USE punto_venta_cfdi;

CREATE TABLE IF NOT EXISTS Claves_Productos_SAT (
  clave_sat VARCHAR(20) PRIMARY KEY,
  descripcion VARCHAR(255) NOT NULL
);

INSERT IGNORE INTO Claves_Productos_SAT (clave_sat, descripcion) VALUES
('01010101', 'No existe en el catálogo'),
('14111507', 'Papel para impresora o fotocopiadora'),
('43201803', 'Unidades de disco duro'),
('43202005', 'Tarjetas de memoria flash'),
('43211503', 'Computadores notebook'),
('43211507', 'Computadores de escritorio'),
('43211706', 'Teclados'),
('43211708', 'Mouse o bola de seguimiento'),
('43211902', 'Paneles o monitores de pantalla de cristal líquido LCD'),
('43212105', 'Impresoras láser'),
('44121701', 'Bolígrafos'),
('44121708', 'Marcadores'),
('44122003', 'Carpetas'),
('50202301', 'Agua'),
('50202306', 'Refrescos'),
('81111812', 'Servicios de mantenimiento o soporte de hardware de computador'),
('84111506', 'Servicios de facturación');

-- Claves que ya usaban productos existentes y no están en el catálogo: se conservan para no romper la FK
INSERT IGNORE INTO Claves_Productos_SAT (clave_sat, descripcion)
SELECT DISTINCT clave_sat_id, 'Clave registrada antes del catálogo (verificar)' FROM Productos;

ALTER TABLE Productos
  ADD CONSTRAINT fk_productos_clave_sat FOREIGN KEY (clave_sat_id) REFERENCES Claves_Productos_SAT(clave_sat);

CREATE TABLE IF NOT EXISTS Metodos_Pago (
  id_metodo_pago INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(3) NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

INSERT IGNORE INTO Metodos_Pago (id_metodo_pago, clave_sat, descripcion) VALUES
(1, 'PUE', 'Pago en una sola exhibición'),
(2, 'PPD', 'Pago en parcialidades o diferido');

ALTER TABLE Ventas
  ADD COLUMN metodo_pago_id INT NOT NULL DEFAULT 1 AFTER empleado_id,
  ADD CONSTRAINT fk_ventas_metodo FOREIGN KEY (metodo_pago_id) REFERENCES Metodos_Pago(id_metodo_pago);

-- Ventas previas pagadas con forma 99 ("Por definir") eran PPD
UPDATE Ventas v
JOIN Venta_Formas_Pago vfp ON vfp.venta_id = v.id_venta
JOIN Formas_Pago fp ON fp.id_forma_pago = vfp.forma_pago_id
SET v.metodo_pago_id = 2
WHERE fp.clave_sat = '99';
