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
// --na-agua: o lobo entra no lago mais próximo (vau de ~0,3 u) antes do print; --zoom F
// aproxima a câmera (F < 1 = mais perto). Serve para ver a água com a criatura dentro.
const naAgua = process.argv.includes('--na-agua');
const zoom = Number(arg('--zoom', '1'));
// --lobo X,Z: o lobo vai a esse ponto do mundo (a janela abre em volta dele) antes do print.
const lobo = arg('--lobo', '')?.split(',').map(Number);
// --cheia F (0..1): a cheia regional (A7e) começa em F — os rios e lagos sobem
// F × 15 cm e descem devagar (~150 s), o bastante para o print.
const cheia = Number(arg('--cheia', '0'));
// --estacao N (0 primavera … 3 inverno): o relógio pula para o dia 14 dessa estação, às 11 h.
const estacao = arg('--estacao', '');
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
// A origem da janela (múltipla de 16) deixa o ponto do --lobo perto do meio dela.
const origemLobo = lobo?.length === 2 ? lobo.map((v) => Math.round((v - 40) / 16) * 16) : null;
if (origemLobo) {
  url.searchParams.set('x', String(origemLobo[0]));
  url.searchParams.set('z', String(origemLobo[1]));
}

const env = { ...process.env };
if (process.env.GALAPAGO_JITFIX) env.LD_PRELOAD = process.env.GALAPAGO_JITFIX;

const b = await chromium.launch({
  channel: 'chromium',
  // GALAPAGO_CHROMIUM: Chromium já instalado (sessão na nuvem); vazio = o do Playwright.
  ...(process.env.GALAPAGO_CHROMIUM ? { executablePath: process.env.GALAPAGO_CHROMIUM } : {}),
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
  let aguaOk = null;
  if (naAgua || zoom !== 1 || origemLobo || cheia > 0 || estacao !== '') {
    aguaOk = await p.evaluate(({ naAgua, zoom, lobo, origemLobo, cheia, estacao }) => {
      const G = window.__GALAPAGO__;
      if (estacao !== '') G.tempo.pularPara({ estacao: Number(estacao), diaDaEstacao: 14, hora: 11 });
      let achou = !naAgua;
      if (origemLobo) {
        // A origem de agora: a janela pode ter andado durante a espera.
        const [ox, oz] = G.janela?.origem ?? origemLobo;
        G.corpo.pos.x = (lobo[0] - ox) * 32;
        G.corpo.pos.y = (lobo[1] - oz) * 32;
      }
      if (naAgua) {
        // Célula com ~0,3 u de água e vizinhança toda molhada, a mais próxima do lobo (px da sim = célula × 32).
        const a = G.agua;
        const ox = G.corpo.pos.x / 32, oz = G.corpo.pos.y / 32;
        let dmin = Infinity, melhor = null;
        for (let z = 2; z < a.altura - 2; z++) for (let x = 2; x < a.largura - 2; x++) {
          if (Math.abs(a.agua[z * a.largura + x] - 0.3) > 0.04) continue;
          let molhado = true;
          for (let dz = -2; dz <= 2 && molhado; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (a.agua[(z + dz) * a.largura + x + dx] < 0.03) { molhado = false; break; }
          }
          const d = molhado ? Math.hypot(x + 0.5 - ox, z + 0.5 - oz) : Infinity;
          if (d < dmin) { dmin = d; melhor = [x, z]; }
        }
        if (melhor) { G.corpo.pos.x = (melhor[0] + 0.5) * 32; G.corpo.pos.y = (melhor[1] + 0.5) * 32; achou = true; }
      }
      // Depois da busca do vau (a cheia muda os níveis que ela procura).
      if (cheia > 0 && G.agua) {
        G.agua.cheia = cheia;
        G.agua.aplicarCheia(cheia * 0.15);
      }
      if (zoom !== 1) G.rig.zoomBy(zoom);
      return achou;
    }, { naAgua, zoom, lobo, origemLobo, cheia, estacao });
    // Dois quadros para o corpo chegar ao lugar novo, a câmera vai até ele e mais dois quadros.
    const q0 = await p.evaluate(() => window.__capQuadros);
    await p.waitForFunction((n) => window.__capQuadros >= n + 2, q0, { timeout: 180_000 });
    const q1 = await p.evaluate(() => window.__capQuadros);
    await p.evaluate(() => {
      const G = window.__GALAPAGO__;
      const r = G.world.wolf.root.position;
      G.rig.focusOn(r.x, r.y + G.world.wolf.foot + 0.55, r.z);
    });
    await p.waitForFunction((n) => window.__capQuadros >= n + 2, q1, { timeout: 180_000 });
  }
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
  console.log(JSON.stringify({ ok, ...s, ...(aguaOk === null ? {} : { naAgua: aguaOk }), crashesGpu: crashes, erros: erros.slice(0, 3), url: url.href, saida }));
  if (!ok) console.error('Captura salva, mas NÃO é confiável (ver campos acima). Veja docs/guias/web.md.');
  codigo = ok ? 0 : 1;
} finally {
  await b.close();
  encerrarServidor();
}
process.exit(codigo);
