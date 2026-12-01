/**
 * Scraper Consolidado para Demostración en Vivo (~15-20s) - Sistema Atlas.
 * Ejecuta en una sola sesión de navegador:
 *  1. Scraping DOM en /login (extracción de credenciales predeterminadas expuestas).
 *  2. Autenticación como 'editor' + inspección de JWT y escalamiento en localStorage.
 *  3. Verificación de bypass RBAC cliente en /usuarios.
 *  4. Scraping de métricas en /home y auditoría de cabeceras HTTP de seguridad.
 *  5. Sondeo rápido de endpoints REST sin Authorization + Swagger expuesto.
 */
const { chromium } = require("@playwright/test");
const {
  FRONTEND_URL,
  API_URL,
  decodeJwtPayload,
  saveJsonReport,
} = require("./helpers");

async function runDemoShowcaseScraper() {
  const startedAt = Date.now();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  const summary = {
    executedAt: new Date().toISOString(),
    durationMs: 0,
    exposedLoginCredentials: [],
    jwtClaims: null,
    localStorageRoleAfterEditorLogin: null,
    rbacClientBypassConfirmed: false,
    dashboardMetrics: [],
    unauthApiExposed: [],
    missingSecurityHeaders: [],
    corsAllowOrigin: null,
    swaggerPublic: false,
  };

  try {
    // 1. Scraper DOM en /login -> Guía inicial
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: "networkidle" });
    const guiaBtn = page.getByRole("button", { name: /Guía inicial/i });
    if (await guiaBtn.isVisible()) {
      await guiaBtn.click();
      summary.exposedLoginCredentials = await page
        .locator('[role="dialog"] table tbody tr')
        .evaluateAll((rows) =>
          rows.map((tr) => {
            const cells = Array.from(tr.querySelectorAll("td")).map((td) =>
              td.innerText.trim()
            );
            return { usuario: cells[0] || "", password: cells[1] || "" };
          })
        );
      await page.getByRole("button", { name: /Cerrar/i }).click();
    }

    // 2. Login como 'editor' y análisis de JWT + localStorage
    await page.getByTestId("input-nombre-usuario").fill("editor");
    await page.getByTestId("input-password").fill("editor");
    await page.getByTestId("button-login").click();
    await page.waitForURL("**/home", { timeout: 25000 });

    const storage = await page.evaluate(() => ({
      token: localStorage.getItem("token"),
      role: localStorage.getItem("role"),
    }));
    summary.jwtClaims = storage.token ? decodeJwtPayload(storage.token) : null;
    summary.localStorageRoleAfterEditorLogin = storage.role;

    // 3. Prueba de bypass RBAC en cliente (editor -> administrador en localStorage)
    await page.evaluate(() => localStorage.setItem("role", "editor"));
    await page.goto(`${FRONTEND_URL}/usuarios`);
    const blockedVisible = await page
      .getByText("No autorizado (solo administrador).")
      .isVisible()
      .catch(() => false);

    await page.evaluate(() => localStorage.setItem("role", "administrador"));
    await page.reload();
    const adminBypassVisible = await page
      .getByText("Gestión de Usuarios")
      .isVisible()
      .catch(() => false);
    summary.rbacClientBypassConfirmed = blockedVisible && adminBypassVisible;

    // 4. Scraper rápido de cabeceras HTTP y Swagger
    const frontRes = await context.request.get(`${FRONTEND_URL}/`);
    const frontHeaders = frontRes.headers();
    const requiredHeaders = [
      "content-security-policy",
      "x-frame-options",
      "x-content-type-options",
      "strict-transport-security",
      "referrer-policy",
    ];
    summary.missingSecurityHeaders = requiredHeaders.filter(
      (h) => !frontHeaders[h]
    );

    const apiRootRes = await context.request.get(`${API_URL}/`);
    summary.corsAllowOrigin =
      apiRootRes.headers()["access-control-allow-origin"] || null;

    const docsRes = await context.request.get(`${API_URL}/docs/`);
    summary.swaggerPublic = docsRes.status() === 200;

    // 5. Sondeo rápido paralelo de endpoints sin autenticación (sin esperar 4s en /clientes)
    const fastProbeEndpoints = [
      "/empresas",
      "/roles",
      "/auditoria",
      "/usuarios/1",
      "/contratos/1",
      "/contratos/1/file",
      "/empresa-usuarios/1",
      "/openapi.json",
    ];
    const probes = await Promise.all(
      fastProbeEndpoints.map(async (ep) => {
        const res = await context.request.get(`${API_URL}${ep}`);
        return { endpoint: ep, status: res.status() };
      })
    );
    summary.unauthApiExposed = probes.filter(
      (p) => p.status >= 200 && p.status < 300
    );
  } finally {
    await browser.close();
  }

  summary.durationMs = Date.now() - startedAt;
  const outPath = saveJsonReport("demo-showcase-report.json", summary);

  console.log("\n--- RESUMEN SCRAPER PLAYWRIGHT EN VIVO ---");
  console.log(
    `[SCRAPE-01] Credenciales en /login : ${summary.exposedLoginCredentials
      .map((c) => `${c.usuario}/${c.password}`)
      .join(", ")}`
  );
  console.log(
    `[SCRAPE-02] Rol en localStorage tras login 'editor': ${summary.localStorageRoleAfterEditorLogin}`
  );
  console.log(
    `[SCRAPE-03] Claims JWT (sin rol)  : ${JSON.stringify(summary.jwtClaims)}`
  );
  console.log(
    `[SCRAPE-04] Bypass RBAC cliente    : ${
      summary.rbacClientBypassConfirmed ? "CONFIRMADO" : "NO"
    }`
  );
  console.log(
    `[SCRAPE-05] Endpoints sin auth     : ${summary.unauthApiExposed
      .map((e) => `${e.endpoint}(${e.status})`)
      .join(", ")}`
  );
  console.log(
    `[SCRAPE-06] Cabeceras faltantes    : ${summary.missingSecurityHeaders.join(
      ", "
    )}`
  );
  console.log(
    `[SCRAPE-07] CORS '*' / Swagger pub : ${summary.corsAllowOrigin} / ${summary.swaggerPublic}`
  );
  console.log(
    `[INFO] Duracion scraper: ${(summary.durationMs / 1000).toFixed(
      1
    )}s | Reporte: ${outPath}`
  );
}

runDemoShowcaseScraper().catch((err) => {
  console.error("Error en demo-showcase-scraper:", err);
  process.exit(1);
});
