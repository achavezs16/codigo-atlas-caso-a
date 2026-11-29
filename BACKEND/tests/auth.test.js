
jest.mock("../src/db", () => ({
  pool: {
    query: jest.fn(),
  },
}));

jest.mock("jsonwebtoken", () => ({
  sign: jest.fn(),
}));

const { pool } = require("../src/db");
const jwt = require("jsonwebtoken");
const authRouter = require("../src/routes/auth");

// Obtener el manejador original de la ruta POST /login
const loginHandler = authRouter.stack.find(
  (layer) =>
    layer.route?.path === "/login" &&
    layer.route?.methods?.post
).route.stack[0].handle;

// Simular la respuesta de Express
function createResponse() {
  const res = {};

  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);

  return res;
}

describe("Pruebas unitarias de autenticación - Atlas", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test("PU-01: Genera JWT con credenciales válidas", async () => {
    const req = {
      body: {
        nombre_usuario: "usuario_prueba",
        password: "password_prueba",
      },
    };

    const res = createResponse();

    pool.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            nombre_usuario: "usuario_prueba",
            contrasena_hash: "password_prueba",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 10, empresa_id: 2 }],
      })
      .mockResolvedValueOnce({
        rows: [],
      });

    jwt.sign.mockReturnValue("token-jwt-simulado");

    const execution = loginHandler(req, res);

    await jest.advanceTimersByTimeAsync(4000);
    await execution;

    expect(jwt.sign).toHaveBeenCalledWith(
      {
        usuarioId: 1,
        nombreUsuario: "usuario_prueba",
        empresaUsuarioId: 10,
        empresaId: 2,
      },
      expect.any(String),
      { expiresIn: "2h" }
    );

    expect(res.json).toHaveBeenCalledWith({
      token: "token-jwt-simulado",
    });

    expect(pool.query).toHaveBeenCalledTimes(3);

    expect(pool.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("INSERT INTO auditoria"),
      [
        "usuario_prueba",
        "LOGIN: usuario inició sesión",
      ]
    );
  });

  test("PU-02: Rechaza contraseña incorrecta", async () => {
    const req = {
      body: {
        nombre_usuario: "usuario_prueba",
        password: "incorrecta",
      },
    };

    const res = createResponse();

    pool.query.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          nombre_usuario: "usuario_prueba",
          contrasena_hash: "password_prueba",
        },
      ],
    });

    const execution = loginHandler(req, res);

    await jest.advanceTimersByTimeAsync(4000);
    await execution;

    expect(res.status).toHaveBeenCalledWith(401);

    expect(res.json).toHaveBeenCalledWith({
      error: "Credenciales inválidas",
    });

    expect(jwt.sign).not.toHaveBeenCalled();
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  test("PU-03: Rechaza usuario inexistente", async () => {
    const req = {
      body: {
        nombre_usuario: "usuario_inexistente",
        password: "password_prueba",
      },
    };

    const res = createResponse();

    pool.query.mockResolvedValueOnce({
      rows: [],
    });

    const execution = loginHandler(req, res);

    await jest.advanceTimersByTimeAsync(4000);
    await execution;

    expect(res.status).toHaveBeenCalledWith(401);

    expect(res.json).toHaveBeenCalledWith({
      error: "Credenciales inválidas",
    });

    expect(jwt.sign).not.toHaveBeenCalled();
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  test("PU-04: Controla errores de base de datos", async () => {
    const req = {
      body: {
        nombre_usuario: "usuario_prueba",
        password: "password_prueba",
      },
    };

    const res = createResponse();

    jest.spyOn(console, "error").mockImplementation(() => {});

    pool.query.mockRejectedValueOnce(
      new Error("Error de conexión simulado")
    );

    const execution = loginHandler(req, res);

    await jest.advanceTimersByTimeAsync(4000);
    await execution;

    expect(res.status).toHaveBeenCalledWith(500);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: "Error en login",
      })
    );

    expect(jwt.sign).not.toHaveBeenCalled();
  });
});
