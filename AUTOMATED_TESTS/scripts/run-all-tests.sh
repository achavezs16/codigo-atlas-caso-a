#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

log_info "=========================================================="
log_info "  EJECUCION COMPLETA DE PRUEBAS ATLAS (DOCKER SUITE)"
log_info "=========================================================="

bash "$SCRIPT_DIR/run-unit-tests.sh"
bash "$SCRIPT_DIR/run-security-tests.sh"
bash "$SCRIPT_DIR/run-e2e-scraper.sh"

# Cargar estados si existen
[ -f "$REPORTS_DIR/unit-status.env" ] && source "$REPORTS_DIR/unit-status.env"
[ -f "$REPORTS_DIR/security-status.env" ] && source "$REPORTS_DIR/security-status.env"
[ -f "$REPORTS_DIR/e2e-status.env" ] && source "$REPORTS_DIR/e2e-status.env"
[ -f "$REPORTS_DIR/zap-status.env" ] && source "$REPORTS_DIR/zap-status.env"

cat <<EOF > "$REPORTS_DIR/RESUMEN_EJECUCION.md"
# Resumen de Ejecución Automatizada - Sistema Atlas

Fecha UTC: $(date -u +"%Y-%m-%d %H:%M:%S UTC")

| Suite | Código de salida | Evidencia generada |
| :--- | :---: | :--- |
| Pruebas Unitarias Backend (PU-01..PU-06) | ${BACKEND_UNIT_EXIT:-N/A} | \`unit-backend.log\`, \`coverage-backend/\` |
| Pruebas Unitarias Frontend (PU-07..PU-12) | ${FRONTEND_UNIT_EXIT:-N/A} | \`unit-frontend.log\`, \`coverage-frontend/\` (PU-12 falla por hallazgo real) |
| Pruebas de Seguridad (PS-01..PS-13) | ${SECURITY_JEST_EXIT:-N/A} | \`security-tests.log\`, \`security-jest-results.json\` |
| Auditoría SCA Backend / Frontend | ${AUDIT_BACKEND_EXIT:-N/A} / ${AUDIT_FRONTEND_EXIT:-N/A} | \`npm-audit-backend.json\`, \`npm-audit-frontend.json\` |
| Análisis Estático ESLint | ${ESLINT_EXIT:-N/A} | \`eslint-frontend.log\` |
| Pruebas E2E + Scrappers (PA-01..PA-13) | ${E2E_PLAYWRIGHT_EXIT:-N/A} | \`e2e-playwright.log\`, \`playwright-html/\`, \`e2e-scraped-*.json\`, \`http-headers-audit.json\` |
| Security DOM & API Scraper | ${SECURITY_SCRAPER_EXIT:-N/A} | \`security-scraper.log\`, \`scraper-security-report.json\` |
| OpenAPI & Shadow-Route Scraper | ${OPENAPI_SCRAPER_EXIT:-N/A} | \`openapi-scraper.log\`, \`openapi-inventory-report.json\` |
| DOM Attack-Surface Crawler | ${SURFACE_SCRAPER_EXIT:-N/A} | \`dom-surface-scraper.log\`, \`dom-attack-surface.json\` |
| OWASP ZAP DAST (Frontend / API Unauth / API Auth) | ${ZAP_FRONTEND_EXIT:-N/A} / ${ZAP_API_UNAUTH_EXIT:-N/A} / ${ZAP_API_AUTH_EXIT:-N/A} | \`RESUMEN_ZAP.md\`, \`zap-summary.json\`, \`zap-*-report.html\` |
EOF

log_ok "Ejecución finalizada. Reporte consolidado en $REPORTS_DIR/RESUMEN_EJECUCION.md"
cat "$REPORTS_DIR/RESUMEN_EJECUCION.md"
