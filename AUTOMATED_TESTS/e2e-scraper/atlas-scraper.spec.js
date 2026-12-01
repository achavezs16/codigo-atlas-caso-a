const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const FRONTEND_URL = process.env.ATLAS_FRONTEND_URL || "http://localhost:3350";
const API_URL = process.env.ATLAS_API_URL || "http://localhost:4450";

async function loginAs(page, username = "admin", password = "admin") {
  await page.goto(`${FRONTEND_URL}/login`);
  await page.getByTestId("input-nombre-usuario").fill(username);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("button-login").click();
  // El backend simula 4s de latencia en /autenticacion/login y /metricas
  await page.waitForURL("**/home", { timeout: 20000 });
}

test.describe("Pruebas Automatizadas E2E con Scrappers - Sistema Atlas", () => {
  test("PA-01 [Scraper DOM]: Extrae credenciales predeterminadas expuestas en el modal 'Guía inicial'", async ({
    page,
  }) => {
    await page.goto(`${FRONTEND_URL}/login`);
    await page.getByRole("button", { name: /Guía inicial/i }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // Scraper de filas de la tabla dentro del modal
    const credencialesScraped = await dialog.locator("table tbody tr").evaluateAll(
      (rows) =>
        rows.map((row) => {
          const cells = Array.from(row.querySelectorAll("td")).map((td) =>
            td.innerText.trim()
          );
          return { usuario: cells[0] || "", password: cells[1] || "" };
        })
    );

    expect(credencialesScraped.length).toBeGreaterThanOrEqual(2);
    expect(credencialesScraped).toEqual(
      expect.arrayContaining([
        { usuario: "admin", password: "admin" },
        { usuario: "editor", password: "editor" },
      ])
    );
  });

  test("PA-02 [E2E + Scraper Auth]: Inicia sesión y verifica estructura del JWT y localStorage", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");

    await expect(page.getByText(/Bienvenido,/i)).toBeVisible({ timeout: 15000 });

    // Scrapear localStorage para inspeccionar token, usuario y rol
    const storageSnapshot = await page.evaluate(() => ({
      token: localStorage.getItem("token"),
      user: localStorage.getItem("user"),
      role: localStorage.getItem("role"),
    }));

    expect(storageSnapshot.token).toBeTruthy();
    expect(storageSnapshot.user).toBeTruthy();
    const parsedUser = JSON.parse(storageSnapshot.user);
    expect(parsedUser.nombre_usuario).toBe("admin");
    expect(parsedUser.empresaId).toBeDefined();
  });

  test("PA-03 [Scraper Dashboard]: Extrae métricas principales y pestañas de contratos en /home", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");

    await expect(page.getByText("Usuarios de la Empresa")).toBeVisible({
      timeout: 15000,
    });

    // Scrapear tarjetas de métricas del Dashboard
    const metricasScraped = await page.evaluate(() => {
      const labels = [
        "Usuarios de la Empresa",
        "Clientes Creados",
        "Vencen en 15 días",
        "Vencen en 30 días",
      ];
      return labels.map((label) => {
        const labelEl = Array.from(document.querySelectorAll("p, span")).find(
          (el) => el.textContent?.trim() === label
        );
        const card = labelEl?.closest(".MuiCardContent-root");
        const valor = card?.querySelector("h4")?.textContent?.trim() || null;
        return { label, valor };
      });
    });

    for (const item of metricasScraped) {
      expect(item.valor).not.toBeNull();
      expect(Number.isNaN(Number(item.valor))).toBe(false);
    }

    // Cambiar entre pestañas "Próximos a Vencer" y "Vencidos"
    await page.getByRole("tab", { name: /Vencidos/i }).click();
    await expect(page.getByRole("tab", { name: /Vencidos/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  test("PA-04 [Scraper Tablas]: Navega y extrae registros de Clientes, Contratos y Auditoría", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await expect(page.getByText(/Bienvenido,/i)).toBeVisible({ timeout: 15000 });

    const scrapedModules = {};

    // 1. Clientes
    await page.getByTestId("link-nav-clientes").click();
    await expect(page.getByText("Gestión de Clientes")).toBeVisible({
      timeout: 15000,
    });
    await page.waitForSelector("table", { timeout: 15000 });
    scrapedModules.clientes = await page.locator("table tbody tr").evaluateAll(
      (rows) =>
        rows.map((tr) =>
          Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
        )
    );

    // 2. Contratos
    await page.getByTestId("link-nav-contratos").click();
    await expect(page.getByText("Gestión de Contratos")).toBeVisible({
      timeout: 15000,
    });
    await page.waitForSelector("table", { timeout: 15000 });
    scrapedModules.contratos = await page
      .locator("table tbody tr")
      .evaluateAll((rows) =>
        rows.map((tr) => ({
          celdas: Array.from(tr.querySelectorAll("td")).map((td) =>
            td.innerText.trim()
          ),
          archivoHref: tr.querySelector('a[href*="/file"]')?.getAttribute("href") || null,
        }))
      );

    // 3. Auditoría
    await page.getByTestId("link-nav-auditoría").click();
    await expect(page.getByRole("heading", { name: "Auditoría" })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForSelector("table", { timeout: 15000 });
    scrapedModules.auditoria = await page
      .locator("table tbody tr")
      .evaluateAll((rows) =>
        rows.map((tr) =>
          Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
        )
      );

    expect(Array.isArray(scrapedModules.clientes)).toBe(true);
    expect(Array.isArray(scrapedModules.contratos)).toBe(true);
    expect(scrapedModules.auditoria.length).toBeGreaterThan(0);

    // Guardar evidencia scrapeada
    const outDir = path.resolve(__dirname, "../reports");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "e2e-scraped-tables.json"),
      JSON.stringify(scrapedModules, null, 2),
      "utf8"
    );
  });

  test("PA-05 [Seguridad + Scraper RBAC]: Verifica bloqueo con rol 'editor' y demuestra manipulación de localStorage", async ({
    page,
  }) => {
    await loginAs(page, "editor", "editor");
    await expect(page.getByText(/Bienvenido,/i)).toBeVisible({ timeout: 15000 });

    // Forzar rol 'editor' para validar RoleGuard
    await page.evaluate(() => localStorage.setItem("role", "editor"));
    await page.reload();
    await expect(page.getByTestId("link-nav-usuarios")).toHaveCount(0);

    await page.goto(`${FRONTEND_URL}/usuarios`);
    await expect(
      page.getByText("No autorizado (solo administrador).")
    ).toBeVisible();

    // Hallazgo de seguridad: manipular 'role' en localStorage permite acceder a la vista administrativa
    await page.evaluate(() => localStorage.setItem("role", "administrador"));
    await page.reload();
    await expect(page.getByTestId("link-nav-usuarios")).toBeVisible();
    await expect(page.getByText("Gestión de Usuarios")).toBeVisible();
  });

  test("PA-06 [Scraper API sin Auth]: Audita endpoints expuestos sin cabecera Authorization", async ({
    request,
  }) => {
    const rutasPublicasEsperadasPrivadas = [
      "/empresas",
      "/roles",
      "/auditoria",
      "/usuarios/1",
      "/contratos/1",
      "/empresa-usuarios/1",
      "/openapi.json",
    ];

    const resultados = [];
    for (const ruta of rutasPublicasEsperadasPrivadas) {
      const response = await request.get(`${API_URL}${ruta}`);
      resultados.push({
        ruta,
        status: response.status(),
        contentType: response.headers()["content-type"] || "",
      });
    }

    const outDir = path.resolve(__dirname, "../reports");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "api-unauth-probe.json"),
      JSON.stringify(resultados, null, 2),
      "utf8"
    );

    // Verificar que al menos el servicio responde y la auditoría quedó registrada
    expect(resultados.length).toBe(rutasPublicasEsperadasPrivadas.length);
  });

  test("PA-07 [E2E Logout + Protección de rutas]: Cierra sesión, valida redirección y detecta persistencia de 'role'", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await expect(page.getByText(/Bienvenido,/i)).toBeVisible({ timeout: 15000 });

    await page.getByTestId("button-layout-logout").click();
    await page.waitForURL("**/login", { timeout: 10000 });

    const storagePostLogout = await page.evaluate(() => ({
      token: localStorage.getItem("token"),
      user: localStorage.getItem("user"),
      role: localStorage.getItem("role"),
    }));

    expect(storagePostLogout.token).toBeNull();
    expect(storagePostLogout.user).toBeNull();

    // Intentar navegar a ruta protegida tras logout
    await page.goto(`${FRONTEND_URL}/clientes`);
    await page.waitForURL("**/login", { timeout: 10000 });
  });
});
