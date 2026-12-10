// Captura real do jogo (render por software) — ferramenta opcional; ver tools/captura.sh.
// Verifica ANTES de salvar: quadros desenhados, contexto WebGL vivo, GPU sem crash.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = fileURLToPath(new URL('../../web/', import.meta.url));
const pw = await import(pathToFileURL(createRequire(web).resolve('@playwright/test')).href);
const chromium = pw.chromium ?? pw.default.chromium;

const arg = (nome, padrao) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : padrao;
};
const local = process.argv.includes('--local');
const semente = arg('--semente', '42');
const espera = Number(arg('--espera', '3000'));
const saida = arg('--saida', '/tmp/galapago-captura.png');
const largura = Number(arg('--largura', '390'));
const altura = Number(arg('--altura', '844'));
const qualidade = arg('--qualidade', '');
const publicada = 'https://jonathasptbr-gh.github.io/Projeto-Galapago/';

let servidor;
const encerrarServidor = () => {
  if (!servidor?.pid) return;
  try { process.kill(-servidor.pid, 'SIGTERM'); } catch { servidor.kill(); }
  servidor = undefined;
};
process.on('exit', encerrarServidor);
process.on('SIGINT', () => { encerrarServidor(); process.exit(130); });
let base = arg('--url', publicada);
if (local) {
  if (!existsSync(`${web}dist/index.html`)) {
    console.error('web/dist não existe: rode `cd web && pnpm build` antes de --local.');
    process.exit(2);
  }
  const porta = await new Promise((ok, falha) => {
    const s = createServer();
    s.once('error', falha);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
  // Grupo próprio: o pnpm abre o vite como filho e matar só o pnpm o deixaria órfão.
  servidor = spawn('pnpm', ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(porta), '--strictPort'],
    { cwd: web, stdio: 'ignore', detached: true });
  base = `http://127.0.0.1:${porta}/`;
  let subiu = false;
  for (let i = 0; i < 60 && !subiu; i++) {
    try { subiu = (await fetch(base)).ok; } catch { /* ainda subindo */ }
    if (!subiu) await new Promise((r) => setTimeout(r, 500));
  }
  if (!subiu) {
    encerrarServidor();
    console.error(`vite preview não respondeu em ${base} (build presente? porta livre?).`);
    process.exit(2);
  }
}
const url = new URL(base);
if (!url.searchParams.has('semente')) url.searchParams.set('semente', semente);
if (!url.searchParams.has('debug')) url.searchParams.set('debug', '1');
if (qualidade) url.searchParams.set('qualidade', qualidade);

const env = { ...process.env };
if (process.env.GALAPAGO_JITFIX) env.LD_PRELOAD = process.env.GALAPAGO_JITFIX;

const b = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
    '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
  env,
});
let codigo = 1;
try {
  const p = await b.newPage({ viewport: { width: largura, height: altura } });
  const erros = [];
  p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 200)); });
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript(() => {
    window.__capPerdas = 0;
    window.__capQuadros = 0;
    document.addEventListener('webglcontextlost', () => window.__capPerdas++, true);
    let g;
    Object.defineProperty(window, '__GALAPAGO__', {
      configurable: true,
      get() { return g; },
      set(v) {
        g = v;
        const o = v.pipeline.render.bind(v.pipeline);
        v.pipeline.render = (...a) => { window.__capQuadros++; return o(...a); };
      },
    });
  });
  await p.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await p.waitForFunction(
    () => window.__capQuadros >= 3 || window.__capPerdas || document.querySelector('#loading.err'),
    null, { timeout: 180_000 });
  await p.waitForTimeout(espera);
  const gpu = (await (await b.newBrowserCDPSession()).send('SystemInfo.getInfo')).gpu;
  const s = await p.evaluate(() => ({
    quadros: window.__capQuadros,
    perdas: window.__capPerdas,
    contextoPerdido: window.__GALAPAGO__?.pipeline.renderer.getContext().isContextLost(),
    draws: window.__GALAPAGO__?.pipeline.getStats().calls,
    triangulos: window.__GALAPAGO__?.pipeline.getStats().triangles,
  }));
  const crashes = gpu.auxAttributes?.processCrashCount ?? 0;
  const ok = s.quadros >= 3 && !s.perdas && !s.contextoPerdido && !crashes && s.triangulos > 2;
  await p.screenshot({ path: saida, timeout: 180_000 });
  console.log(JSON.stringify({ ok, ...s, crashesGpu: crashes, erros: erros.slice(0, 3), url: url.href, saida }));
  if (!ok) console.error('Captura salva, mas NÃO é confiável (ver campos acima). Veja docs/guias/web.md.');
  codigo = ok ? 0 : 1;
} finally {
  await b.close();
  encerrarServidor();
}
process.exit(codigo);
