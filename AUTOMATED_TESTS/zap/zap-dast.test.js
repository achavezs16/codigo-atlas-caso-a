const fs = require("fs");
const path = require("path");

const SUMMARY_PATH = path.resolve(__dirname, "../reports/zap-summary.json");

describe("Validación de Resultados DAST - OWASP ZAP (PS-ZAP)", () => {
  let summary = null;

  beforeAll(() => {
    if (fs.existsSync(SUMMARY_PATH)) {
      summary = JSON.parse(fs.readFileSync(SUMMARY_PATH, "utf8"));
    }
  });

  test("PS-ZAP-01: Debe existir el reporte consolidado zap-summary.json tras ejecutar OWASP ZAP", () => {
    expect(summary).not.toBeNull();
    expect(summary.scans).toBeDefined();
    expect(summary.scans["zap-frontend-report.json"]?.status).toBe("completed");
    expect(summary.scans["zap-api-unauth-report.json"]?.status).toBe("completed");
  });

  test("PS-ZAP-02 [DAST]: No deben existir alertas de riesgo ALTO (High) en Frontend ni API", () => {
    expect(summary).not.toBeNull();
    expect(summary.totalsByRisk.High).toBe(0);
  });

  test("PS-ZAP-03 [DAST]: No deben existir alertas de riesgo MEDIO (Medium) por cabeceras o CORS", () => {
    expect(summary).not.toBeNull();
    // En Atlas este control falla de forma controlada ante ausencia de CSP, X-Frame-Options y CORS abierto (*)
    expect(summary.totalsByRisk.Medium).toBe(0);
  });
});
