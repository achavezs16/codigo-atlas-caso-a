#!/usr/bin/env python3
"""
Prepara el archivo OpenAPI para OWASP ZAP:
1. Descarga /openapi.json desde el backend de Atlas.
2. Ajusta `servers[0].url` al host real accesible desde ZAP (ej. http://atlas-api:4000).
3. Agrega rutas reales de Express no documentadas en openapi.json para ampliar la cobertura DAST.
"""
import json
import os
import sys
import urllib.request

API_URL = os.environ.get("ZAP_API_URL", "http://atlas-api:4000").rstrip("/")
OUT_PATH = sys.argv[1] if len(sys.argv) > 1 else "/zap/wrk/reports/.zap-openapi-target.json"

EXTRA_PATHS = {
    "/": {"get": {"summary": "Healthcheck Atlas", "responses": {"200": {"description": "OK"}}}},
    "/metricas": {"get": {"summary": "Metricas dashboard", "responses": {"200": {"description": "OK"}}}},
    "/empresas": {"get": {"summary": "Listar empresas", "responses": {"200": {"description": "OK"}}}},
    "/empresas/{id}": {
        "get": {
            "summary": "Obtener empresa",
            "parameters": [{"in": "path", "name": "id", "required": True, "schema": {"type": "integer"}}],
            "responses": {"200": {"description": "OK"}},
        }
    },
    "/roles": {"get": {"summary": "Listar roles", "responses": {"200": {"description": "OK"}}}},
    "/auditoria": {"get": {"summary": "Listar auditoria", "responses": {"200": {"description": "OK"}}}},
    "/empresa-usuarios": {"get": {"summary": "Listar usuarios de empresa", "responses": {"200": {"description": "OK"}}}},
    "/empresa-usuarios/{id}": {
        "get": {
            "summary": "Obtener empresa_usuario",
            "parameters": [{"in": "path", "name": "id", "required": True, "schema": {"type": "integer"}}],
            "responses": {"200": {"description": "OK"}},
        }
    },
    "/contratos/{id}/file": {
        "get": {
            "summary": "Descargar archivo de contrato",
            "parameters": [{"in": "path", "name": "id", "required": True, "schema": {"type": "integer"}}],
            "responses": {"200": {"description": "OK"}},
        }
    },
}

with urllib.request.urlopen(f"{API_URL}/openapi.json", timeout=15) as resp:
    spec = json.loads(resp.read().decode("utf-8"))

spec["servers"] = [{"url": API_URL}]
paths = spec.setdefault("paths", {})
for path_key, path_item in EXTRA_PATHS.items():
    if path_key not in paths:
        paths[path_key] = path_item

os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
with open(OUT_PATH, "w", encoding="utf-8") as fh:
    json.dump(spec, fh, indent=2, ensure_ascii=False)

print(f"[ZAP-PREP] OpenAPI preparado en {OUT_PATH} ({len(paths)} rutas, server={API_URL})")
