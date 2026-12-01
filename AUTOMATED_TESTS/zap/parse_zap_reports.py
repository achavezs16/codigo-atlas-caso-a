#!/usr/bin/env python3
"""
Consolida los reportes JSON generados por OWASP ZAP (Frontend baseline, API sin auth y API con JWT)
en AUTOMATED_TESTS/reports/zap-summary.json y AUTOMATED_TESTS/reports/RESUMEN_ZAP.md.
"""
import json
import os
from datetime import datetime, timezone

REPORTS_DIR = os.environ.get("ZAP_REPORTS_DIR", "/zap/wrk/reports")

SCANS = [
    ("Frontend SPA (Baseline + AJAX Spider)", "zap-frontend-report.json"),
    ("Backend REST API (Sin Autenticacion)", "zap-api-unauth-report.json"),
    ("Backend REST API (Autenticado JWT)", "zap-api-auth-report.json"),
]

RISK_ORDER = {"High": 0, "Medium": 1, "Low": 2, "Informational": 3}


def extract_alerts(json_path):
    if not os.path.exists(json_path):
        return None
    with open(json_path, "r", encoding="utf-8") as fh:
        data = json.load(fh)

    alerts = []
    for site in data.get("site", []):
        site_name = site.get("@name", "")
        for alert in site.get("alerts", []):
            risk_desc = (alert.get("riskdesc") or "").split(" ")[0] or "Informational"
            alerts.append({
                "site": site_name,
                "pluginId": alert.get("pluginid"),
                "name": alert.get("name") or alert.get("alert"),
                "risk": risk_desc,
                "riskCode": int(alert.get("riskcode", 0)),
                "confidence": alert.get("confidence"),
                "cweId": alert.get("cweid"),
                "wascId": alert.get("wascid"),
                "instancesCount": len(alert.get("instances", [])),
                "sampleUri": (alert.get("instances") or [{}])[0].get("uri"),
                "solution": alert.get("solution", ""),
            })
    alerts.sort(key=lambda a: (RISK_ORDER.get(a["risk"], 9), -(a["instancesCount"])))
    return alerts


summary = {
    "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
    "scans": {},
    "totalsByRisk": {"High": 0, "Medium": 0, "Low": 0, "Informational": 0},
}

md_lines = [
    "# Resumen de Escaneo DAST con OWASP ZAP - Sistema Atlas",
    "",
    f"Fecha UTC: {summary['generatedAt']}",
    "",
]

for label, filename in SCANS:
    full_path = os.path.join(REPORTS_DIR, filename)
    alerts = extract_alerts(full_path)
    if alerts is None:
        summary["scans"][filename] = {"label": label, "status": "not_found", "alerts": []}
        md_lines.append(f"## {label}")
        md_lines.append(f"- Estado: reporte `{filename}` no encontrado.\n")
        continue

    counts = {"High": 0, "Medium": 0, "Low": 0, "Informational": 0}
    for a in alerts:
        r = a["risk"] if a["risk"] in counts else "Informational"
        counts[r] += 1
        summary["totalsByRisk"][r] += 1

    summary["scans"][filename] = {
        "label": label,
        "status": "completed",
        "countsByRisk": counts,
        "totalAlerts": len(alerts),
        "alerts": alerts,
    }

    md_lines.extend([
        f"## {label} (`{filename}`)",
        "",
        f"- **High:** {counts['High']} | **Medium:** {counts['Medium']} | **Low:** {counts['Low']} | **Informational:** {counts['Informational']}",
        "",
        "| Riesgo | Plugin ID | CWE | Alerta | Instancias | URI Ejemplo |",
        "| :--- | :---: | :---: | :--- | :---: | :--- |",
    ])
    if alerts:
        for a in alerts:
            cwe = f"CWE-{a['cweId']}" if a.get("cweId") and str(a["cweId"]) != "-1" else "N/A"
            sample = a.get("sampleUri") or "-"
            md_lines.append(
                f"| {a['risk']} | {a['pluginId']} | {cwe} | {a['name']} | {a['instancesCount']} | `{sample}` |"
            )
    else:
        md_lines.append("| - | - | - | Sin alertas registradas | 0 | - |")
    md_lines.append("")

summary_json_path = os.path.join(REPORTS_DIR, "zap-summary.json")
with open(summary_json_path, "w", encoding="utf-8") as fh:
    json.dump(summary, fh, indent=2, ensure_ascii=False)

summary_md_path = os.path.join(REPORTS_DIR, "RESUMEN_ZAP.md")
with open(summary_md_path, "w", encoding="utf-8") as fh:
    fh.write("\n".join(md_lines))

print(f"[ZAP-SUMMARY] Generado {summary_json_path} y {summary_md_path}")
print(f"[ZAP-SUMMARY] Totales -> {summary['totalsByRisk']}")
