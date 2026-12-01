const fs = require("fs");
const path = require("path");

describe("Pruebas de Seguridad Automatizadas - Frontend Atlas (CWE / OWASP)", () => {
  const authContextPath = path.resolve(
    __dirname,
    "../../FRONTEND/src/context/AuthContext.jsx"
  );
  const loginPath = path.resolve(
    __dirname,
    "../../FRONTEND/src/pages/auth/Login.jsx"
  );
  const contratosTabListPath = path.resolve(
    __dirname,
    "../../FRONTEND/src/pages/contratos/ContratosTabList.jsx"
  );

  const authContextSource = fs.readFileSync(authContextPath, "utf8");
  const loginSource = fs.readFileSync(loginPath, "utf8");
  const contratosTabListSource = fs.readFileSync(contratosTabListPath, "utf8");

  test("PS-10 [CWE-269]: AuthContext no debe asignar 'administrador' por defecto ni exponer setRole mutable", () => {
    // Relacionado con PU-12: fallback inseguro a "administrador" y exposición de setRole
    expect(authContextSource).not.toMatch(/\|\|\s*["']administrador["']/);
    expect(authContextSource).not.toMatch(/setRole\s*,/);
  });

  test("PS-11 [CWE-922]: logout() debe limpiar completamente la clave 'role' de localStorage", () => {
    const logoutBlock = authContextSource.match(
      /const logout\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\};/
    );
    expect(logoutBlock).not.toBeNull();
    // Hallazgo esperado: logout() elimina 'token' y 'user', pero deja 'role' persistido en localStorage
    expect(logoutBlock[0]).toMatch(/localStorage\.removeItem\(\s*["']role["']\s*\)/);
  });

  test("PS-12 [CWE-200 / CWE-798]: Pantalla de Login no debe exponer credenciales predeterminadas en el DOM", () => {
    // Hallazgo esperado: Login.jsx contiene tabla "Usuarios predeterminados" con admin/admin y editor/editor
    expect(loginSource).not.toMatch(/Usuarios predeterminados/i);
    expect(loginSource).not.toMatch(/<TableCell>admin<\/TableCell>/);
  });

  test("PS-13 [CWE-1022]: Enlaces externos con target='_blank' deben incluir rel='noopener noreferrer'", () => {
    const hasTargetBlank = /target=["']_blank["']/.test(contratosTabListSource);
    expect(hasTargetBlank).toBe(true);
    // Hallazgo esperado: usa rel="noreferrer" sin "noopener" explícito o viceversa
    expect(contratosTabListSource).toMatch(/rel=["'][^"']*noopener[^"']*["']/);
  });
});
