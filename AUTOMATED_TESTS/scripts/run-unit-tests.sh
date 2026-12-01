
#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

log_info "=== PRUEBAS UNITARIAS BACKEND (Jest: PU-01 a PU-06) ==="

cd "$WORKSPACE_DIR/BACKEND" || exit 3

rm -rf "$WORKSPACE_DIR/BACKEND/coverage"
rm -rf "$REPORTS_DIR/coverage-backend"

npm run test:coverage -- --runInBand \
  2>&1 | tee "$REPORTS_DIR/unit-backend.log"

BACKEND_EXIT=${PIPESTATUS[0]}

if [ -d "$WORKSPACE_DIR/BACKEND/coverage" ]; then
  cp -r "$WORKSPACE_DIR/BACKEND/coverage" \
    "$REPORTS_DIR/coverage-backend"
fi

log_info "=== PRUEBAS UNITARIAS FRONTEND (Vitest: PU-07 a PU-12) ==="

cd "$WORKSPACE_DIR/FRONTEND" || exit 3

rm -rf "$WORKSPACE_DIR/FRONTEND/coverage"
rm -rf "$REPORTS_DIR/coverage-frontend"

npm run test:coverage -- --coverage.reportOnFailure \
  2>&1 | tee "$REPORTS_DIR/unit-frontend.log"

FRONTEND_EXIT=${PIPESTATUS[0]}

if [ -d "$WORKSPACE_DIR/FRONTEND/coverage" ]; then
  cp -r "$WORKSPACE_DIR/FRONTEND/coverage" \
    "$REPORTS_DIR/coverage-frontend"
fi

cat <<EOF > "$REPORTS_DIR/unit-status.env"
BACKEND_UNIT_EXIT=$BACKEND_EXIT
FRONTEND_UNIT_EXIT=$FRONTEND_EXIT
EOF

log_info "Resumen Unitarias -> Backend: $BACKEND_EXIT | Frontend: $FRONTEND_EXIT"

if [ "$BACKEND_EXIT" -ne 0 ] || [ "$FRONTEND_EXIT" -ne 0 ]; then
  log_warn "Una o más suites unitarias finalizaron con errores o pruebas fallidas."
  exit 1
fi

log_ok "Todas las pruebas unitarias fueron aprobadas."
exit 0
