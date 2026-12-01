#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

export ATLAS_FRONTEND_URL="${ATLAS_FRONTEND_URL:-http://atlas-web}"
export ATLAS_API_URL="${ATLAS_API_URL:-http://atlas-api:4000}"

trap stop_api_bridge EXIT

wait_for_url "${ATLAS_API_URL}/" "Backend Atlas API" 40
wait_for_url "${ATLAS_FRONTEND_URL}/" "Frontend Atlas Web" 40
start_api_bridge

cd "$WORKSPACE_DIR/AUTOMATED_TESTS"

log_info "=== PRUEBAS AUTOMATIZADAS E2E CON SCRAPPERS (PA-01 a PA-13) ==="
set +e
npm run test:e2e 2>&1 | tee "$REPORTS_DIR/e2e-playwright.log"
E2E_EXIT=${PIPESTATUS[0]}
set -e

log_info "=== 1/3 SECURITY DOM & API SCRAPER INDEPENDIENTE ==="
set +e
npm run scrape:security 2>&1 | tee "$REPORTS_DIR/security-scraper.log"
SCRAPER_EXIT=${PIPESTATUS[0]}
set -e

log_info "=== 2/3 OPENAPI & SHADOW-ROUTE SCRAPER ==="
set +e
npm run scrape:openapi 2>&1 | tee "$REPORTS_DIR/openapi-scraper.log"
OPENAPI_SCRAPER_EXIT=${PIPESTATUS[0]}
set -e

log_info "=== 3/3 DOM ATTACK-SURFACE CRAWLER SCRAPER ==="
set +e
npm run scrape:surface 2>&1 | tee "$REPORTS_DIR/dom-surface-scraper.log"
SURFACE_SCRAPER_EXIT=${PIPESTATUS[0]}
set -e

cat <<EOF > "$REPORTS_DIR/e2e-status.env"
E2E_PLAYWRIGHT_EXIT=$E2E_EXIT
SECURITY_SCRAPER_EXIT=$SCRAPER_EXIT
OPENAPI_SCRAPER_EXIT=$OPENAPI_SCRAPER_EXIT
SURFACE_SCRAPER_EXIT=$SURFACE_SCRAPER_EXIT
EOF

log_info "Resumen E2E/Scrapers -> Playwright: $E2E_EXIT | SecurityScraper: $SCRAPER_EXIT | OpenAPIScraper: $OPENAPI_SCRAPER_EXIT | SurfaceScraper: $SURFACE_SCRAPER_EXIT"
