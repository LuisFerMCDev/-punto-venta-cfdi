#!/usr/bin/env bash
# Ejecuta las pruebas de la API contra una base TEMPORAL creada desde database/init.sql.
# Requiere que el stack esté levantado (docker compose up -d). No toca la base de desarrollo.
set -euo pipefail
cd "$(dirname "$0")/.."

DB=punto_venta_cfdi_test
ROOT_PW=${MYSQL_ROOT_PASSWORD:-root_password_123}
mysql_root() { docker exec -i pos_cfdi_mysql mysql -uroot -p"$ROOT_PW" --default-character-set=utf8mb4 "$@" 2>&1 | grep -v "Using a password" || true; }

echo "▶ Creando base temporal $DB…"
mysql_root -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $DB.* TO 'pos_user'@'%';"
sed "s/punto_venta_cfdi/$DB/g" database/init.sql | mysql_root

NET=$(docker inspect pos_cfdi_mysql -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}')
IMG=$(docker inspect pos_cfdi_backend -f '{{.Config.Image}}')

echo "▶ Ejecutando pruebas…"
set +e
docker run --rm --network "$NET" \
  -e DB_HOST=db -e DB_NAME=$DB -e DB_USER=pos_user -e DB_PASSWORD=pos_pass123 \
  -e JWT_SECRET=clave_de_pruebas -e PORT=4100 -e API=http://localhost:4100/api \
  -e TZ="${TZ_PRUEBAS:-UTC}" \
  -e SMTP_HOST=mail -e SMTP_PORT=1025 -e SMTP_FROM=pruebas@cajacfdi.local -e MAILPIT_API=http://mail:8025/api/v1 \
  -v "$PWD/backend/src:/app/src:ro" -v "$PWD/backend/tests:/app/tests:ro" \
  "$IMG" sh -c '
    node src/index.js > /tmp/server.log 2>&1 &
    for i in $(seq 1 30); do wget -qO- http://localhost:4100/api/health >/dev/null 2>&1 && break; sleep 1; done
    node --test tests/
    rc=$?
    if [ $rc -ne 0 ]; then echo "---- log del servidor ----"; tail -40 /tmp/server.log; fi
    exit $rc'
RC=$?
set -e

echo "▶ Eliminando base temporal…"
mysql_root -e "DROP DATABASE IF EXISTS $DB;"
exit $RC
