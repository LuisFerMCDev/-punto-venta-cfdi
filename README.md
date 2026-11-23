# Sistema Punto de Venta (POS) con Facturación CFDI XML

Proyecto desarrollado con el stack:
- **Frontend:** React JS (Vite)
- **Backend:** Node.js + Express JS
- **Base de Datos:** MySQL 8.0 (15 tablas según diagrama Entidad-Relación)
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
