#!/usr/bin/env bash
# Toma capturas de la app (no cobra ni guarda nada). Requiere el stack levantado.
# Uso: ./scripts/capturas/capturas.sh            -> todas
#      SOLO=03-ventas,05 ./scripts/capturas/capturas.sh  -> solo las que empiecen así
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DIR/salida"
docker image inspect pos-shooter >/dev/null 2>&1 || docker build -q -t pos-shooter "$DIR"
docker run --rm --network host -e ONLY="${SOLO:-}" \
  -v "$DIR/salida:/out" -v "$DIR/capturas.mjs:/s/capturas.mjs:ro" pos-shooter node capturas.mjs
echo "Capturas en $DIR/salida"
