const fs = require("fs");
const path = require("path");
const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");

// Mockear la conexión a PostgreSQL para ejecutar las pruebas de seguridad sin BD activa
jest.mock("../../BACKEND/src/db", () => ({
  pool: {
    query: jest.fn(),
  },
}));

const { pool } = require("../../BACKEND/src/db");
const authRouter = require("../../BACKEND/src/routes/auth");
const contractsRouter = require("../../BACKEND/src/routes/contracts");
const usersRouter = require("../../BACKEND/src/routes/users");
const auditRouter = require("../../BACKEND/src/routes/audit");
const rolesRouter = require("../../BACKEND/src/routes/roles");
const empresasRouter = require("../../BACKEND/src/routes/empresas");
const empresaUsuariosRouter = require("../../BACKEND/src/routes/empresa_usuarios");

function buildTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/autenticacion", authRouter);
  app.use("/contratos", contractsRouter);
  app.use("/usuarios", usersRouter);
  app.use("/auditoria", auditRouter);
  app.use("/roles", rolesRouter);
  app.use("/empresas", empresasRouter);
  app.use("/empresa-usuarios", empresaUsuariosRouter);
  return app;
}

describe("Pruebas de Seguridad Automatizadas - Backend Atlas (OWASP / CWE)", () => {
  let app;

  beforeEach(() => {
    jest.resetAllMocks();
    app = buildTestApp();
  });

  test("PS-01 [CWE-256]: Registro de usuario debe almacenar contraseña hasheada, no texto plano", async () => {
    const passwordPlana = "ClaveSuperSecreta123!";

    pool.query.mockImplementation(async (sql, params) => {
      return {
        rows: [
          {
            id: 10,
            nombre_usuario: params[0],
            correo: params[2],
            created_at: new Date().toISOString(),
          },
        ],
      };
    });

    await request(app).post("/usuarios").send({
      nombre_usuario: "usuario_seguro",
      contrasena_hash: passwordPlana,
      correo: "seguro@atlas.cl",
    });

    expect(pool.query).toHaveBeenCalled();
    const [, params] = pool.query.mock.calls[0];
    const valorAlmacenado = params[1];

    // Hallazgo esperado en Atlas: guarda la contraseña en texto plano sin bcrypt/argon2
    expect(valorAlmacenado).not.toBe(passwordPlana);
  });

  test("PS-02 [CWE-798]: No debe aceptar tokens firmados con secreto débil predeterminado ('inseguro')", async () => {
    const tokenForjado = jwt.sign(
      { usuarioId: 999, nombreUsuario: "atacante", empresaId: 1 },
      "inseguro",
      { expiresIn: "1h" }
    );

    pool.query.mockResolvedValue({ rows: [] });

    const res = await request(app)
      .get("/contratos")
      .set("Authorization", `Bearer ${tokenForjado}`);

    // Hallazgo esperado si JWT_SECRET no está definido: acepta firma con 'inseguro'
    expect(res.status).toBe(401);
  });

  test("PS-03 [CWE-306]: Endpoints críticos de contratos deben exigir autenticación", async () => {
    pool.query.mockResolvedValue({
      rows: [
        {
          id: 1,
          cliente_id: 1,
          titulo: "Contrato confidencial",
          document: Buffer.from("%PDF-1.4"),
        },
      ],
    });

    const getById = await request(app).get("/contratos/1");
    const getFile = await request(app).get("/contratos/1/file");
    const delRes = await request(app).delete("/contratos/1");

    // Hallazgo esperado: GET /:id, GET /:id/file y DELETE /:id responden 200 sin token
    expect(getById.status).toBe(401);
    expect(getFile.status).toBe(401);
    expect(delRes.status).toBe(401);
  });

  test("PS-04 [CWE-306]: Endpoints de usuarios, roles, empresas y auditoría deben exigir autenticación", async () => {
    pool.query.mockResolvedValue({ rows: [{ id: 1, nombre: "admin" }] });

    const endpointsSinAuth = await Promise.all([
      request(app).get("/usuarios/1"),
      request(app).delete("/usuarios/1"),
      request(app).get("/roles"),
      request(app).post("/roles").send({ nombre: "superadmin" }),
      request(app).get("/empresas"),
      request(app).get("/auditoria"),
      request(app).get("/empresa-usuarios/1"),
    ]);

    for (const res of endpointsSinAuth) {
      // Hallazgo esperado: responden 200/201 sin cabecera Authorization
      expect(res.status).toBe(401);
    }
  });

  test("PS-05 [CWE-639 / IDOR]: Un usuario de empresa 1 no debe poder consultar ni eliminar contratos de empresa 2", async () => {
    const secret = process.env.JWT_SECRET || "inseguro";
    const tokenEmpresa1 = jwt.sign(
      { usuarioId: 10, nombreUsuario: "user_emp1", empresaId: 1 },
      secret,
      { expiresIn: "1h" }
    );

    // Simula contrato existente perteneciente a empresa 2
    pool.query.mockResolvedValue({
      rows: [{ id: 55, cliente_id: 99, titulo: "Contrato Empresa 2" }],
    });

    const resGet = await request(app)
      .get("/contratos/55")
      .set("Authorization", `Bearer ${tokenEmpresa1}`);

    // Hallazgo esperado: GET /contratos/:id no filtra por empresaId del token
    expect([403, 404]).toContain(resGet.status);
  });

  test("PS-06 [CWE-269]: JWT de autenticación debe incluir el rol del usuario para validación RBAC en servidor", async () => {
    pool.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 2,
            nombre_usuario: "editor",
            contrasena_hash: "editor",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 20, empresa_id: 1, rol_id: 2 }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post("/autenticacion/login")
      .send({ nombre_usuario: "editor", password: "editor" });

    expect(res.status).toBe(200);
    const decoded = jwt.decode(res.body.token);

    // Hallazgo esperado: el token emitido no incluye rol/rol_id
    expect(decoded.rol || decoded.role || decoded.rol_id).toBeDefined();
  }, 15000);

  test("PS-09 [CWE-434]: Carga de archivos en contratos debe restringir tipo MIME y tamaño máximo", () => {
    const contractsSource = fs.readFileSync(
      path.resolve(__dirname, "../../BACKEND/src/routes/contracts.js"),
      "utf8"
    );

    // Hallazgo esperado: multer({ storage }) sin fileFilter ni limits.fileSize
    expect(contractsSource).toMatch(/fileFilter/);
    expect(contractsSource).toMatch(/limits\s*:/);
  });

  test("PS-07 [CWE-209]: Respuestas de error 500 no deben exponer mensajes internos de BD en 'glosa'", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    pool.query.mockRejectedValueOnce(
      new Error('relation "usuarios" violates constraint "usuarios_pkey" at 10.0.0.5:5432')
    );

    const res = await request(app).get("/roles");

    expect(res.status).toBe(500);
    // Hallazgo esperado: expone detalle interno de PostgreSQL en res.body.glosa
    expect(res.body.glosa || "").not.toMatch(/relation|constraint|5432/i);
    console.error.mockRestore();
  });

  test("PS-08 [CWE-798 / CWE-942]: Código fuente y .env no deben contener secretos hardcodeados ni CORS abierto", () => {
    const appSource = fs.readFileSync(
      path.resolve(__dirname, "../../BACKEND/src/app.js"),
      "utf8"
    );
    const rootEnv = fs.readFileSync(
      path.resolve(__dirname, "../../.env"),
      "utf8"
    );

    // Hallazgo 1: CORS sin restringir orígenes -> app.use(cors())
    expect(appSource).not.toMatch(/app\.use\(\s*cors\(\s*\)\s*\)/);
    // Hallazgo 2: JWT_SECRET versionado en .env dentro del repositorio
    expect(rootEnv).not.toMatch(/JWT_SECRET=[a-f0-9]{32,}/i);
  });
});
