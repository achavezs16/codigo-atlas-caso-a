
# Imagen de Node consistente con el entorno local y CI
FROM node:24.15.0-bookworm AS node-runtime

# Entorno de pruebas con navegadores Playwright
FROM mcr.microsoft.com/playwright:v1.51.1-noble

WORKDIR /workspace

# Incorporar la versión de Node utilizada en CI
COPY --from=node-runtime /usr/local/ /usr/local/

# Herramientas auxiliares
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    curl socat jq && \
    rm -rf /var/lib/apt/lists/*

# Fijar versión de npm y verificar entorno
RUN npm install -g npm@11.12.1 && \
    node --version && \
    npm --version

# Dependencias Backend
COPY BACKEND/package.json BACKEND/package-lock.json ./BACKEND/
RUN cd /workspace/BACKEND && npm ci

# Dependencias Frontend
COPY FRONTEND/package.json FRONTEND/package-lock.json ./FRONTEND/
RUN cd /workspace/FRONTEND && npm ci

# Dependencias de pruebas automatizadas
COPY AUTOMATED_TESTS/package.json AUTOMATED_TESTS/package-lock.json ./AUTOMATED_TESTS/
RUN cd /workspace/AUTOMATED_TESTS && npm ci

# Código fuente y pruebas
COPY BACKEND/src ./BACKEND/src
COPY BACKEND/tests ./BACKEND/tests
COPY BACKEND/sql ./BACKEND/sql

COPY FRONTEND/src ./FRONTEND/src
COPY FRONTEND/tests ./FRONTEND/tests
COPY FRONTEND/*.js ./FRONTEND/

# Configuración de herramientas de testing
COPY AUTOMATED_TESTS/jest.security.config.js \
     AUTOMATED_TESTS/jest.zap.config.js \
     AUTOMATED_TESTS/playwright.config.js \
     ./AUTOMATED_TESTS/

# Suites y scripts
COPY AUTOMATED_TESTS/security ./AUTOMATED_TESTS/security
COPY AUTOMATED_TESTS/e2e-scraper ./AUTOMATED_TESTS/e2e-scraper
COPY AUTOMATED_TESTS/scripts ./AUTOMATED_TESTS/scripts
COPY AUTOMATED_TESTS/zap ./AUTOMATED_TESTS/zap

# Configuración del entorno de ejecución
ENV WORKSPACE_DIR=/workspace
ENV REPORTS_DIR=/workspace/AUTOMATED_TESTS/reports

# Normalizar scripts y preparar directorio de evidencias
RUN sed -i 's/\r$//' /workspace/AUTOMATED_TESTS/scripts/*.sh && \
    chmod +x /workspace/AUTOMATED_TESTS/scripts/*.sh && \
    mkdir -p /workspace/AUTOMATED_TESTS/reports

CMD ["/workspace/AUTOMATED_TESTS/scripts/run-all-tests.sh"]
