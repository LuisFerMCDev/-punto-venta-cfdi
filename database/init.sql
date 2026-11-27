-- Base de Datos: Punto de Venta con Facturación CFDI 4.0 (XML)
-- Basado en el diagrama Entidad-Relación / Relacional del proyecto.
-- Para una base existente, aplica en orden los scripts de database/migraciones/.

SET NAMES utf8mb4; -- El cliente de MySQL en Docker usa latin1 por defecto: sin esto los acentos se corrompen
CREATE DATABASE IF NOT EXISTS punto_venta_cfdi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE punto_venta_cfdi;

-- =====================================================================
-- CATÁLOGOS SAT (servidor de validación)
-- =====================================================================

-- c_RegimenFiscal
CREATE TABLE Regimenes_Fiscales (
  id_regimen INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(150) NOT NULL,
  aplica_fisica BOOLEAN NOT NULL DEFAULT TRUE,
  aplica_moral BOOLEAN NOT NULL DEFAULT TRUE
);

-- c_UsoCFDI
CREATE TABLE Usos_CFDI (
  clave_sat VARCHAR(4) PRIMARY KEY,
  descripcion VARCHAR(150) NOT NULL,
  aplica_fisica BOOLEAN NOT NULL DEFAULT TRUE,
  aplica_moral BOOLEAN NOT NULL DEFAULT TRUE
);

-- c_ClaveUnidad
CREATE TABLE Unidades_Medida (
  id_unidad INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(50) NOT NULL,
  permite_fraccion BOOLEAN NOT NULL DEFAULT FALSE, -- KGM/LTR aceptan 1.5; H87 (pieza) no
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT chk_unidades_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'))
);

-- c_ClaveProdServ
CREATE TABLE Claves_Productos_SAT (
  clave_sat VARCHAR(20) PRIMARY KEY,
  descripcion VARCHAR(255) NOT NULL
);

-- c_FormaPago
CREATE TABLE Formas_Pago (
  id_forma_pago INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

-- c_MetodoPago (PUE / PPD)
CREATE TABLE Metodos_Pago (
  id_metodo_pago INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(3) NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

-- =====================================================================
-- APP PUNTO DE VENTA
-- =====================================================================

CREATE TABLE Clientes (
  id_cliente INT AUTO_INCREMENT PRIMARY KEY,
  nombre_razon_social VARCHAR(150) NOT NULL,
  -- Persona física: nombre separado para validar las iniciales del RFC (NULL en personas morales)
  nombre VARCHAR(60) NULL,
  apellido_paterno VARCHAR(60) NULL,
  apellido_materno VARCHAR(60) NULL,
  rfc VARCHAR(13) NOT NULL UNIQUE,
  regimen_fiscal_id INT NOT NULL,
  codigo_postal CHAR(5) NOT NULL,           -- DomicilioFiscalReceptor (CFDI 4.0)
  uso_cfdi VARCHAR(4) NOT NULL DEFAULT 'G03',
  email VARCHAR(100),
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT fk_clientes_regimen FOREIGN KEY (regimen_fiscal_id) REFERENCES Regimenes_Fiscales(id_regimen),
  CONSTRAINT fk_clientes_uso FOREIGN KEY (uso_cfdi) REFERENCES Usos_CFDI(clave_sat),
  CONSTRAINT chk_clientes_cp CHECK (codigo_postal REGEXP '^[0-9]{5}$'),
  CONSTRAINT chk_clientes_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'))
);

CREATE TABLE Categorias (
  id_categoria INT AUTO_INCREMENT PRIMARY KEY,
  nombre_categoria VARCHAR(100) NOT NULL UNIQUE,
  descripcion TEXT
);

CREATE TABLE Productos (
  id_producto INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat_id VARCHAR(20) NOT NULL,
  categoria_id INT NOT NULL,
  unidad_medida_id INT NOT NULL,
  nombre VARCHAR(150) NOT NULL,
  precio_venta DECIMAL(12,2) NOT NULL,      -- sin IVA
  tasa_iva DECIMAL(6,4) NOT NULL DEFAULT 0.1600,
  stock DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT fk_productos_clave_sat FOREIGN KEY (clave_sat_id) REFERENCES Claves_Productos_SAT(clave_sat),
  CONSTRAINT fk_productos_categoria FOREIGN KEY (categoria_id) REFERENCES Categorias(id_categoria),
  CONSTRAINT fk_productos_unidad FOREIGN KEY (unidad_medida_id) REFERENCES Unidades_Medida(id_unidad),
  CONSTRAINT chk_productos_precio CHECK (precio_venta > 0),
  CONSTRAINT chk_productos_stock CHECK (stock >= 0),
  CONSTRAINT chk_productos_iva CHECK (tasa_iva IN (0.0000, 0.1600)),
  CONSTRAINT chk_productos_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'))
);

CREATE TABLE Proveedores (
  id_proveedor INT AUTO_INCREMENT PRIMARY KEY,
  razon_social VARCHAR(150) NOT NULL,
  rfc VARCHAR(13) NOT NULL UNIQUE,
  telefono VARCHAR(20),
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT chk_proveedores_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'))
);

CREATE TABLE Proveedor_Productos (
  id_prov_prod INT AUTO_INCREMENT PRIMARY KEY,
  proveedor_id INT NOT NULL,
  producto_id INT NOT NULL,
  precio_compra DECIMAL(12,2) NOT NULL,
  codigo_proveedor VARCHAR(50),
  CONSTRAINT fk_provprod_proveedor FOREIGN KEY (proveedor_id) REFERENCES Proveedores(id_proveedor),
  CONSTRAINT fk_provprod_producto FOREIGN KEY (producto_id) REFERENCES Productos(id_producto),
  CONSTRAINT uq_provprod UNIQUE (proveedor_id, producto_id),
  CONSTRAINT chk_provprod_precio CHECK (precio_compra > 0)
);

CREATE TABLE Empleados (
  id_empleado INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  usuario VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  rol VARCHAR(50) NOT NULL,
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT chk_empleados_rol CHECK (rol IN ('ADMIN', 'CAJERO')),
  CONSTRAINT chk_empleados_estatus CHECK (estatus IN ('ACTIVO', 'INACTIVO'))
);

-- Entradas de inventario (compras a proveedor / ajustes)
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

CREATE TABLE Ventas (
  id_venta INT AUTO_INCREMENT PRIMARY KEY,
  folio VARCHAR(50) NOT NULL UNIQUE,
  cliente_id INT NOT NULL,
  empleado_id INT NOT NULL,
  metodo_pago_id INT NOT NULL DEFAULT 1,
  fecha_hora DATETIME NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  iva DECIMAL(12,2) NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  estatus VARCHAR(20) NOT NULL DEFAULT 'COMPLETADA',
  motivo_cancelacion VARCHAR(255) NULL,
  cancelada_por INT NULL,
  fecha_cancelacion DATETIME NULL,
  CONSTRAINT fk_ventas_cliente FOREIGN KEY (cliente_id) REFERENCES Clientes(id_cliente),
  CONSTRAINT fk_ventas_empleado FOREIGN KEY (empleado_id) REFERENCES Empleados(id_empleado),
  CONSTRAINT fk_ventas_metodo FOREIGN KEY (metodo_pago_id) REFERENCES Metodos_Pago(id_metodo_pago),
  CONSTRAINT fk_ventas_cancelada_por FOREIGN KEY (cancelada_por) REFERENCES Empleados(id_empleado),
  CONSTRAINT chk_ventas_estatus CHECK (estatus IN ('COMPLETADA', 'CANCELADA')),
  CONSTRAINT chk_ventas_montos CHECK (subtotal >= 0 AND iva >= 0 AND total >= 0)
);

CREATE TABLE Detalle_Ventas (
  id_detalle INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  precio_unitario DECIMAL(12,2) NOT NULL,
  importe DECIMAL(12,2) NOT NULL,
  tasa_iva DECIMAL(6,4) NOT NULL DEFAULT 0.1600,
  iva DECIMAL(12,2) NOT NULL DEFAULT 0.00,   -- IVA del renglón: la suma cuadra con Ventas.iva y con el XML
  CONSTRAINT fk_detventas_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_detventas_producto FOREIGN KEY (producto_id) REFERENCES Productos(id_producto),
  CONSTRAINT chk_detventas_cantidad CHECK (cantidad > 0)
);

CREATE TABLE Venta_Formas_Pago (
  id_venta_pago INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  forma_pago_id INT NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_ventapago_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_ventapago_forma FOREIGN KEY (forma_pago_id) REFERENCES Formas_Pago(id_forma_pago),
  CONSTRAINT chk_ventapago_monto CHECK (monto >= 0)
);

CREATE TABLE Bitacora (
  id_bitacora BIGINT AUTO_INCREMENT PRIMARY KEY,
  empleado_id INT NOT NULL,
  accion VARCHAR(255) NOT NULL,
  modulo VARCHAR(50) NOT NULL,
  fecha_hora TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bitacora_empleado FOREIGN KEY (empleado_id) REFERENCES Empleados(id_empleado)
);

CREATE TABLE Certificados_CSD (
  id_certificado INT AUTO_INCREMENT PRIMARY KEY,
  rfc_emisor VARCHAR(13) NOT NULL,
  no_serie VARCHAR(20) NOT NULL,
  ruta_cer TEXT NOT NULL,
  ruta_key TEXT NOT NULL,
  password_key_hash VARCHAR(255) NOT NULL,
  valido_desde DATETIME NOT NULL,
  valido_hasta DATETIME NOT NULL,
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO'
);

CREATE TABLE Comprobantes_Fiscales (
  id_fiscal INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL UNIQUE,
  certificado_id INT NOT NULL,
  uuid_folio_fiscal CHAR(36) NOT NULL,
  cadena_original TEXT NOT NULL,
  sello_emisor TEXT NOT NULL,
  sello_sat TEXT NOT NULL,
  no_certificado_sat VARCHAR(20) NOT NULL,
  fecha_timbrado DATETIME NOT NULL,
  rfc_prov_certif VARCHAR(13) NOT NULL,
  xml_timbrado LONGTEXT NOT NULL,
  estatus_fiscal VARCHAR(20) NOT NULL DEFAULT 'TIMBRADO',
  fecha_cancelacion DATETIME NULL,
  -- Envío por correo del PDF y XML
  estatus_envio VARCHAR(20) NULL,           -- ENVIADO | ERROR | NO_APLICA | SIN_CORREO
  correo_enviado_a VARCHAR(100) NULL,
  fecha_envio DATETIME NULL,
  error_envio VARCHAR(255) NULL,
  CONSTRAINT fk_comp_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_comp_certificado FOREIGN KEY (certificado_id) REFERENCES Certificados_CSD(id_certificado),
  CONSTRAINT chk_comp_estatus CHECK (estatus_fiscal IN ('TIMBRADO', 'CANCELADO'))
);

-- =====================================================================
-- DATOS INICIALES (CATÁLOGOS SAT Y DEMO)
-- =====================================================================

INSERT INTO Regimenes_Fiscales (clave_sat, descripcion, aplica_fisica, aplica_moral) VALUES
('601', 'General de Ley Personas Morales', FALSE, TRUE),
('605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios', TRUE, FALSE),
('612', 'Personas Físicas con Actividades Empresariales y Profesionales', TRUE, FALSE),
('616', 'Sin obligaciones fiscales', TRUE, FALSE),
('626', 'Régimen Simplificado de Confianza', TRUE, TRUE);

-- Subconjunto del catálogo c_UsoCFDI
INSERT INTO Usos_CFDI (clave_sat, descripcion, aplica_fisica, aplica_moral) VALUES
('G01', 'Adquisición de mercancías', TRUE, TRUE),
('G02', 'Devoluciones, descuentos o bonificaciones', TRUE, TRUE),
('G03', 'Gastos en general', TRUE, TRUE),
('I04', 'Equipo de cómputo y accesorios', TRUE, TRUE),
('D01', 'Honorarios médicos, dentales y gastos hospitalarios', TRUE, FALSE),
('S01', 'Sin efectos fiscales', TRUE, TRUE),
('CP01', 'Pagos', TRUE, TRUE);

INSERT INTO Unidades_Medida (clave_sat, descripcion, permite_fraccion) VALUES
('H87', 'Pieza', FALSE),
('KGM', 'Kilogramo', TRUE),
('LTR', 'Litro', TRUE),
('E48', 'Unidad de servicio', FALSE),
('XBX', 'Caja', FALSE);

INSERT INTO Formas_Pago (clave_sat, descripcion) VALUES
('01', 'Efectivo'),
('03', 'Transferencia electrónica de fondos'),
('04', 'Tarjeta de crédito'),
('28', 'Tarjeta de débito'),
('99', 'Por definir');

INSERT INTO Metodos_Pago (clave_sat, descripcion) VALUES
('PUE', 'Pago en una sola exhibición'),
('PPD', 'Pago en parcialidades o diferido');

-- Subconjunto del catálogo c_ClaveProdServ del SAT (el oficial tiene ~52,000 claves)
INSERT INTO Claves_Productos_SAT (clave_sat, descripcion) VALUES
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

INSERT INTO Categorias (nombre_categoria, descripcion) VALUES
('Electrónica', 'Equipos de cómputo, periféricos y accesorios'),
('Papelería', 'Artículos de oficina y papelería'),
('Abarrotes', 'Productos de consumo general'),
('Servicios', 'Servicios técnicos y soporte');

-- Empleados iniciales. El backend reemplaza este hash de ejemplo al arrancar
-- por admin123 / cajero123 (ver ensureDemoPasswords en backend/src/index.js).
INSERT INTO Empleados (nombre, usuario, password_hash, rol, estatus) VALUES
('Administrador General', 'admin', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'ADMIN', 'ACTIVO'),
('Luis Cajero', 'cajero1', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'CAJERO', 'ACTIVO');

-- RFC de ejemplo con dígito verificador correcto
INSERT INTO Clientes (nombre_razon_social, nombre, apellido_paterno, apellido_materno, rfc, regimen_fiscal_id, codigo_postal, uso_cfdi, email, estatus) VALUES
('PÚBLICO EN GENERAL', NULL, NULL, NULL, 'XAXX010101000', 4, '64000', 'S01', NULL, 'ACTIVO'),
('TECNOLOGÍA AVANZADA DEL NORTE SA DE CV', NULL, NULL, NULL, 'TAN200512AB4', 1, '64000', 'G03', 'facturacion@tanorte.mx', 'ACTIVO'),
-- Iniciales LOPF: si el primer nombre es María o José se usa el segundo (Fernanda)
('MARÍA FERNANDA LÓPEZ PÉREZ', 'MARÍA FERNANDA', 'LÓPEZ', 'PÉREZ', 'LOPF920415HD0', 3, '06600', 'G03', 'mflopez@correo.com', 'ACTIVO');

-- El agua purificada (alimento) lleva IVA tasa 0%
INSERT INTO Productos (clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, tasa_iva, stock, estatus) VALUES
('43211708', 1, 1, 'Mouse Inalámbrico Logitech M185', 289.00, 0.16, 35.00, 'ACTIVO'),
('43211706', 1, 1, 'Teclado Mecánico USB RGB', 799.00, 0.16, 18.00, 'ACTIVO'),
('14111507', 2, 5, 'Caja 5000 Hojas Papel Bond Carta', 650.00, 0.16, 24.00, 'ACTIVO'),
('44121701', 2, 1, 'Bolígrafo Punto Medio Negro (Paquete 12)', 85.00, 0.16, 60.00, 'ACTIVO'),
('50202301', 3, 1, 'Agua Purificada 1L', 18.00, 0.00, 120.00, 'ACTIVO'),
('81111812', 4, 4, 'Servicio de Mantenimiento Preventivo PC', 450.00, 0.16, 999.00, 'ACTIVO');

INSERT INTO Proveedores (razon_social, rfc, telefono, estatus) VALUES
('MAYORISTA TECH DE MÉXICO SA DE CV', 'MTM150320KL0', '5512345678', 'ACTIVO'),
('PAPELERA CENTRAL DEL SUR SA DE CV', 'PCS180711RT2', '5587654321', 'ACTIVO');

INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra, codigo_proveedor) VALUES
(1, 1, 195.00, 'LOG-M185'),
(1, 2, 540.00, 'TEC-RGB01'),
(2, 3, 480.00, 'PAP-5000'),
(2, 4, 52.00, 'BOL-12N');

INSERT INTO Certificados_CSD (rfc_emisor, no_serie, ruta_cer, ruta_key, password_key_hash, valido_desde, valido_hasta, estatus) VALUES
('EKU9003173C9', '30001000000500003416', '/certs/EKU9003173C9.cer', '/certs/EKU9003173C9.key', '$2a$10$demoHashCSDPassword1234567890', '2024-01-01 00:00:00', '2028-12-31 23:59:59', 'ACTIVO');
