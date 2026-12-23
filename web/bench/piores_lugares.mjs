// DP1 — os piores lugares do mundo para o desenho, achados por medida. Duas metades:
//
//   node bench/piores_lugares.mjs varrer --pasta P [--semente N] [--de x,z --ate x,z] [--sortear N]
//     em Node: prepara as janelas do retângulo (ou N sorteadas) em processos paralelos e guarda
//     em P as medidas de cada célula (`custo_do_lugar.ts`).
//   node bench/piores_lugares.mjs ordenar --pasta P [--semente N] [--quantos 5]
//     em Node: os piores pontos de cada motivo, com o giro da câmera, e os percentis do peso.
//   node bench/piores_lugares.mjs medir --pontos arq.json [--partes instancias,tela] [--largura 412 --altura 915]
//     no navegador (depois de `pnpm build`): chamadas, triângulos e, com `tela`, fragmentos por
//     categoria de cada ponto. Sem GPU: contagem vale, tempo não.
//
//   node bench/piores_lugares.mjs comparar [--base origin/main] [--tela] [--so mata,margem]
//     o custo do lote nos piores lugares contra a base, antes de publicar: chamadas, triângulos,
//     preparo e peso em Node e, com `--tela`, a sobreposição (fragmentos por pixel). ~3 min; com `--tela`, ~8. Refaz o `dist`:
//     não rode com um e2e em curso.
//
// Fora do CI. As opções do mundo são as do MAPA DE TESTES (`opcoes` em `dados/mapa_testes.json`).
import { execFileSync, fork } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url)), WEB = join(AQUI, '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const cfg = JSON.parse(readFileSync(join(WEB, '../dados/mapa_testes.json'), 'utf8'));
const semente = Number(arg('semente', cfg.semente)), pasta = arg('pasta', null), JANELA = 80, PROCESSOS = 4;
const nomeDe = (x, z) => join(pasta, `${semente}_${x}_${z}.bin`);

/** O código do jogo em Node, com as opções do ensaio ligadas. */
async function carregar() {
  const { createServer } = await import('vite');
  const s = await createServer({
    root: WEB, configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  const [custo, opcoes] = [await s.ssrLoadModule('/bench/custo_do_lugar.ts'), await s.ssrLoadModule('/bench/opcoes_do_mundo.ts')];
  opcoes.ligarOpcoesDoMundo(cfg.opcoes);
  const { lugarDoRelevo } = await s.ssrLoadModule('/src/sim/mapa/lugares_relevo.ts');
  return { ...custo, lugarDoRelevo, fechar: () => s.close() };
}

if (process.argv[2] === 'filho') {
  const m = await carregar();
  process.on('message', ([x, z]) => {
    const g = m.gradeDaJanela(x, z, semente), cab = Float32Array.of(g.x0, g.z0, g.lado, g.ms);
    writeFileSync(nomeDe(x, z), Buffer.concat([cab, g.v, g.livre].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
    process.send('pronto');
  });
  process.send('pronto');
}

function varrer() {
  mkdirSync(pasta, { recursive: true });
  const par = (k, d) => arg(k, d).split(',').map(Number), [ax, az] = par('de', '-640,-640'), [bx, bz] = par('ate', '640,640');
  let fila = [];
  for (let z = Math.floor(az / JANELA) * JANELA; z < bz; z += JANELA) for (let x = Math.floor(ax / JANELA) * JANELA; x < bx; x += JANELA) fila.push([x, z]);
  const n = Number(arg('sortear', 0));
  if (n) fila = fila.map((p, i) => [Math.imul(i + 1, 2654435761) >>> 0, p]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, p]) => p);
  fila = fila.filter(([x, z]) => !existsSync(nomeDe(x, z)));
  const total = fila.length;
  console.error(`${total} janelas, semente ${semente}`);
  for (let k = 0; k < Math.min(PROCESSOS, total); k++) {
    const f = fork(fileURLToPath(import.meta.url), ['filho', '--pasta', pasta, '--semente', String(semente)]);
    f.on('message', () => { const p = fila.shift(); if (p) f.send(p); else f.kill(); });
    f.on('exit', (c) => { if (c) process.exitCode = 1; });
  }
}

/** Os motivos: a nota de um ponto e o que ele precisa ter à vista. */
const MOTIVOS = {
  peso: (c, p) => p,
  mata: (c, p) => (c.arvores >= 3 && c.agua === 0 ? p : 0),
  salgueiro: (c, p) => (c.salgueiros >= 1 ? p : 0),
  outono: (c, p) => (c.agua === 0 ? c.folhas : 0),
  junco: (c, p) => (c.agua >= 6 && c.boia >= 1 ? c.junco * 0.02 + p : 0),
  cachoeira: (c, p) => (c.queda > 1.5 ? c.queda + p : 0),
  rochas: (c, p) => c.rocha_tri + c.pedrisco * 20,
  urze: (c, p) => (c.urze >= 10 ? c.urze + p : 0),
  leve: (c, p) => (c.agua === 0 ? 100 - p : 0),
};

/** As janelas varridas da semente, e a que tem o ponto. */
function abrirGrades(N) {
  const grades = new Map();
  for (const n of readdirSync(pasta).filter((n) => n.startsWith(`${semente}_`))) {
    const b = readFileSync(join(pasta, n)), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), [x0, z0, lado, ms] = new Float32Array(a, 0, 4), q = lado * lado;
    grades.set(`${x0},${z0}`, { x0, z0, lado, ms, v: new Float32Array(a, 16, q * N), livre: new Uint8Array(a, 16 + q * N * 4, q) });
  }
  return { grades, em: (x, z) => grades.get(`${Math.floor(x / JANELA) * JANELA},${Math.floor(z / JANELA) * JANELA}`) ?? null };
}

/** Um caminho livre entre dois pontos (sem água, tronco, pedra nem ladeira), um ponto a cada ~8 u. */
async function caminho() {
  const m = await carregar(), { em } = abrirGrades(m.MEDIDAS.length), C = m.CELULA;
  const par = (k) => arg(k, '').split(',').map((v) => Math.floor(Number(v) / C)), [ax, az] = par('de'), [bx, bz] = par('ate');
  const livre = (i, j) => { const x = (i + 0.5) * C, z = (j + 0.5) * C, g = em(x, z); return !!g && g.livre[Math.floor((z - g.z0) / C) * g.lado + Math.floor((x - g.x0) / C)] === 1; };
  if (!livre(ax, az) || !livre(bx, bz)) throw new Error('as pontas precisam estar no seco e no manso');
  const veio = new Map([[`${ax},${az}`, null]]), fila = [[ax, az]];
  for (let k = 0; k < fila.length && !veio.has(`${bx},${bz}`); k++) {
    const [i, j] = fila[k];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = i + di, b = j + dj;
      if (veio.has(`${a},${b}`) || !livre(a, b) || !livre(a, j) || !livre(i, b)) continue;
      veio.set(`${a},${b}`, [i, j]);
      fila.push([a, b]);
    }
  }
  const volta = [];
  for (let p = veio.has(`${bx},${bz}`) ? [bx, bz] : null; p; p = veio.get(`${p[0]},${p[1]}`)) volta.push([(p[0] + 0.5) * C, (p[1] + 0.5) * C]);
  volta.reverse();
  console.log(JSON.stringify(volta.filter((_, i) => i % 4 === 0 || i === volta.length - 1)));
  await m.fechar();
  process.exit(volta.length ? 0 : 1);
}

async function ordenar() {
  const m = await carregar(), { grades, em } = abrirGrades(m.MEDIDAS.length);
  const quantos = Number(arg('quantos', 5)), achados = Object.fromEntries(Object.keys(MOTIVOS).map((k) => [k, []])), pesos = [];
  const P = 4;
  for (const g of grades.values()) for (let z = g.z0 + 1; z < g.z0 + JANELA; z += P) for (let x = g.x0 + 1; x < g.x0 + JANELA; x += P) {
    let maior = 0;
    for (let k = 0; k < 4; k++) {
      const yaw = (k * Math.PI) / 4, v = m.custoNaVista(em, x, z, yaw, m.QUADROS_DA_VISTA.em_pe);
      if (v.celulas < 45) continue;
      const peso = m.pesoDe(v.custo, v.celulas);
      maior = Math.max(maior, peso);
      for (const [motivo, nota] of Object.entries(MOTIVOS)) {
        const n = nota(v.custo, peso), l = achados[motivo];
        if (n > 0) l.push({ n, x, z, yaw, peso, c: v.custo, g });
        if (l.length > 6000) achados[motivo] = l.sort((a, b) => b.n - a.n).slice(0, 1500);
      }
    }
    if (maior) pesos.push(maior);
  }
  pesos.sort((a, b) => a - b);
  const pc = (q) => Number(pesos[Math.min(pesos.length - 1, Math.floor(pesos.length * q))].toFixed(2)), ms = [...grades.values()].map((g) => g.ms).sort((a, b) => a - b);
  const r = { semente, janelas: grades.size, peso: { p50: pc(0.5), p90: pc(0.9), p99: pc(0.99), maior: pc(1) }, preparo_ms: { p50: Math.round(ms[ms.length >> 1]), maior: Math.round(ms.at(-1)) }, motivos: {} };
  for (const [motivo, l] of Object.entries(achados)) {
    const s = [];
    for (const p of l.sort((a, b) => b.n - a.n)) {
      if (s.length >= quantos) break;
      if (s.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 40)) continue;
      // A vista é simétrica: dos dois giros opostos, o que deixa a câmera livre.
      const yaw = [p.yaw, p.yaw + Math.PI].find((y) => m.serveDeEstacao(p.g, p.x, p.z, y, semente));
      if (yaw === undefined) continue;
      s.push({ x: p.x, z: p.z, yaw: Number(yaw.toFixed(3)), peso: Number(p.peso.toFixed(2)), ...Object.fromEntries(Object.entries(p.c).filter(([, v]) => v).map(([k, v]) => [k, Math.round(v * 10) / 10])) });
    }
    r.motivos[motivo] = s;
  }
  // O relevo não é soma de células: os lugares do TELEPORTE, do mais pesado ao mais leve.
  for (const forma of ['barranco', 'ravina']) {
    const vistos = [];
    for (let k = 0; k < 40; k++) {
      const l = m.lugarDoRelevo(forma, semente, { x: 0, z: 0 }, vistos), yaw = l && Math.atan2(-l.olhar[0], -l.olhar[1]);
      if (!l) break;
      const v = m.custoNaVista(em, l.x, l.z, yaw, m.QUADROS_DA_VISTA.em_pe);
      vistos.push({ x: l.x, z: l.z, yaw: Number(yaw.toFixed(3)), alto: Number(l.alto.toFixed(1)), peso: v.celulas < 45 ? 0 : Number(m.pesoDe(v.custo, v.celulas).toFixed(2)) });
    }
    r.motivos[forma] = vistos.sort((a, b) => b.peso - a.peso).slice(0, quantos);
  }
  console.log(JSON.stringify(r, null, 1));
  await m.fechar();
  process.exit(0);
}

/** O jogo no mundo de ensaio, sem desenhar de verdade: `{ p, visitar(lugar, partes) }`. */
async function medir() {
  const { abrirChromium, abrirPreview } = await import('../../tools/navegador.mjs'), { semDesenho, desenhar } = await import('../e2e/sem_desenho.mjs');
  const pontos = arg('pontos', null), lista = pontos ? JSON.parse(readFileSync(pontos, 'utf8')) : cfg.estacoes, partes = arg('partes', 'instancias').split(','), so = arg('so', null);
  const lugares = lista.filter((l) => !so || so.split(',').includes(l.id));
  const base = await abrirPreview(), b = await abrirChromium(), saida = {};
  // Desenhar por software custa minutos no tamanho do aparelho: com `tela` a página encolhe (a conta é por pixel).
  const e = partes.includes('tela') ? 0.4 : 1, menor = Math.round(412 * e), maior = Math.round(915 * e);
  const telas = { em_pe: { width: menor, height: maior }, deitado: { width: maior, height: menor } };
  await Promise.all(arg('telas', 'em_pe,deitado').split(',').map(async (tela) => {
    // Dedo: sem ele a janela baixa é a do computador, com outra vista.
    const p = await b.newPage({ viewport: telas[tela], hasTouch: true, isMobile: true });
    p.on('pageerror', (e) => console.error('pageerror', e.message));
    await semDesenho(p);
    await p.goto(`${base}?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
    for (const l of lugares) {
      const r = await p.evaluate(async ([l, inst]) => {
        const g = window.__GALAPAGO__, v = await g.mapaTestes().visitar(l);
        if (!inst) return v;
        const c = g.visibilidade.instancias(), por = {};
        for (const parte of ['tela', 'sombra']) for (const [k, q] of Object.entries(c[parte] ?? {})) if (q.triangulos > 0) por[`${parte}:${k}`] = [q.chamadas, Math.round(q.triangulos)];
        return { ...v, por };
      }, [l, partes.includes('instancias')]);
      if (partes.includes('tela')) {
        // Fragmentos: só estes quadros desenham de verdade.
        await desenhar(p, true);
        const t = await p.evaluate(() => window.__GALAPAGO__.visibilidade.tela());
        await desenhar(p, false);
        r.fragmentos_por_pixel = Object.fromEntries(Object.entries(t.categorias).map(([k, q]) => [k, Math.round((100 * q.pintados) / t.pixels) / 100]).filter(([, q]) => q));
        r.agua = Math.round((100 * t.agua_pixels) / t.pixels) / 100;
      }
      (saida[l.id] ??= {})[tela] = r;
      console.error(tela, l.id, JSON.stringify(r.custo), r.pronto ? '' : 'NÃO FICOU PRONTO', JSON.stringify(r.cena));
    }
  }));
  await b.close();
  const texto = JSON.stringify(saida, null, 1), arq = arg('saida', null);
  if (arq) writeFileSync(arq, texto);
  else console.log(texto);
  process.exit(0);
}

/** Em Node, a janela de cada estação: o peso na vista e o menor de 2 tempos do preparo dela (ms). */
async function preparo() {
  const m = await carregar(), r = {}, so = arg('so', null);
  for (const l of JSON.parse(readFileSync(arg('pontos', null), 'utf8')).filter((q) => !so || so.split(',').includes(q.id))) {
    const [ox, oz] = [l.x, l.z].map((v) => (Math.floor(v / 16) - 2) * 16);
    let g, ms = Infinity;
    for (let k = 0; k < 2; k++) { g = m.gradeDaJanela(ox, oz, semente); ms = Math.min(ms, g.ms); }
    const v = m.custoNaVista(() => g, l.x, l.z, l.yaw, m.QUADROS_DA_VISTA.em_pe);
    r[l.id] = { ms: Math.round(ms), peso: Number(m.pesoDe(v.custo, v.celulas).toFixed(2)) };
  }
  writeFileSync(arg('saida', null), JSON.stringify(r));
  await m.fechar();
  process.exit(0);
}

/** O lote contra a base: a base sai do git para uma pasta temporária e roda a ferramenta dela nos MESMOS pontos. */
function comparar() {
  const base = arg('base', 'origin/main'), raiz = join(WEB, '..'), tmp = mkdtempSync(join(tmpdir(), 'piores-')), pontos = join(tmp, 'pontos.json');
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  const rodar = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: 1 << 30 });
  writeFileSync(pontos, JSON.stringify(cfg.estacoes));
  mkdirSync(join(tmp, 'base'));
  execFileSync('tar', ['-x', '-C', join(tmp, 'base')], { input: execFileSync('git', ['archive', base], { cwd: raiz, maxBuffer: 1 << 30 }) });
  const ferramenta = join(tmp, 'base/web/bench/piores_lugares.mjs');
  if (!existsSync(ferramenta) || !readFileSync(ferramenta, 'utf8').includes('function preparo(')) throw new Error(`${base} ainda não tem esta ferramenta`);
  if (JSON.parse(readFileSync(join(tmp, 'base/dados/mapa_testes.json'), 'utf8')).semente !== semente) throw new Error('a semente mudou: os lugares não se comparam');
  symlinkSync(join(WEB, 'node_modules'), join(tmp, 'base/web/node_modules'));
  const lados = {}, extra = arg('so', null) ? ['--so', arg('so', null)] : [];
  // Um lado por vez: os dois juntos disputariam a máquina e o tempo em Node não valeria.
  for (const [nome, web] of [['base', join(tmp, 'base/web')], ['lote', WEB]]) {
    const ler = (parte, args) => {
      const saida = join(tmp, `${nome}_${parte}.json`);
      rodar('node', ['bench/piores_lugares.mjs', ...args, '--pontos', pontos, '--saida', saida, ...extra], web);
      return JSON.parse(readFileSync(saida, 'utf8'));
    };
    rodar('pnpm', ['exec', 'vite', 'build', '--logLevel', 'error'], web);
    lados[nome] = { node: ler('node', ['preparo']), quadro: ler('quadro', ['medir']), tela: process.argv.includes('--tela') ? ler('tela', ['medir', '--partes', 'tela', '--telas', 'em_pe']) : null };
  }
  const soma = (o) => Object.values(o).reduce((s, v) => s + v, 0);
  const num = (l, id) => {
    const q = Object.values(l.quadro[id]).map((v) => v.custo), t = l.tela?.[id]?.em_pe.fragmentos_por_pixel;
    return { chamadas: Math.max(...q.map((c) => c.chamadas)), triangulos: Math.max(...q.map((c) => c.triangulos)), ...(t ? { camadas: soma(t) } : {}), preparo_ms: l.node[id].ms, peso: l.node[id].peso };
  };
  console.log(`custo nos piores lugares: lote contra ${base} (o maior entre em pé e deitado)`);
  for (const id of Object.keys(lados.lote.node)) {
    const a = num(lados.base, id), b = num(lados.lote, id);
    const cru = Object.values(lados).some((l) => Object.values(l.quadro[id]).some((v) => !v.pronto));
    console.log(`${id.padEnd(10)} ${cru ? 'NÃO FICOU PRONTO ' : ''}${Object.keys(b).map((k) => `${k} ${Math.round(100 * b[k]) / 100} (${b[k] >= a[k] ? '+' : ''}${a[k] ? Math.round((100 * (b[k] - a[k])) / a[k]) : 0}%)`).join(' · ')}`);
  }
  console.log('Ruído: chamadas e triângulos ±3%, preparo ±15%. Tempo de quadro e FPS, só no aparelho.');
}

if (process.argv[2] === 'varrer') varrer();
else if (process.argv[2] === 'comparar') comparar();
else if (process.argv[2] === 'preparo') await preparo();
else if (process.argv[2] === 'ordenar') await ordenar();
else if (process.argv[2] === 'caminho') await caminho();
else if (process.argv[2] === 'medir') await medir();
