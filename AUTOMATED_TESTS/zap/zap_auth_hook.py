"""
Hook oficial para zap-api-scan.py / zap-baseline.py.
Si ZAP_JWT_TOKEN está definido en el entorno, registra una regla en el módulo
Replacer de OWASP ZAP para inyectar `Authorization: Bearer <token>` en cada petición.
"""
import os


def zap_started(zap, target):
    token = os.environ.get("ZAP_JWT_TOKEN", "").strip()
    if not token:
        return
    print("[ZAP-HOOK] Registrando cabecera Authorization: Bearer <JWT> en ZAP Replacer")
    zap.replacer.add_rule(
        description="atlas_jwt_auth",
        enabled="true",
        matchtype="REQ_HEADER",
        matchregex="false",
        matchstring="Authorization",
        replacement=f"Bearer {token}",
    )
