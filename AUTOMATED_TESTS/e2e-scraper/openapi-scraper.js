/**
 * OpenAPI & Endpoint Exposure Scraper para Atlas.
 * Descarga /openapi.json del backend activo, inventaría todas las operaciones
 * documentadas, contrasta contra rutas reales (incluidas rutas no documentadas)
 * y reporta endpoints accesibles sin autenticación o con CORS permisivo.
 */
const { chromium } = require("@playwright/test");
const { API_URL, saveJsonReport } = require("./helpers");

// Rutas reales conocidas en BACKEND/src/routes/ que pueden no estar en openapi.json
const UNDOCUMENTED_OR_EXTRA_PATHS = [
  { method: "GET", path: "/" },
  { method: "GET", path: "/metricas" },
  { method: "GET", path: "/empresas" },
  { method: "GET", path: "/empresas/1" },
  { method: "GET", path: "/roles" },
  { method: "GET", path: "/auditoria" },
  { method: "GET", path: "/empresa-usuarios" },
  { method: "GET", path: "/empresa-usuarios/1" },
  { method: "GET", path: "/contratos/1/file" },
];

async function runOpenApiScraper() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();

  const report = {
    executedAt: new Date().toISOString(),
    apiUrl: API_URL,
    openapiTitle: null,
    documentedOperations: [],
    unauthenticatedProbe: [],
    findings: [],
  };

  try {
    const specRes = await context.request.get(`${API_URL}/openapi.json`);
    if (specRes.status() !== 200) {
      throw new Error(`No se pudo obtener /openapi.json (HTTP ${specRes.status()})`);
    }

    const spec = await specRes.json();
    report.openapiTitle = spec.info?.title || "Atlas OpenAPI";

    const paths = spec.paths || {};
    for (const [rawPath, methodsObj] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methodsObj)) {
        const upperMethod = method.toUpperCase();
        if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(upperMethod)) {
          continue;
        }
        const concretePath = rawPath.replace(/\{[^}]+\}/g, "1");
        report.documentedOperations.push({
          method: upperMethod,
          path: rawPath,
          concretePath,
          summary: operation.summary || "",
          hasSecurityDefined: Array.isArray(operation.security) && operation.security.length > 0,
        });
      }
    }

    // Probar GET documentados y adicionales sin cabecera Authorization
    const getTargets = new Map();
    for (const op of report.documentedOperations) {
      if (op.method === "GET") {
        getTargets.set(op.concretePath, { source: "openapi", ...op });
      }
    }
    for (const extra of UNDOCUMENTED_OR_EXTRA_PATHS) {
      if (!getTargets.has(extra.path)) {
        getTargets.set(extra.path, {
          source: "undocumented-route",
          method: extra.method,
          path: extra.path,
          concretePath: extra.path,
          summary: "Ruta presente en Express pero ausente en openapi.json",
          hasSecurityDefined: false,
        });
      }
    }

    for (const [concretePath, meta] of getTargets.entries()) {
      const res = await context.request.get(`${API_URL}${concretePath}`);
      const status = res.status();
      const corsHeader = res.headers()["access-control-allow-origin"] || null;
      const exposedWithoutAuth = status >= 200 && status < 300;

      report.unauthenticatedProbe.push({
        endpoint: concretePath,
        source: meta.source,
        hasSecurityDefined: meta.hasSecurityDefined,
        statusWithoutAuth: status,
        exposedWithoutAuth,
        corsAllowOrigin: corsHeader,
      });

      if (meta.source === "undocumented-route" && concretePath !== "/") {
        report.findings.push({
          id: `OPENAPI-SHADOW-${concretePath.replace(/[^a-z0-9]/gi, "_")}`,
          severity: "MEDIUM",
          cwe: "CWE-1059 / OWASP API9",
          title: `Endpoint no documentado en OpenAPI: ${concretePath}`,
          evidence: { endpoint: concretePath, statusWithoutAuth: status },
        });
      }

      if (exposedWithoutAuth && concretePath !== "/" && concretePath !== "/openapi.json") {
        report.findings.push({
          id: `OPENAPI-NOAUTH-${concretePath.replace(/[^a-z0-9]/gi, "_")}`,
          severity: "HIGH",
          cwe: "CWE-306 / OWASP API2",
          title: `Endpoint ${concretePath} responde HTTP ${status} sin autenticación`,
          evidence: { endpoint: concretePath, status },
        });
      }
    }

    // Verificar exposición de Swagger UI
    const docsRes = await context.request.get(`${API_URL}/docs/`);
    if (docsRes.status() === 200) {
      report.findings.push({
        id: "OPENAPI-SWAGGER-PUBLIC",
        severity: "LOW",
        cwe: "CWE-200 / OWASP API9",
        title: "Documentación Swagger UI (/docs) y especificación (/openapi.json) accesibles sin autenticación",
        evidence: { docsStatus: docsRes.status() },
      });
    }
  } finally {
    await browser.close();
  }

  const outPath = saveJsonReport("openapi-inventory-report.json", report);
  console.log(`Reporte OpenAPI Scraper guardado en: ${outPath}`);
  console.log(
    `Operaciones documentadas: ${report.documentedOperations.length} | Hallazgos: ${report.findings.length}`
  );
}

runOpenApiScraper().catch((err) => {
  console.error("Error ejecutando openapi-scraper:", err);
  process.exit(1);
});
