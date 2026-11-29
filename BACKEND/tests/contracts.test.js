
jest.mock("../src/db", () => ({
  pool: {
    query: jest.fn(),
  },
}));

jest.mock("jsonwebtoken", () => ({
  verify: jest.fn(),
}));

const { pool } = require("../src/db");
const jwt = require("jsonwebtoken");
const contractsRouter = require("../src/routes/contracts");

const estadosHandler = contractsRouter.stack.find(
  (layer) =>
    layer.route?.path === "/estados" &&
    layer.route?.methods?.get
).route.stack[0].handle;

function createResponse() {
  const res = {};

  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);

  return res;
}

describe("Pruebas unitarias de contratos - Atlas", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-11-29T12:00:00Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test("PU-05: Rechaza consulta sin autenticación", async () => {
    const req = {
      headers: {},
    };

    const res = createResponse();

    await estadosHandler(req, res);

    expect(res.status).toHaveBeenCalledWith(401);

    expect(res.json).toHaveBeenCalledWith({
      error: "No autorizado",
      glosa: "Token inválido o sin empresa asociada",
    });

    expect(pool.query).not.toHaveBeenCalled();
    expect(jwt.verify).not.toHaveBeenCalled();
  });

  test("PU-06: Clasifica correctamente los estados de contratos", async () => {
    const req = {
      headers: {
        authorization: "Bearer token-simulado",
      },
    };

    const res = createResponse();

    jwt.verify.mockReturnValue({
      usuarioId: 1,
      empresaId: 2,
    });

    pool.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 101,
            titulo: "Contrato por vencer",
            fecha_fin: "2026-12-10",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 102,
            titulo: "Contrato vencido",
            fecha_fin: "2026-11-20",
          },
        ],
      });

    await estadosHandler(req, res);

    expect(pool.query).toHaveBeenCalledTimes(2);

    expect(pool.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("c.fecha_fin <= $3"),
      [2, "2026-11-29", "2026-12-29"]
    );

    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("c.fecha_fin < $2"),
      [2, "2026-11-29"]
    );

    expect(res.json).toHaveBeenCalledWith([
      {
        id: 101,
        titulo: "Contrato por vencer",
        fecha_fin: "2026-12-10",
        estado: "por_vencer",
      },
      {
        id: 102,
        titulo: "Contrato vencido",
        fecha_fin: "2026-11-20",
        estado: "vencido",
      },
    ]);
  });
});
