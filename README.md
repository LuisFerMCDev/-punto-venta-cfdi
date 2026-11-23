# Sistema Punto de Venta (POS) con Facturación CFDI XML

Proyecto desarrollado con el stack:
- **Frontend:** React JS (Vite)
- **Backend:** Node.js + Express JS
- **Base de Datos:** MySQL 8.0 (17 tablas: las 15 del diagrama E-R + catálogos `Claves_Productos_SAT` y `Metodos_Pago`)
- **Facturación:** Generación y timbrado simulado de XML CFDI 4.0 con validación de catálogos SAT.

## Levantar el proyecto con Docker

```bash
cd ~/Proyectos/punto-venta-cfdi
docker compose up -d --build
```

- **Frontend (App POS):** http://localhost:5173
- **Backend API:** http://localhost:4000/api/health
- **MySQL:** `localhost:3307` (`pos_user` / `pos_pass123`, DB `punto_venta_cfdi`)

## Credenciales de prueba
- **Admin:** `admin` / `admin123`
- **Cajero:** `cajero1` / `cajero123`

## Catálogos SAT para validar (servidor)
| Catálogo | Tabla | Uso |
|---|---|---|
| c_ClaveProdServ | `Claves_Productos_SAT` | Un producto solo se registra si su clave existe (FK) |
| c_ClaveUnidad | `Unidades_Medida` | Unidad del producto |
| c_RegimenFiscal | `Regimenes_Fiscales` | Régimen del cliente (RFC) |
| c_FormaPago | `Formas_Pago` | Forma de pago de la venta |
| c_MetodoPago | `Metodos_Pago` | PUE / PPD. Regla SAT: PPD exige forma 99; PUE no la permite |

> `Claves_Productos_SAT` trae un subconjunto de ejemplo; el catálogo oficial del SAT tiene ~52,000 claves.

## Módulo de Empleados
Solo el rol **ADMIN** puede ver, registrar, editar, cambiar contraseña y activar/desactivar empleados (`/api/empleados`).
Un empleado INACTIVO no puede iniciar sesión.

## Actualizar una base de datos existente
Si tu volumen de MySQL se creó antes de estos cambios, aplica las migraciones en orden
(siempre con `--default-character-set=utf8mb4` para no corromper los acentos):

```bash
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/001_claves_sat_y_metodos_pago.sql
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/002_reparar_acentos.sql
```

`002_reparar_acentos.sql` corrige textos como `BolÃ­grafos` → `Bolígrafos` (datos cargados con el cliente en latin1). Es seguro ejecutarla varias veces.

O recrea la base desde cero (borra los datos): `docker compose down -v && docker compose up -d --build`
