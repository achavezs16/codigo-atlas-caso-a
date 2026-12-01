const fs = require("fs");
const path = require("path");

const FRONTEND_URL = process.env.ATLAS_FRONTEND_URL || "http://localhost:3350";
const API_URL = process.env.ATLAS_API_URL || "http://localhost:4450";
const REPORTS_DIR = path.resolve(__dirname, "../reports");

async function loginAs(page, username = "admin", password = "admin") {
  await page.goto(`${FRONTEND_URL}/login`);
  await page.getByTestId("input-nombre-usuario").fill(username);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("button-login").click();
  // El backend simula 4s de latencia en /autenticacion/login y /metricas
  await page.waitForURL("**/home", { timeout: 25000 });
}

function decodeJwtPayload(token) {
  try {
    const [, payload] = token.split(".");
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function saveJsonReport(filename, data) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const filePath = path.join(REPORTS_DIR, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  return filePath;
}

module.exports = {
  FRONTEND_URL,
  API_URL,
  REPORTS_DIR,
  loginAs,
  decodeJwtPayload,
  saveJsonReport,
};
