import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '60s', target: 200 },
    { duration: '600s', target: 200 },
    { duration: '60s', target: 0 },
  ],

  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
  },
};

const BASE_URL = 'http://host.docker.internal:4450';

const TOKEN = __ENV.ATLAS_TOKEN;

if (!TOKEN) {
  throw new Error('Se requiere la variable de entorno ATLAS_TOKEN');
}

export default function () {
  const response = http.get(
    `${BASE_URL}/clientes/search?name=Cliente`,
    {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
      },
    }
  );

  check(response, {
    'HTTP 200': (r) => r.status === 200,
    'respuesta valida': (r) => r.body && r.body.length > 0,
  });

  sleep(1);
}
