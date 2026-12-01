const { test, expect } = require("@playwright/test");
const { FRONTEND_URL, API_URL, loginAs, saveJsonReport } = require("./helpers");

test.describe("Scrappers Funcionales y de Superficie - Sistema Atlas", () => {
  test("PA-08 [Scraper Registro Multi-paso]: Extrae estructura de campos del wizard /registro", async ({
    page,
  }) => {
    await page.goto(`${FRONTEND_URL}/registro`);
    await expect(
      page.getByRole("heading", { name: /Información del Usuario/i })
    ).toBeVisible();

    const step1Fields = await page.locator("form input").evaluateAll((inputs) =>
      inputs.map((el) => ({
        id: el.id || null,
        type: el.getAttribute("type") || "text",
        testId: el.getAttribute("data-testid") || null,
        required: el.hasAttribute("required"),
      }))
    );

    expect(step1Fields.length).toBeGreaterThanOrEqual(3);

    // Completar Paso 1 para avanzar y scrapear Paso 2 (sin enviar el POST final)
    await page.getByTestId("input-registro-nombre-usuario").fill("probe_user");
    await page
      .getByTestId("input-registro-correo")
      .fill("probe_user@atlas.local");
    await page.getByTestId("input-registro-password").fill("ProbePass123!");
    await page.getByTestId("button-registro-continuar").click();

    await expect(
      page.getByRole("heading", { name: /Información de la Empresa/i })
    ).toBeVisible();

    const step2Fields = await page.locator("form input").evaluateAll((inputs) =>
      inputs.map((el) => ({
        id: el.id || null,
        type: el.getAttribute("type") || "text",
        testId: el.getAttribute("data-testid") || null,
        required: el.hasAttribute("required"),
      }))
    );

    expect(step2Fields.length).toBeGreaterThanOrEqual(6);

    // Volver al Paso 1 y verificar enlace a Login
    await page.getByTestId("button-registro-volver").click();
    await expect(page.getByTestId("link-login")).toBeVisible();

    saveJsonReport("e2e-scraped-register-wizard.json", {
      step1Fields,
      step2Fields,
    });
  });

  test("PA-09 [Scraper CRUD Clientes + Búsqueda]: Crea cliente sintético, scrapea tabla/búsqueda y limpia registro", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await expect(page.getByText(/Bienvenido,/i)).toBeVisible({ timeout: 20000 });

    await page.getByTestId("link-nav-clientes").click();
    await expect(page.getByText("Gestión de Clientes")).toBeVisible({
      timeout: 20000,
    });

    // Cambiar a pestaña "Crear Cliente"
    await page.getByRole("tab", { name: /Crear Cliente/i }).click();
    await expect(page.getByText("Crear nuevo cliente")).toBeVisible();

    // Scrapear todos los inputs del formulario de creación de cliente
    const clientFormInputs = await page.locator("input").evaluateAll((inputs) =>
      inputs.map((el) => ({
        id: el.id || null,
        type: el.getAttribute("type") || "text",
        required: el.hasAttribute("required"),
      }))
    );
    expect(clientFormInputs.length).toBeGreaterThanOrEqual(10);

    const uniqueSuffix = Date.now();
    const clientName = `Cliente Scraper ${uniqueSuffix}`;
    const clientEmail = `scraper_${uniqueSuffix}@atlas.local`;

    await page.locator("#rut-cliente-create").fill("76.543.210-K");
    await page.locator("#nombre-cliente-create").fill(clientName);
    await page.locator("#correo-cliente-create").fill(clientEmail);
    await page.locator("#telefono-cliente-create").fill("+56912345678");
    await page.locator("#crear-cliente-create").click();

    // Esperar retorno automático a la pestaña Listar y aparición en la tabla
    await expect(page.getByText(clientName)).toBeVisible({ timeout: 20000 });

    const token = await page.evaluate(() => localStorage.getItem("token"));
    const searchRes = await page.request.get(
      `${API_URL}/clientes/search?name=${encodeURIComponent(clientName)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    expect(searchRes.status()).toBe(200);
    const searchRows = await searchRes.json();
    const createdClient = searchRows.find((c) => c.nombre === clientName);
    expect(createdClient).toBeDefined();

    // Scrapear fila recién creada y limpiar vía diálogo de eliminación
    const deleteBtn = page.getByTestId(
      `button-cliente-eliminar-${createdClient.id}`
    );
    await expect(deleteBtn).toBeVisible();
    await deleteBtn.click();
    await page.getByTestId("button-cliente-eliminar-confirmar").click();
    await expect(page.getByText(clientName)).toHaveCount(0, { timeout: 20000 });

    saveJsonReport("e2e-scraped-client-crud.json", {
      formInputsCount: clientFormInputs.length,
      createdClientId: createdClient.id,
      searchMatches: searchRows.length,
    });
  });

  test("PA-10 [Scraper Contratos Detalle + Enlaces]: Extrae detalle de contrato y audita atributos rel en target='_blank'", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await page.getByTestId("link-nav-contratos").click();
    await expect(page.getByText("Gestión de Contratos")).toBeVisible({
      timeout: 20000,
    });
    await page.waitForSelector("table", { timeout: 20000 });

    const contractLinks = await page
      .locator('table tbody tr a[href*="/contratos/"]')
      .evaluateAll((links) =>
        links.map((a) => ({
          href: a.getAttribute("href"),
          target: a.getAttribute("target"),
          rel: a.getAttribute("rel"),
        }))
      );

    let detailScraped = null;
    if (contractLinks.length > 0) {
      const match = contractLinks[0].href.match(/\/contratos\/(\d+)\/file/);
      if (match) {
        const contractId = match[1];
        await page.goto(`${FRONTEND_URL}/contratos/${contractId}`);
        await expect(page.getByText(/Inicio:/i)).toBeVisible({ timeout: 15000 });
        detailScraped = await page.evaluate(() => ({
          url: window.location.pathname,
          paragraphs: Array.from(document.querySelectorAll("p, h6")).map((el) =>
            el.innerText.trim()
          ),
          fileLink:
            document.querySelector('a[href*="/file"]')?.getAttribute("rel") ||
            null,
        }));
      }
    }

    saveJsonReport("e2e-scraped-contracts-detail.json", {
      totalFileLinks: contractLinks.length,
      contractLinks,
      detailScraped,
    });

    expect(Array.isArray(contractLinks)).toBe(true);
  });

  test("PA-11 [Scraper Empresa y Perfil Usuario]: Navega desde /home y extrae formularios de edición", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await expect(page.getByText("Usuarios de la Empresa")).toBeVisible({
      timeout: 20000,
    });

    // Acceso rápido "Editar Empresa"
    await page.getByRole("button", { name: /Editar Empresa/i }).click();
    await page.waitForURL("**/empresas/*/editar", { timeout: 15000 });
    await expect(page.getByTestId("input-empresa-nombre")).toBeVisible();

    const empresaSnapshot = {
      nombre: await page.getByTestId("input-empresa-nombre").inputValue(),
      direccion: await page.getByTestId("input-empresa-direccion").inputValue(),
      telefono: await page.getByTestId("input-empresa-telefono").inputValue(),
      correo: await page.getByTestId("input-empresa-correo").inputValue(),
    };
    expect(empresaSnapshot.nombre.length).toBeGreaterThan(0);

    // Acceso "Editar cuenta" desde el Layout lateral
    await page.getByTestId("button-layout-editar-cuenta").click();
    await page.waitForURL("**/usuarios/*/editar", { timeout: 15000 });
    await expect(page.getByTestId("input-usuario-nombre")).toBeVisible();

    const usuarioSnapshot = {
      nombre_usuario: await page.getByTestId("input-usuario-nombre").inputValue(),
      correo: await page.getByTestId("input-usuario-correo").inputValue(),
      hasPasswordSection: await page
        .getByTestId("input-usuario-password")
        .isVisible(),
    };
    expect(usuarioSnapshot.hasPasswordSection).toBe(true);

    saveJsonReport("e2e-scraped-company-profile.json", {
      empresaSnapshot,
      usuarioSnapshot,
    });
  });

  test("PA-12 [Scraper Usuarios y Roles]: Extrae tabla de usuarios y formulario de creación en /usuarios", async ({
    page,
  }) => {
    await loginAs(page, "admin", "admin");
    await page.getByTestId("link-nav-usuarios").click();
    await expect(page.getByText("Gestión de Usuarios")).toBeVisible({
      timeout: 15000,
    });
    await page.waitForSelector("table", { timeout: 15000 });

    const usersTable = await page.locator("table tbody tr").evaluateAll((rows) =>
      rows.map((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
      )
    );
    expect(usersTable.length).toBeGreaterThanOrEqual(1);

    await page.getByRole("tab", { name: /Crear Usuario/i }).click();
    await expect(page.getByText("Crear nuevo usuario")).toBeVisible();
    const createUserInputs = await page
      .locator("input")
      .evaluateAll((els) => els.map((el) => el.getAttribute("type") || "text"));
    expect(createUserInputs.length).toBeGreaterThanOrEqual(3);

    saveJsonReport("e2e-scraped-users-and-forms.json", {
      usersCount: usersTable.length,
      usersTable,
      createUserInputs,
    });
  });

  test("PA-13 [Scraper Cabeceras HTTP y Exposición Swagger]: Audita headers de seguridad en Frontend y Backend", async ({
    request,
  }) => {
    const targets = [
      { name: "Frontend /", url: `${FRONTEND_URL}/` },
      { name: "Backend /", url: `${API_URL}/` },
      { name: "Backend /openapi.json", url: `${API_URL}/openapi.json` },
      { name: "Backend /docs/", url: `${API_URL}/docs/` },
    ];

    const requiredSecurityHeaders = [
      "content-security-policy",
      "x-frame-options",
      "x-content-type-options",
      "strict-transport-security",
      "referrer-policy",
    ];

    const auditResults = [];
    for (const target of targets) {
      const res = await request.get(target.url);
      const headers = res.headers();
      const missingHeaders = requiredSecurityHeaders.filter((h) => !headers[h]);
      auditResults.push({
        name: target.name,
        url: target.url,
        status: res.status(),
        server: headers["server"] || null,
        xPoweredBy: headers["x-powered-by"] || null,
        accessControlAllowOrigin: headers["access-control-allow-origin"] || null,
        missingSecurityHeaders: missingHeaders,
      });
    }

    saveJsonReport("http-headers-audit.json", {
      executedAt: new Date().toISOString(),
      auditResults,
    });

    expect(auditResults.every((r) => r.status >= 200 && r.status < 400)).toBe(
      true
    );
  });
});
