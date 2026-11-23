-- Base de Datos: Punto de Venta con Facturación CFDI (XML)
-- Basado en el diagrama Entidad-Relación / Relacional del proyecto

SET NAMES utf8mb4; -- El cliente de MySQL en Docker usa latin1 por defecto: sin esto los acentos se corrompen
CREATE DATABASE IF NOT EXISTS punto_venta_cfdi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE punto_venta_cfdi;

-- 1. Regimenes_Fiscales
CREATE TABLE Regimenes_Fiscales (
  id_regimen INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(150) NOT NULL
);

-- 2. Clientes
CREATE TABLE Clientes (
  id_cliente INT AUTO_INCREMENT PRIMARY KEY,
  nombre_razon_social VARCHAR(150) NOT NULL,
  rfc VARCHAR(13) NOT NULL UNIQUE,
  regimen_fiscal_id INT NOT NULL,
  email VARCHAR(100),
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT fk_clientes_regimen FOREIGN KEY (regimen_fiscal_id) REFERENCES Regimenes_Fiscales(id_regimen)
);

-- 3. Categorias
CREATE TABLE Categorias (
  id_categoria INT AUTO_INCREMENT PRIMARY KEY,
  nombre_categoria VARCHAR(100) NOT NULL,
  descripcion TEXT
);

-- 4. Unidades_Medida
CREATE TABLE Unidades_Medida (
  id_unidad INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(50) NOT NULL
);

-- 4b. Claves_Productos_SAT (catálogo c_ClaveProdServ para validar productos)
CREATE TABLE Claves_Productos_SAT (
  clave_sat VARCHAR(20) PRIMARY KEY,
  descripcion VARCHAR(255) NOT NULL
);

-- 5. Productos
CREATE TABLE Productos (
  id_producto INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat_id VARCHAR(20) NOT NULL,
  categoria_id INT NOT NULL,
  unidad_medida_id INT NOT NULL,
  nombre VARCHAR(150) NOT NULL,
  precio_venta DECIMAL(12,2) NOT NULL,
  stock DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  CONSTRAINT fk_productos_clave_sat FOREIGN KEY (clave_sat_id) REFERENCES Claves_Productos_SAT(clave_sat),
  CONSTRAINT fk_productos_categoria FOREIGN KEY (categoria_id) REFERENCES Categorias(id_categoria),
  CONSTRAINT fk_productos_unidad FOREIGN KEY (unidad_medida_id) REFERENCES Unidades_Medida(id_unidad)
);

-- 6. Proveedores
CREATE TABLE Proveedores (
  id_proveedor INT AUTO_INCREMENT PRIMARY KEY,
  razon_social VARCHAR(150) NOT NULL,
  rfc VARCHAR(13) NOT NULL UNIQUE,
  telefono VARCHAR(20),
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO'
);

-- 7. Proveedor_Productos
CREATE TABLE Proveedor_Productos (
  id_prov_prod INT AUTO_INCREMENT PRIMARY KEY,
  proveedor_id INT NOT NULL,
  producto_id INT NOT NULL,
  precio_compra DECIMAL(12,2) NOT NULL,
  codigo_proveedor VARCHAR(50),
  CONSTRAINT fk_provprod_proveedor FOREIGN KEY (proveedor_id) REFERENCES Proveedores(id_proveedor),
  CONSTRAINT fk_provprod_producto FOREIGN KEY (producto_id) REFERENCES Productos(id_producto)
);

-- 8. Empleados
CREATE TABLE Empleados (
  id_empleado INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  usuario VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  rol VARCHAR(50) NOT NULL,
  estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO'
);

-- 8b. Metodos_Pago (catálogo c_MetodoPago: PUE / PPD)
CREATE TABLE Metodos_Pago (
  id_metodo_pago INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(3) NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

-- 9. Ventas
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
  CONSTRAINT fk_ventas_cliente FOREIGN KEY (cliente_id) REFERENCES Clientes(id_cliente),
  CONSTRAINT fk_ventas_empleado FOREIGN KEY (empleado_id) REFERENCES Empleados(id_empleado),
  CONSTRAINT fk_ventas_metodo FOREIGN KEY (metodo_pago_id) REFERENCES Metodos_Pago(id_metodo_pago)
);

-- 10. Detalle_Ventas
CREATE TABLE Detalle_Ventas (
  id_detalle INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad DECIMAL(12,2) NOT NULL,
  precio_unitario DECIMAL(12,2) NOT NULL,
  importe DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_detventas_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_detventas_producto FOREIGN KEY (producto_id) REFERENCES Productos(id_producto)
);

-- 11. Formas_Pago
CREATE TABLE Formas_Pago (
  id_forma_pago INT AUTO_INCREMENT PRIMARY KEY,
  clave_sat VARCHAR(10) NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

-- 12. Venta_Formas_Pago
CREATE TABLE Venta_Formas_Pago (
  id_venta_pago INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  forma_pago_id INT NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_ventapago_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_ventapago_forma FOREIGN KEY (forma_pago_id) REFERENCES Formas_Pago(id_forma_pago)
);

-- 13. Bitacora
CREATE TABLE Bitacora (
  id_bitacora BIGINT AUTO_INCREMENT PRIMARY KEY,
  empleado_id INT NOT NULL,
  accion VARCHAR(100) NOT NULL,
  modulo VARCHAR(50) NOT NULL,
  fecha_hora TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bitacora_empleado FOREIGN KEY (empleado_id) REFERENCES Empleados(id_empleado)
);

-- 14. Certificados_CSD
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

-- 15. Comprobantes_Fiscales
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
  CONSTRAINT fk_comp_venta FOREIGN KEY (venta_id) REFERENCES Ventas(id_venta),
  CONSTRAINT fk_comp_certificado FOREIGN KEY (certificado_id) REFERENCES Certificados_CSD(id_certificado)
);

-- ==========================================
-- DATOS INICIALES (CATÁLOGOS SAT Y DEMO)
-- ==========================================

INSERT INTO Regimenes_Fiscales (clave_sat, descripcion) VALUES
('601', 'General de Ley Personas Morales'),
('605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios'),
('612', 'Personas Físicas con Actividades Empresariales y Profesionales'),
('616', 'Sin obligaciones fiscales'),
('626', 'Régimen Simplificado de Confianza');

INSERT INTO Unidades_Medida (clave_sat, descripcion) VALUES
('H87', 'Pieza'),
('KGM', 'Kilogramo'),
('LTR', 'Litro'),
('E48', 'Unidad de servicio'),
('XBX', 'Caja');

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

-- Empleados iniciales (password: admin123 y cajero123 con bcrypt)
INSERT INTO Empleados (nombre, usuario, password_hash, rol, estatus) VALUES
('Administrador General', 'admin', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'ADMIN', 'ACTIVO'),
('Luis Cajero', 'cajero1', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'CAJERO', 'ACTIVO');

INSERT INTO Clientes (nombre_razon_social, rfc, regimen_fiscal_id, email, estatus) VALUES
('PÚBLICO EN GENERAL', 'XAXX010101000', 4, 'ventas@tiendademo.mx', 'ACTIVO'),
('TECNOLOGÍA AVANZADA DEL NORTE SA DE CV', 'TAN200512AB3', 1, 'facturacion@tanorte.mx', 'ACTIVO'),
('MARÍA FERNANDA LÓPEZ PÉREZ', 'LOPM920415HDF', 3, 'mflopez@correo.com', 'ACTIVO');

INSERT INTO Productos (clave_sat_id, categoria_id, unidad_medida_id, nombre, precio_venta, stock, estatus) VALUES
('43211708', 1, 1, 'Mouse Inalámbrico Logitech M185', 289.00, 35.00, 'ACTIVO'),
('43211706', 1, 1, 'Teclado Mecánico USB RGB', 799.00, 18.00, 'ACTIVO'),
('14111507', 2, 5, 'Caja 5000 Hojas Papel Bond Carta', 650.00, 24.00, 'ACTIVO'),
('44121701', 2, 1, 'Bolígrafo Punto Medio Negro (Paquete 12)', 85.00, 60.00, 'ACTIVO'),
('50202301', 3, 1, 'Agua Purificada 1L', 18.00, 120.00, 'ACTIVO'),
('81111812', 4, 4, 'Servicio de Mantenimiento Preventivo PC', 450.00, 999.00, 'ACTIVO');

INSERT INTO Proveedores (razon_social, rfc, telefono, estatus) VALUES
('MAYORISTA TECH DE MÉXICO SA DE CV', 'MTM150320KL9', '5512345678', 'ACTIVO'),
('PAPELERA CENTRAL DEL SUR SA DE CV', 'PCS180711RT4', '5587654321', 'ACTIVO');

INSERT INTO Proveedor_Productos (proveedor_id, producto_id, precio_compra, codigo_proveedor) VALUES
(1, 1, 195.00, 'LOG-M185'),
(1, 2, 540.00, 'TEC-RGB01'),
(2, 3, 480.00, 'PAP-5000'),
(2, 4, 52.00, 'BOL-12N');

INSERT INTO Certificados_CSD (rfc_emisor, no_serie, ruta_cer, ruta_key, password_key_hash, valido_desde, valido_hasta, estatus) VALUES
('EKU9003173C9', '30001000000500003416', '/certs/EKU9003173C9.cer', '/certs/EKU9003173C9.key', '$2a$10$demoHashCSDPassword1234567890', '2024-01-01 00:00:00', '2028-12-31 23:59:59', 'ACTIVO');
