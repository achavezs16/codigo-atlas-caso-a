/**
 * Security & DOM Scraper independiente para Atlas (Playwright).
 * Recorre rutas del frontend y endpoints del backend, extrae evidencia del DOM,
 * inspecciona localStorage/JWT y genera un reporte JSON + Markdown en reports/.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

const FRONTEND_URL = process.env.ATLAS_FRONTEND_URL || "http://localhost:3350";
const API_URL = process.env.ATLAS_API_URL || "http://localhost:4450";

function decodeJwtPayload(token) {
  try {
    const [, payload] = token.split(".");
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

async function runSecurityScraper() {
  const report = {
    executedAt: new Date().toISOString(),
    frontendUrl: FRONTEND_URL,
    apiUrl: API_URL,
    findings: [],
    scrapedRoutes: {},
    apiEndpointsAudit: [],
  };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const failedNetworkRequests = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedNetworkRequests.push({ url: res.url(), status: res.status() });
    }
  });

  try {
    // 1. Verificar estado anónimo inicial (PU-12 en navegador real)
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: "networkidle" });
    const anonStorage = await page.evaluate(() => ({
      token: localStorage.getItem("token"),
      user: localStorage.getItem("user"),
      role: localStorage.getItem("role"),
    }));

    // Scrapear botón y diálogo de Guía Inicial
    const guiaBtn = page.getByRole("button", { name: /Guía inicial/i });
    if (await guiaBtn.isVisible()) {
      await guiaBtn.click();
      const exposedCreds = await page
        .locator('[role="dialog"] table tbody tr')
        .evaluateAll((rows) =>
          rows.map((tr) =>
            Array.from(tr.querySelectorAll("td")).map((td) =>
              td.innerText.trim()
            )
          )
        );
      if (exposedCreds.length > 0) {
        report.findings.push({
          id: "SCRAPE-01",
          severity: "MEDIUM",
          cwe: "CWE-200 / CWE-798",
          title: "Credenciales predeterminadas expuestas en el DOM de /login",
          evidence: exposedCreds,
        });
      }
      await page.getByRole("button", { name: /Cerrar/i }).click();
    }

    // 2. Iniciar sesión con usuario estándar y scrapear sesión
    await page.getByTestId("input-nombre-usuario").fill("editor");
    await page.getByTestId("input-password").fill("editor");
    await page.getByTestId("button-login").click();
    await page.waitForURL("**/home", { timeout: 20000 });

    const authStorage = await page.evaluate(() => ({
      token: localStorage.getItem("token"),
      user: localStorage.getItem("user"),
      role: localStorage.getItem("role"),
    }));

    const jwtPayload = authStorage.token
      ? decodeJwtPayload(authStorage.token)
      : null;

    if (authStorage.role === "administrador") {
      report.findings.push({
        id: "SCRAPE-02",
        severity: "CRITICAL",
        cwe: "CWE-269",
        title:
          "AuthContext asigna el rol 'administrador' por defecto al iniciar sesión sin rol en JWT",
        evidence: {
          anonStorage,
          authRoleInLocalStorage: authStorage.role,
          jwtPayload,
        },
      });
    }

    if (jwtPayload && !jwtPayload.role && !jwtPayload.rol && !jwtPayload.rol_id) {
      report.findings.push({
        id: "SCRAPE-03",
        severity: "HIGH",
        cwe: "CWE-285",
        title: "Token JWT no contiene claim de rol emitido por el servidor",
        evidence: jwtPayload,
      });
    }

    // 3. Crawling y scraping de rutas protegidas
    const routesToScrape = [
      { path: "/home", waitText: /Bienvenido/i },
      { path: "/clientes", waitText: /Gestión de Clientes/i },
      { path: "/contratos", waitText: /Gestión de Contratos/i },
      { path: "/auditoria", waitText: /Auditoría/i },
      { path: "/usuarios", waitText: /Gestión de Usuarios|No autorizado/i },
    ];

    for (const r of routesToScrape) {
      await page.goto(`${FRONTEND_URL}${r.path}`);
      await page
        .getByText(r.waitText)
        .first()
        .waitFor({ timeout: 15000 })
        .catch(() => {});

      const domSummary = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll("a")).map((a) => ({
          text: a.innerText.trim(),
          href: a.getAttribute("href"),
          target: a.getAttribute("target"),
          rel: a.getAttribute("rel"),
        }));
        const rowsCount = document.querySelectorAll("table tbody tr").length;
        const buttonsCount = document.querySelectorAll("button").length;
        return {
          title: document.title,
          url: window.location.pathname,
          rowsCount,
          buttonsCount,
          externalLinks: links.filter((l) => l.target === "_blank"),
        };
      });

      report.scrapedRoutes[r.path] = domSummary;
    }

    // 4. Auditoría de endpoints sin token (API scraping)
    const apiRoutes = [
      "/empresas",
      "/roles",
      "/auditoria",
      "/usuarios/1",
      "/contratos/1",
      "/contratos/1/file",
      "/empresa-usuarios/1",
      "/openapi.json",
    ];

    for (const endpoint of apiRoutes) {
      const apiRes = await context.request.get(`${API_URL}${endpoint}`);
      const status = apiRes.status();
      report.apiEndpointsAudit.push({
        endpoint,
        statusWithoutAuth: status,
        exposed: status >= 200 && status < 300,
      });
      if (status >= 200 && status < 300 && endpoint !== "/openapi.json") {
        report.findings.push({
          id: `SCRAPE-API-${endpoint.replace(/[^a-z0-9]/gi, "_")}`,
          severity: "HIGH",
          cwe: "CWE-306",
          title: `Endpoint ${endpoint} accesible sin token de autenticación (HTTP ${status})`,
          evidence: { endpoint, status },
        });
      }
    }

    report.consoleErrors = consoleErrors;
    report.failedNetworkRequests = failedNetworkRequests;
  } finally {
    await browser.close();
  }

  const outDir = path.resolve(__dirname, "../reports");
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, "scraper-security-report.json");
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf8");

  console.log(`Reporte de scraping generado en: ${jsonPath}`);
  console.log(`Total de hallazgos detectados: ${report.findings.length}`);
}

runSecurityScraper().catch((err) => {
  console.error("Error ejecutando security-scraper:", err);
  process.exit(1);
});
