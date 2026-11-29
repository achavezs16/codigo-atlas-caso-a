import http from 'k6/http';
import { check } from 'k6';

const TOKEN = __ENV.ATLAS_TOKEN;

if (!TOKEN) {
  throw new Error('Se requiere la variable de entorno ATLAS_TOKEN');
}

export default function () {
  const res = http.get(
    'http://host.docker.internal:4450/clientes/search?name=Cliente',
    {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
      },
    }
  );

  check(res, {
    'HTTP 200': (r) => r.status === 200,
    'respuesta valida': (r) => r.body && r.body.length > 0,
  });
}
