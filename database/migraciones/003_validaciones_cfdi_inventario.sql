-- Migración 003: reglas de integridad, datos CFDI 4.0 del cliente, IVA por producto/renglón,
-- cancelación de ventas y entradas de inventario.
-- Ejecutar UNA sola vez sobre bases creadas antes de este cambio (init.sql ya lo incluye).
-- Uso: docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/003_validaciones_cfdi_inventario.sql
SET NAMES utf8mb4;
USE punto_venta_cfdi;

-- ---------- Catálogos ----------
ALTER TABLE Regimenes_Fiscales
  ADD COLUMN aplica_fisica BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN aplica_moral BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE Regimenes_Fiscales SET aplica_fisica = FALSE, aplica_moral = TRUE WHERE clave_sat = '601';
UPDATE Regimenes_Fiscales SET aplica_fisica = TRUE, aplica_moral = FALSE WHERE clave_sat IN ('605', '612', '616');

CREATE TABLE Usos_CFDI (
  clave_sat VARCHAR(4) PRIMARY KEY,
  descripcion VARCHAR(150) NOT NULL,
  aplica_fisica BOOLEAN NOT NULL DEFAULT TRUE,
  aplica_moral BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO Usos_CFDI (clave_sat, descripcion, aplica_fisica, aplica_moral) VALUES
('G01', 'Adquisición de mercancías', TRUE, TRUE),
('G02', 'Devoluciones, descuentos o bonificaciones', TRUE, TRUE),
('G03', 'Gastos en general', TRUE, TRUE),
('I04', 'Equipo de cómputo y accesorios', TRUE, TRUE),
('D01', 'Honorarios médicos, dentales y gastos hospitalarios', TRUE, FALSE),
('S01', 'Sin efectos fiscales', TRUE, TRUE),
('CP01', 'Pagos', TRUE, TRUE);

ALTER TABLE Unidades_Medida
  ADD COLUMN permite_fraccion BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  ADD CONSTRAINT chk_unidades_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'));
UPDATE Unidades_Medida SET permite_fraccion = TRUE WHERE clave_sat IN ('KGM', 'LTR');

ALTER TABLE Categorias ADD CONSTRAINT uq_categorias_nombre UNIQUE (nombre_categoria);

-- ---------- Clientes: datos obligatorios del receptor en CFDI 4.0 ----------
-- A los clientes existentes se les asigna el CP 64000 (lugar de expedición) como valor provisional.
ALTER TABLE Clientes
  ADD COLUMN codigo_postal CHAR(5) NOT NULL DEFAULT '64000' AFTER regimen_fiscal_id,
  ADD COLUMN uso_cfdi VARCHAR(4) NOT NULL DEFAULT 'G03' AFTER codigo_postal;
ALTER TABLE Clientes ALTER COLUMN codigo_postal DROP DEFAULT;
UPDATE Clientes SET uso_cfdi = 'S01' WHERE rfc IN ('XAXX010101000', 'XEXX010101000');
UPDATE Clientes SET estatus = 'ACTIVO' WHERE estatus NOT IN ('ACTIVO', 'INACTIVO');
ALTER TABLE Clientes
  ADD CONSTRAINT fk_clientes_uso FOREIGN KEY (uso_cfdi) REFERENCES Usos_CFDI(clave_sat),
  ADD CONSTRAINT chk_clientes_cp CHECK (codigo_postal REGEXP '^[0-9]{5}$'),
  ADD CONSTRAINT chk_clientes_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'));

-- ---------- Productos ----------
ALTER TABLE Productos ADD COLUMN tasa_iva DECIMAL(6,4) NOT NULL DEFAULT 0.1600 AFTER precio_venta;
UPDATE Productos SET tasa_iva = 0 WHERE clave_sat_id = '50202301'; -- agua: alimento, tasa 0%
UPDATE Productos SET estatus = 'ACTIVO' WHERE estatus NOT IN ('ACTIVO', 'INACTIVO');
ALTER TABLE Productos
  ADD CONSTRAINT chk_productos_precio CHECK (precio_venta > 0),
  ADD CONSTRAINT chk_productos_stock CHECK (stock >= 0),
  ADD CONSTRAINT chk_productos_iva CHECK (tasa_iva IN (0.0000, 0.1600)),
  ADD CONSTRAINT chk_productos_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'));

-- ---------- Proveedores ----------
ALTER TABLE Proveedores ADD CONSTRAINT chk_proveedores_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'));
ALTER TABLE Proveedor_Productos
  ADD CONSTRAINT uq_provprod UNIQUE (proveedor_id, producto_id),
  ADD CONSTRAINT chk_provprod_precio CHECK (precio_compra > 0);

-- ---------- Empleados ----------
ALTER TABLE Empleados
  ADD CONSTRAINT chk_empleados_rol CHECK (rol IN ('ADMIN', 'CAJERO')),
  ADD CONSTRAINT chk_empleados_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'));

-- ---------- Entradas de inventario ----------
CREATE TABLE Entradas_Inventario (
  id_entrada INT AUTO_INCREMENT PRIMARY KEY,
  producto_id INT NOT NULL,
  proveedor_id INT NULL,
  empleado_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  costo_unitario DECIMAL(12,2) NULL,
  nota VARCHAR(255),
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_entrada_producto FOREIGN KEY (producto_id) REFERENCES Productos(id_producto),
  CONSTRAINT fk_entrada_proveedor FOREIGN KEY (proveedor_id) REFERENCES Proveedores(id_proveedor),
  CONSTRAINT fk_entrada_empleado FOREIGN KEY (empleado_id) REFERENCES Empleados(id_empleado),
  CONSTRAINT chk_entrada_cantidad CHECK (cantidad > 0),
  CONSTRAINT chk_entrada_costo CHECK (costo_unitario IS NULL OR costo_unitario > 0)
);

-- ---------- Ventas ----------
ALTER TABLE Ventas
  ADD COLUMN motivo_cancelacion VARCHAR(255) NULL,
  ADD COLUMN cancelada_por INT NULL,
  ADD COLUMN fecha_cancelacion DATETIME NULL,
  ADD CONSTRAINT fk_ventas_cancelada_por FOREIGN KEY (cancelada_por) REFERENCES Empleados(id_empleado),
  ADD CONSTRAINT chk_ventas_estatus CHECK (estatus IN ('COMPLETADA', 'CANCELADA')),
  ADD CONSTRAINT chk_ventas_montos CHECK (subtotal >= 0 AND iva >= 0 AND total >= 0);

-- IVA por renglón; las ventas anteriores se calcularon todas al 16%
ALTER TABLE Detalle_Ventas
  ADD COLUMN tasa_iva DECIMAL(6,4) NOT NULL DEFAULT 0.1600,
  ADD COLUMN iva DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  ADD CONSTRAINT chk_detventas_cantidad CHECK (cantidad > 0);
UPDATE Detalle_Ventas SET iva = ROUND(importe * 0.16, 2);

ALTER TABLE Venta_Formas_Pago ADD CONSTRAINT chk_ventapago_monto CHECK (monto >= 0);

ALTER TABLE Bitacora MODIFY accion VARCHAR(255) NOT NULL;

ALTER TABLE Comprobantes_Fiscales
  ADD COLUMN fecha_cancelacion DATETIME NULL,
  ADD CONSTRAINT chk_comp_estatus CHECK (estatus_fiscal IN ('TIMBRADO', 'CANCELADO'));
