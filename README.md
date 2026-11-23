# Sistema Punto de Venta (POS) con Facturación CFDI XML

Proyecto desarrollado con el stack:
- **Frontend:** React JS (Vite)
- **Backend:** Node.js + Express JS
- **Base de Datos:** MySQL 8.0 — 19 tablas: las 15 del diagrama E-R más `Claves_Productos_SAT`, `Metodos_Pago`, `Usos_CFDI` y `Entradas_Inventario`
- **Facturación:** generación de XML CFDI 4.0 con **timbrado simulado** (los sellos son hashes, no firmas con un CSD real) y validación contra catálogos SAT.

## Levantar el proyecto con Docker

```bash
cd ~/Proyectos/punto-venta-cfdi
cp .env.example .env        # opcional: define JWT_SECRET y los datos del emisor
docker compose up -d --build
```

- **Frontend (App POS):** http://localhost:5173
- **Backend API:** http://localhost:4000/api/health
- **MySQL:** `localhost:3307` (`pos_user` / `pos_pass123`, DB `punto_venta_cfdi`)

## Credenciales de prueba
- **Admin:** `admin` / `admin123`
- **Cajero:** `cajero1` / `cajero123`

## Permisos por rol

| Acción | Cajero | Admin |
|---|:-:|:-:|
| Vender, timbrar CFDI, consultar ventas | ✅ | ✅ |
| Consultar productos y catálogos | ✅ | ✅ |
| Registrar clientes | ✅ | ✅ |
| Corte de caja | Solo sus ventas | Todas |
| Editar clientes | — | ✅ |
| Alta/edición de productos, precios y entradas de inventario | — | ✅ |
| Proveedores y precios de compra | — | ✅ |
| Cancelar ventas | — | ✅ |
| Unidades de medida y categorías | — | ✅ |
| Empleados y bitácora | — | ✅ |

El rol y el estatus se verifican en **cada petición**: si un empleado se desactiva, pierde el acceso de inmediato.
El inicio de sesión se bloquea 15 minutos tras 5 intentos fallidos.

## Catálogos SAT para validar (servidor)
| Catálogo | Tabla | Uso |
|---|---|---|
| c_ClaveProdServ | `Claves_Productos_SAT` | Un producto solo se registra si su clave existe (FK) |
| c_ClaveUnidad | `Unidades_Medida` | Unidad del producto; define si la cantidad admite decimales (kg, litro) o no (pieza) |
| c_RegimenFiscal | `Regimenes_Fiscales` | Régimen del cliente; debe corresponder a persona física o moral según su RFC |
| c_UsoCFDI | `Usos_CFDI` | Uso del CFDI del cliente; también se valida contra el tipo de RFC |
| c_FormaPago | `Formas_Pago` | Forma de pago de la venta |
| c_MetodoPago | `Metodos_Pago` | PUE / PPD. Regla SAT: PPD exige forma 99; PUE no la permite |

> `Claves_Productos_SAT` y `Usos_CFDI` traen un subconjunto de ejemplo del catálogo oficial.

## Reglas del CFDI 4.0 que aplica el sistema
- **RFC:** se valida la estructura completa (iniciales, fecha AAMMDD real, homoclave). El dígito verificador se informa como advertencia. No se consulta al SAT si el RFC existe.
- **Receptor:** cada cliente tiene código postal fiscal y uso de CFDI. Para *Público en general* (`XAXX010101000`) se usa régimen 616, uso S01, el CP del lugar de expedición y el nodo `InformacionGlobal`.
- **IVA:** cada producto es tasa 16% o 0%; el impuesto se calcula por renglón y la suma cuadra con el total del comprobante.
- **Fecha:** en hora local de la sucursal (`TZ_SUCURSAL`), no en UTC.
- **Cancelación:** una venta cancelada regresa su stock y su CFDI queda como CANCELADO (simulado, no se envía al SAT).

## Pruebas automatizadas
Con el stack levantado:

```bash
./scripts/test.sh
```

Crea una base **temporal** (`punto_venta_cfdi_test`) desde `database/init.sql`, levanta un backend aparte contra ella, ejecuta las pruebas de `backend/tests/` y la elimina al terminar. No modifica la base de desarrollo.

## Actualizar una base de datos existente
Si tu volumen de MySQL se creó antes de estos cambios, aplica las migraciones que falten, en orden
(siempre con `--default-character-set=utf8mb4` para no corromper los acentos):

```bash
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/001_claves_sat_y_metodos_pago.sql
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/002_reparar_acentos.sql
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/003_validaciones_cfdi_inventario.sql
```

- `002` corrige textos como `BolÃ­grafos` → `Bolígrafos`. Es seguro ejecutarla varias veces.
- `003` se ejecuta **una sola vez**. A los clientes existentes les asigna el CP `64000` de forma provisional: corrígelo en cada cliente.

O recrea la base desde cero (borra los datos): `docker compose down -v && docker compose up -d --build`
