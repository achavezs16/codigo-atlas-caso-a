/**
 * DOM Attack-Surface Scraper para Atlas (Playwright).
 * Recorre todas las vistas públicas y privadas de la SPA, mapea formularios,
 * inputs, cargas de archivos, enlaces externos sin noopener, llamadas XHR/fetch
 * y claves en localStorage/sessionStorage.
 */
const { chromium } = require("@playwright/test");
const { FRONTEND_URL, loginAs, saveJsonReport } = require("./helpers");

const PUBLIC_ROUTES = ["/login", "/registro"];
const PRIVATE_ROUTES = [
  "/home",
  "/clientes",
  "/clientes/nuevo",
  "/contratos",
  "/contratos/nuevo",
  "/auditoria",
  "/usuarios",
  "/empresas/1/editar",
  "/usuarios/1/editar",
];

async function extractPageSurface(page) {
  return page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll("form")).map((f) => ({
      action: f.getAttribute("action") || null,
      method: f.getAttribute("method") || "GET",
      inputsCount: f.querySelectorAll("input, select, textarea").length,
    }));

    const inputs = Array.from(
      document.querySelectorAll("input, select, textarea")
    ).map((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type") || null,
      id: el.id || null,
      name: el.getAttribute("name") || null,
      testId: el.getAttribute("data-testid") || null,
      autocomplete: el.getAttribute("autocomplete") || null,
    }));

    const fileInputs = inputs.filter((i) => i.type === "file");

    const unsafeBlankLinks = Array.from(
      document.querySelectorAll('a[target="_blank"]')
    )
      .map((a) => ({
        text: a.innerText.trim(),
        href: a.getAttribute("href"),
        rel: a.getAttribute("rel") || "",
      }))
      .filter((l) => !l.rel.toLowerCase().includes("noopener"));

    const storageKeys = {
      localStorage: Object.keys(localStorage),
      sessionStorage: Object.keys(sessionStorage),
    };

    return {
      pathname: window.location.pathname,
      title: document.title,
      formsCount: forms.length,
      inputsCount: inputs.length,
      fileUploadFieldsCount: fileInputs.length,
      tablesCount: document.querySelectorAll("table").length,
      buttonsCount: document.querySelectorAll("button").length,
      unsafeBlankLinks,
      storageKeys,
      inputs,
    };
  });
}

async function runDomSurfaceScraper() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  const apiCallsByRoute = {};
  let currentRoute = "init";

  page.on("request", (req) => {
    const type = req.resourceType();
    if (type === "xhr" || type === "fetch") {
      apiCallsByRoute[currentRoute] = apiCallsByRoute[currentRoute] || [];
      apiCallsByRoute[currentRoute].push({
        method: req.method(),
        url: req.url(),
      });
    }
  });

  const surfaceReport = {
    executedAt: new Date().toISOString(),
    frontendUrl: FRONTEND_URL,
    routes: {},
    summary: {
      totalRoutesScanned: 0,
      totalInputsFound: 0,
      totalFileUploadsFound: 0,
      unsafeBlankLinksFound: 0,
    },
  };

  try {
    for (const route of PUBLIC_ROUTES) {
      currentRoute = route;
      await page.goto(`${FRONTEND_URL}${route}`, { waitUntil: "networkidle" });
      const data = await extractPageSurface(page);
      data.apiCalls = apiCallsByRoute[route] || [];
      surfaceReport.routes[route] = data;
    }

    currentRoute = "login-flow";
    await loginAs(page, "admin", "admin");

    for (const route of PRIVATE_ROUTES) {
      currentRoute = route;
      await page.goto(`${FRONTEND_URL}${route}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      // Esperar breve estabilización para vistas con fetch de 4s
      await page.waitForTimeout(4500);
      const data = await extractPageSurface(page);
      data.apiCalls = apiCallsByRoute[route] || [];
      surfaceReport.routes[route] = data;
    }

    for (const routeData of Object.values(surfaceReport.routes)) {
      surfaceReport.summary.totalRoutesScanned += 1;
      surfaceReport.summary.totalInputsFound += routeData.inputsCount;
      surfaceReport.summary.totalFileUploadsFound +=
        routeData.fileUploadFieldsCount;
      surfaceReport.summary.unsafeBlankLinksFound +=
        routeData.unsafeBlankLinks.length;
    }
  } finally {
    await browser.close();
  }

  const outPath = saveJsonReport("dom-attack-surface.json", surfaceReport);
  console.log(`Reporte DOM Attack-Surface guardado en: ${outPath}`);
  console.log(
    `Rutas escaneadas: ${surfaceReport.summary.totalRoutesScanned} | Inputs: ${surfaceReport.summary.totalInputsFound} | Enlaces target=_blank sin noopener: ${surfaceReport.summary.unsafeBlankLinksFound}`
  );
}

runDomSurfaceScraper().catch((err) => {
  console.error("Error ejecutando dom-surface-scraper:", err);
  process.exit(1);
});
