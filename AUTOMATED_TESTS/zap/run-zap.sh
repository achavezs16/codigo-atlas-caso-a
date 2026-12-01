#!/usr/bin/env bash
set -uo pipefail

ZAP_FRONTEND_URL="${ZAP_FRONTEND_URL:-http://atlas-web}"
ZAP_API_URL="${ZAP_API_URL:-http://atlas-api:4000}"
ZAP_REPORTS_DIR="${ZAP_REPORTS_DIR:-/zap/wrk/reports}"
ZAP_CONFIG_DIR="${ZAP_CONFIG_DIR:-/zap/wrk/config}"
ZAP_MODE="${ZAP_MODE:-baseline}" # baseline | full
ZAP_USER="${ZAP_USER:-admin}"
ZAP_PASS="${ZAP_PASS:-admin}"

mkdir -p "$ZAP_REPORTS_DIR"

echo "=========================================================="
echo "  ATLAS - ESCANEO DE SEGURIDAD DAST CON OWASP ZAP"
echo "=========================================================="
echo "[INFO] Frontend target : $ZAP_FRONTEND_URL"
echo "[INFO] API target      : $ZAP_API_URL"
echo "[INFO] Modo            : $ZAP_MODE"

wait_service() {
  local url="$1"
  local label="$2"
  local attempt=1
  local max=40
  while [ "$attempt" -le "$max" ]; do
    if python3 -c "import urllib.request; urllib.request.urlopen('$url', timeout=5)" >/dev/null 2>&1; then
      echo "[OK] $label disponible (intento $attempt/$max)"
      return 0
    fi
    sleep 3
    attempt=$((attempt + 1))
  done
  echo "[WARN] Timeout esperando $label ($url)"
  return 1
}

wait_service "${ZAP_API_URL}/" "Backend Atlas API"
wait_service "${ZAP_FRONTEND_URL}/" "Frontend Atlas Web"

# Preparar especificación OpenAPI apuntando al servicio accesible desde ZAP + rutas no documentadas
OPENAPI_TARGET="${ZAP_REPORTS_DIR}/.zap-openapi-target.json"
python3 "${ZAP_CONFIG_DIR}/prepare_openapi.py" "$OPENAPI_TARGET"

# Obtener JWT real para escaneo autenticado del API
JWT_TOKEN="$(python3 - <<PY
import json, urllib.request
req = urllib.request.Request(
    "${ZAP_API_URL}/autenticacion/login",
    data=json.dumps({"nombre_usuario": "${ZAP_USER}", "password": "${ZAP_PASS}"}).encode("utf-8"),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=20) as resp:
    body = json.loads(resp.read().decode("utf-8"))
print(body.get("token", ""))
PY
)"

if [ -n "$JWT_TOKEN" ]; then
  echo "[OK] Token JWT obtenido para escaneo autenticado"
else
  echo "[WARN] No se pudo obtener token JWT; el escaneo autenticado se omitirá"
fi

RULES_OPT=""
if [ -f "${ZAP_CONFIG_DIR}/rules.tsv" ]; then
  RULES_OPT="-c ${ZAP_CONFIG_DIR}/rules.tsv"
fi

# 1. Escaneo Frontend SPA (Baseline + AJAX Spider para React, o Full Scan)
echo ""
echo "[INFO] 1/3 Ejecutando OWASP ZAP sobre Frontend SPA ($ZAP_FRONTEND_URL)..."
set +e
if [ "$ZAP_MODE" = "full" ]; then
  zap-full-scan.py \
    -t "$ZAP_FRONTEND_URL" \
    -j -m 2 -T 5 \
    $RULES_OPT \
    -r "reports/zap-frontend-report.html" \
    -J "reports/zap-frontend-report.json" \
    -w "reports/zap-frontend-report.md" \
    -I
else
  zap-baseline.py \
    -t "$ZAP_FRONTEND_URL" \
    -j -m 2 -T 5 \
    $RULES_OPT \
    -r "reports/zap-frontend-report.html" \
    -J "reports/zap-frontend-report.json" \
    -w "reports/zap-frontend-report.md" \
    -I
fi
ZAP_FRONTEND_EXIT=$?
set -e

# 2. Escaneo API OpenAPI sin autenticación (detecta exposición sin token, CORS, fuga de errores)
echo ""
echo "[INFO] 2/3 Ejecutando OWASP ZAP API Scan (Sin Autenticación)..."
set +e
zap-api-scan.py \
  -t "$OPENAPI_TARGET" \
  -f openapi \
  -T 5 \
  $RULES_OPT \
  -r "reports/zap-api-unauth-report.html" \
  -J "reports/zap-api-unauth-report.json" \
  -w "reports/zap-api-unauth-report.md" \
  -I
ZAP_API_UNAUTH_EXIT=$?
set -e

# 3. Escaneo API OpenAPI autenticado con JWT vía --hook zap_auth_hook.py
echo ""
echo "[INFO] 3/3 Ejecutando OWASP ZAP API Scan (Autenticado JWT)..."
set +e
if [ -n "$JWT_TOKEN" ]; then
  ZAP_JWT_TOKEN="$JWT_TOKEN" zap-api-scan.py \
    -t "$OPENAPI_TARGET" \
    -f openapi \
    -T 5 \
    $RULES_OPT \
    --hook "${ZAP_CONFIG_DIR}/zap_auth_hook.py" \
    -r "reports/zap-api-auth-report.html" \
    -J "reports/zap-api-auth-report.json" \
    -w "reports/zap-api-auth-report.md" \
    -I
  ZAP_API_AUTH_EXIT=$?
else
  ZAP_API_AUTH_EXIT=1
fi
set -e

# Consolidar resumen JSON y Markdown
python3 "${ZAP_CONFIG_DIR}/parse_zap_reports.py"

cat <<EOF > "${ZAP_REPORTS_DIR}/zap-status.env"
ZAP_FRONTEND_EXIT=$ZAP_FRONTEND_EXIT
ZAP_API_UNAUTH_EXIT=$ZAP_API_UNAUTH_EXIT
ZAP_API_AUTH_EXIT=$ZAP_API_AUTH_EXIT
EOF

echo ""
echo "[INFO] Escaneo OWASP ZAP finalizado."
cat "${ZAP_REPORTS_DIR}/RESUMEN_ZAP.md" || true
