@echo off
REM Arranca backend y frontend en dos ventanas (Windows, sin Docker).
cd /d "%~dp0..\.."
if not exist "backend\.env" (
  echo Falta backend\.env  -- copia backend\.env.ejemplo-sin-docker como backend\.env y pon tu contrasena de MySQL.
  pause
  exit /b 1
)
start "Caja CFDI - Backend" cmd /k "cd backend && npm install && npm start"
start "Caja CFDI - Frontend" cmd /k "cd frontend && npm install && npm run dev"
echo.
echo Espera a que ambas ventanas digan que estan listas y abre http://localhost:5173
timeout /t 15 >nul
start http://localhost:5173
