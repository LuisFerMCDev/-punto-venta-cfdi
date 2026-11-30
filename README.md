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
- **Buzón de correo de prueba (Mailpit):** http://localhost:8025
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
El inicio de sesión se bloquea 5 minutos tras 5 intentos fallidos (reiniciar el backend lo desbloquea: `docker restart pos_cfdi_backend`).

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

## Validaciones de captura
- **Nombres:** sin números ni caracteres especiales, con un solo espacio entre palabras. Se validan en el navegador y en un middleware del backend.
- **Personas físicas:** nombre, apellido paterno y apellido materno obligatorios; el RFC debe iniciar con las iniciales que corresponden al nombre.
- **Personas morales:** razón social obligatoria y sus iniciales deben corresponder al RFC.
- **Clientes:** RFC, régimen fiscal, código postal, uso de CFDI y correo electrónico obligatorios (Público en general no lleva correo).
- **Productos:** nombre sin caracteres especiales y clave SAT de exactamente 8 dígitos.
- **Proveedores y demás registros:** todos los campos del formulario son obligatorios (teléfono y código de proveedor incluidos).
- **Avisos del navegador:** los mensajes de campos obligatorios y formatos se muestran en español.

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
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/004_nombres_y_envio_correo.sql
docker exec -i pos_cfdi_mysql mysql -upos_user -ppos_pass123 --default-character-set=utf8mb4 punto_venta_cfdi < database/migraciones/005_limpieza_datos_invalidos.sql
```

- `002` corrige textos como `BolÃ­grafos` → `Bolígrafos`. Es seguro ejecutarla varias veces.
- `003` se ejecuta **una sola vez**. A los clientes existentes les asigna el CP `64000` de forma provisional: corrígelo en cada cliente.
- `004` agrega el nombre separado de personas físicas y el registro del envío por correo. Se ejecuta **una sola vez**.
- `005` desactiva registros de prueba con nombres inválidos (por ejemplo el cliente `9999…` y el producto `@@@@…`) y limpia el correo de Público en general. Se ejecuta **una sola vez**.

## Envío de la factura por correo

Al timbrar, el backend genera el PDF y envía **PDF + XML** al correo del cliente. A **Público en general** (`XAXX010101000`) no se envía a nadie. El resultado queda guardado en `Comprobantes_Fiscales` (`estatus_envio`, `correo_enviado_a`, `fecha_envio`, `error_envio`) y se puede reenviar desde **Ventas → Correo**.

**Buzón de prueba:** por defecto el backend envía a **Mailpit**, que se levanta con Docker. Los correos enviados (con su PDF y XML adjuntos) se ven en http://localhost:8025, sin configurar nada.

**Enviar a otro correo:** en **Ventas → Correo** se abre una ventana con el correo del cliente ya escrito; se puede cambiar por cualquier otro (por ejemplo, el del profesor) antes de enviar.

### Enviar a correos reales con Gmail
1. En tu cuenta de Google activa la **verificación en dos pasos**.
2. Crea una **contraseña de aplicación** en https://myaccount.google.com/apppasswords (16 letras).
3. En la carpeta del proyecto crea el archivo `.env` (puedes copiar `.env.example`) con:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=tu_correo@gmail.com
   SMTP_PASS=la_contraseña_de_aplicación_sin_espacios
   SMTP_FROM=tu_correo@gmail.com
   ```
4. Reinicia el backend: `docker compose up -d --build backend`.

Para volver al buzón de prueba, borra las líneas `SMTP_*` del `.env` y reinicia el backend.

Para otro servidor SMTP, usa sus datos:

```env
SMTP_HOST=smtp.tu-servidor.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=facturacion@tu-dominio.com
SMTP_PASS=tu-contraseña
SMTP_FROM=facturacion@tu-dominio.com
```

Si el servidor de correo falla, el timbrado se guarda igual y el envío queda marcado como `ERROR` con el motivo. El PDF y el XML se pueden descargar desde **Ventas** y reenviar con el botón **Correo**.

O recrea la base desde cero (borra los datos): `docker compose down -v && docker compose up -d --build`

## Capturas de pantalla
Con el stack levantado, `./scripts/capturas/capturas.sh` toma capturas de las pantallas principales (sin cobrar ni guardar nada) en `scripts/capturas/salida/`.
