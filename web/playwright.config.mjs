import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// O runner escolhe uma porta livre e é dono do preview (inclusive do encerramento).
const port = process.env.GALAPAGO_E2E_PORT ?? await new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close((error) => error ? reject(error) : resolve(port));
  });
});
// O config também é carregado no worker de teste: todos usam a MESMA porta.
process.env.GALAPAGO_E2E_PORT = String(port);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.mjs',
  // Recusa o `dist/` de outro código.
  globalSetup: './e2e/build_em_dia.mjs',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  // O CI renderiza por SOFTWARE (SwiftShader): um quadro pode levar ~3 s e cada
  // evento de entrada espera um quadro. O run 75 estourou 180 s por lentidão do
  // runner (o run 74, igual, levou 2,3 min). Margem para o runner lento, sem
  // afrouxar nenhuma asserção. 2026-12-16: o mapa de sombra do lote 12
  // (4608×3904) levou o smoke de 3,4 para 4,5 min e, num runner lento (run
  // 509), a 7 min; 420 s cortava. 2026-12-17: o
  // smoke e o sombra_teto inteiros chegaram a 9,2 min no runner: 15 min. Hoje o mais longo leva ~5.
  timeout: 900_000,
  expect: { timeout: 45_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    // Só ações, console e rede, mais a captura final da falha: copiar a página a cada ação leva o teste que
    // desenha de 31 para 49 s. Para ver a página passo a passo, repita o teste com `--trace on`.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false },
    screenshot: 'only-on-failure',
    launchOptions: {
      // Chromium já instalado na máquina (ex.: sessão na nuvem, cuja revisão
      // difere da fixada pelo @playwright/test); vazio = o do Playwright.
      ...(process.env.GALAPAGO_CHROMIUM ? { executablePath: process.env.GALAPAGO_CHROMIUM } : {}),
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `pnpm exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
