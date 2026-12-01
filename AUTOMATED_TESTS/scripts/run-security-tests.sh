#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

log_info "=== PRUEBAS DE SEGURIDAD AUTOMATIZADAS (PS-01 a PS-13) ==="
cd "$WORKSPACE_DIR/AUTOMATED_TESTS"
set +e
npx jest --config jest.security.config.js --json --outputFile="$REPORTS_DIR/security-jest-results.json" 2>&1 | tee "$REPORTS_DIR/security-tests.log"
SEC_EXIT=${PIPESTATUS[0]}
set -e

log_info "=== AUDITORIA SCA DE DEPENDENCIAS (npm audit) ==="
cd "$WORKSPACE_DIR/BACKEND"
set +e
npm audit --json > "$REPORTS_DIR/npm-audit-backend.json" 2>&1
AUDIT_BACK_EXIT=$?
set -e

cd "$WORKSPACE_DIR/FRONTEND"
set +e
npm audit --json > "$REPORTS_DIR/npm-audit-frontend.json" 2>&1
AUDIT_FRONT_EXIT=$?

log_info "=== ANALISIS ESTATICO FRONTEND (ESLint) ==="
npm run lint 2>&1 | tee "$REPORTS_DIR/eslint-frontend.log"
ESLINT_EXIT=${PIPESTATUS[0]}
set -e

cat <<EOF > "$REPORTS_DIR/security-status.env"
SECURITY_JEST_EXIT=$SEC_EXIT
AUDIT_BACKEND_EXIT=$AUDIT_BACK_EXIT
AUDIT_FRONTEND_EXIT=$AUDIT_FRONT_EXIT
ESLINT_EXIT=$ESLINT_EXIT
EOF

log_info "Evidencia de seguridad guardada en $REPORTS_DIR"
