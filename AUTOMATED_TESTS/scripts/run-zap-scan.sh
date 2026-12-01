#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPORTS_DIR="${REPORTS_DIR:-$ROOT_DIR/AUTOMATED_TESTS/reports}"
mkdir -p "$REPORTS_DIR"

# Asegurar que el usuario zap (UID 1000) del contenedor pueda escribir reportes
chmod a+rwx "$REPORTS_DIR" 2>/dev/null || true

if docker compose version >/dev/null 2>&1; then
  COMPOSE_CMD="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE_CMD="docker-compose"
else
  echo "[ERROR] Docker Compose no está instalado o no está en el PATH."
  exit 1
fi

cd "$ROOT_DIR"
echo "[INFO] Ejecutando escaneo OWASP ZAP DAST en Docker (servicio atlas-zap)..."
$COMPOSE_CMD --profile zap up -d atlas-postgres atlas-backend atlas-frontend
$COMPOSE_CMD --profile zap run --rm atlas-zap
ZAP_EXIT=$?

echo "[INFO] Reportes OWASP ZAP disponibles en: $REPORTS_DIR"
exit "$ZAP_EXIT"
