#!/usr/bin/env bash
set -uo pipefail

export WORKSPACE_DIR="${WORKSPACE_DIR:-/workspace}"
export REPORTS_DIR="${REPORTS_DIR:-$WORKSPACE_DIR/AUTOMATED_TESTS/reports}"
mkdir -p "$REPORTS_DIR"

log_info() {
  echo -e "\n[INFO] $1"
}

log_warn() {
  echo -e "\n[WARN] $1"
}

log_ok() {
  echo -e "[OK] $1"
}

wait_for_url() {
  local url="$1"
  local label="$2"
  local max_attempts="${3:-30}"
  local attempt=1

  log_info "Esperando disponibilidad de $label ($url)..."
  while [ "$attempt" -le "$max_attempts" ]; do
    if curl -sf "$url" > /dev/null 2>&1; then
      log_ok "$label disponible (intento $attempt/$max_attempts)"
      return 0
    fi
    sleep 3
    attempt=$((attempt + 1))
  done

  log_warn "Tiempo de espera agotado para $label ($url)"
  return 1
}

start_api_bridge() {
  local api_host="${ATLAS_API_HOST:-atlas-api}"
  local api_port="${ATLAS_API_PORT:-4000}"
  local local_port="${ATLAS_LOCAL_API_PORT:-4450}"

  if [ "${START_SOCAT_BRIDGE:-true}" = "true" ]; then
    if ! curl -sf "http://localhost:${local_port}/" > /dev/null 2>&1; then
      log_info "Iniciando puente socat localhost:${local_port} -> ${api_host}:${api_port}"
      socat "TCP-LISTEN:${local_port},fork,reuseaddr" "TCP:${api_host}:${api_port}" &
      SOCAT_PID=$!
      export SOCAT_PID
      sleep 1
    fi
  fi
}

stop_api_bridge() {
  if [ -n "${SOCAT_PID:-}" ]; then
    kill "$SOCAT_PID" 2>/dev/null || true
  fi
}
