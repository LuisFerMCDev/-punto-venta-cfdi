@echo off
REM Crea (o vuelve a crear desde cero) la base de datos. BORRA los datos existentes.
cd /d "%~dp0..\.."
set /p MYSQLUSER=Usuario de MySQL [root]: 
if "%MYSQLUSER%"=="" set MYSQLUSER=root
echo.
echo Se BORRARA la base punto_venta_cfdi y se creara de nuevo con los datos de ejemplo.
pause
mysql -u %MYSQLUSER% -p --default-character-set=utf8mb4 -e "DROP DATABASE IF EXISTS punto_venta_cfdi; source database/init.sql;"
if errorlevel 1 (
  echo.
  echo Hubo un error. Si dice que "mysql" no se reconoce, usa MySQL Workbench: ver COMO_PROBAR_SIN_DOCKER.txt
) else (
  echo.
  echo Base de datos lista.
)
pause
