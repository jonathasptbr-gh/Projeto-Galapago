// O navegador das ferramentas de captura e de contagem (`tools/captura/`,
// `web/bench/visibilidade_censo.mjs`): o `vite preview` do `web/dist` numa
// porta livre e o Chromium com a GPU por software (SwiftShader).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../web/', import.meta.url));

/**
 * Sobe o `vite preview` e devolve o endereço dele, com a barra no fim. O
 * servidor morre com este processo (fim, erro ou sinal). Sem o build ou sem
 * resposta em ~30 s, avisa e sai com 2. `dist`: outra pasta de build.
 */
export async function abrirPreview(dist = `${web}dist`) {
  if (!existsSync(`${dist}/index.html`)) {
    console.error(`${dist} não existe: rode \`cd web && pnpm build\` antes.`);
    process.exit(2);
  }
  const porta = await new Promise((ok, falha) => {
    const s = createServer();
    s.once('error', falha);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
  // `--bypass-lock`: a porta é só desta ferramenta, e o vite recusaria abrir ao lado de outro preview (até o da anterior, saindo).
  // Grupo próprio: o pnpm abre o vite como filho e matar só o pnpm o deixaria órfão.
  const servidor = spawn('pnpm', ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(porta), '--strictPort', '--bypass-lock', '--outDir', dist],
    { cwd: web, stdio: 'ignore', detached: true });
  servidor.unref();
  process.on('exit', () => { try { process.kill(-servidor.pid, 'SIGTERM'); } catch { /* já saiu */ } });
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, () => process.exit(130));
  const base = `http://127.0.0.1:${porta}/`;
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(base)).ok) return base; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error(`vite preview não respondeu em ${base} (build presente? porta livre?).`);
  process.exit(2);
}

/** Abre o Chromium: o de `GALAPAGO_CHROMIUM` (já instalado, sessão na nuvem) ou o do Playwright. */
export function abrirChromium() {
  const { chromium } = createRequire(web)('@playwright/test');
  const env = { ...process.env };
  // O shim do JIT (`tools/captura.sh`), para o proot/Android.
  if (env.GALAPAGO_JITFIX) env.LD_PRELOAD = env.GALAPAGO_JITFIX;
  return chromium.launch({
    channel: 'chromium',
    ...(env.GALAPAGO_CHROMIUM ? { executablePath: env.GALAPAGO_CHROMIUM } : {}),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
    env,
  });
}
