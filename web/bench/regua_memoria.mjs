// A RÉGUA DE MEMÓRIA: ela corre em linha reta no jogo de verdade, sem desenhar (os `gl.draw*` viram nada), e
// sai quanto lixo cada quadro faz, quem o faz, os bytes de `ArrayBuffer` que nascem, as coletas e o que sobrou vivo.
// Duas páginas ao mesmo tempo, com o mesmo passo por quadro: a do LIXO quase não é tocada (coletas, KB por quadro
// e quem os faz, o que sobrou), e a dos BLOCOS leva um contador em cada `ArrayBuffer`, que também faz lixo.
// Vale comparar antes e depois na mesma máquina; ms e número de coletas do contêiner não são os do aparelho.
// Rodar em web/ (faz o próprio build, com os nomes das funções): node bench/regua_memoria.mjs [opções]
//   --quadros 1200      quantos quadros medir, depois de `AQUECE` quadros de corrida
//   --caso leste42      um de `CASOS`; `parada` não anda
//   --saida <a.json>    grava o resultado; --contra <a.json> põe outro ao lado
//   --vazar             prende de propósito ~14 KB por quadro, para conferir que a régua acusa
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { semDesenho } from '../e2e/sem_desenho.mjs';

/** Semente e rumo, em células por segundo de jogo a 60 quadros; `ensaio`: a corrida do TESTE GERAL, em que ela anda pela rota, com as próprias pernas. */
const CASOS = {
  leste42: { semente: 42, v: [8, 0] },
  sul7: { semente: 7, v: [0, 8] },
  mapa: { ensaio: true },
  parada: { semente: 42, v: [0, 0] },
};
/** Quadros de corrida antes da conta: o código esquenta e a primeira troca de janela passa. */
const AQUECE = 300;
/** Lista de donos: quantos aparecem. */
const DONOS = 14;

const { values: op } = parseArgs({ options: {
  quadros: { type: 'string', default: '1200' }, caso: { type: 'string', default: 'leste42' },
  saida: { type: 'string' }, contra: { type: 'string' }, vazar: { type: 'boolean', default: false },
} });
const QUADROS = Number(op.quadros), caso = CASOS[op.caso];
if (!caso || !(QUADROS > 0)) { console.error(`uso: --quadros N --caso ${Object.keys(CASOS).join('|')}`); process.exit(2); }

/**
 * Conta os `ArrayBuffer` criados em JavaScript, pelo construtor (e por `slice` e `map`, que passam por ele).
 * Até 64 bytes o V8 guarda os números dentro do próprio objeto, e não há `ArrayBuffer`: fora da conta.
 * Corre na página e, posto na frente do arquivo, no Worker, que também soma o que entrega por mensagem.
 */
function contarBuffers() {
  const c = { ligado: false, n: 0, bytes: 0, entregues: 0, donos: {} };
  globalThis.__buffers = c;
  Error.stackTraceLimit = 6;
  const conta = (bytes) => {
    if (!c.ligado || bytes <= 64) return;
    c.n++;
    c.bytes += bytes;
    // A pilha custa e é lixo: só os blocos grandes, que são quase todos os bytes, dizem o dono.
    if (bytes < 2048) { c.donos.pequenos = (c.donos.pequenos ?? 0) + bytes; return; }
    const pilha = new Error().stack;
    c.donos[pilha] = (c.donos[pilha] ?? 0) + bytes;
  };
  const Bloco = ArrayBuffer;
  const embrulhar = (nome) => {
    const Real = globalThis[nome];
    const Conta = new Proxy(Real, { construct(alvo, args, novo) {
      const r = Reflect.construct(alvo, args, novo === Conta ? alvo : novo);
      // Vista sobre um bloco que já existe não cria nada.
      if (!(args[0] instanceof Bloco)) conta(r.byteLength);
      return r;
    } });
    Object.defineProperty(Real.prototype, 'constructor', { value: Conta, writable: true, configurable: true });
    globalThis[nome] = Conta;
  };
  for (const n of ['ArrayBuffer', 'Float32Array', 'Float64Array', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array']) embrulhar(n);
  if (typeof document === 'undefined') {
    const enviar = globalThis.postMessage;
    globalThis.postMessage = (m, t) => {
      const lista = Array.isArray(t) ? t : t?.transfer ?? [];
      if (c.ligado) for (const b of lista) c.entregues += b.byteLength ?? 0;
      return enviar.call(globalThis, m, t);
    };
  }
}

/** Corre `n` quadros com o passo fixo; devolve o número de trocas de janela. */
const correr = (pagina, n, vazar = false) => pagina.evaluate(({ v, n, vazar }) => new Promise((ok, falha) => {
  const g = window.__GALAPAGO__, PX = 32, preso = (window.__vazamento ??= []);
  let origem = `${g.origem.x},${g.origem.y}`, trocas = 0;
  const vazamentoDeProposito = () => {
    for (let i = 0; i < 500; i++) preso.push({ i });
    preso.push(new Float32Array(1024));
  };
  const passo = () => {
    const agora = `${g.origem.x},${g.origem.y}`;
    if (agora !== origem) trocas++;
    origem = agora;
    if (vazar) vazamentoDeProposito();
    if (v) {
      g.corpo.cancelarRota();
      g.corpo.pos.x += v[0] * PX / 60;
      g.corpo.pos.y += v[1] * PX / 60;
    } else if (!g.mapaTestes().correndo) { falha(new Error('a corrida do TESTE GERAL acabou antes da conta: menos --quadros')); return; }
    if (--n > 0) requestAnimationFrame(passo); else ok(trocas);
  };
  requestAnimationFrame(passo);
}), { v: caso.v, n, vazar });

/** Só a corrida do TESTE GERAL: os outros passos saem, o fim não volta ao save, e a vigia do GL, que é do teste e também aloca, sai. */
async function comecarEnsaio(pagina) {
  await pagina.evaluate(() => {
    const m = window.__GALAPAGO__.mapaTestes();
    m.aoFim = () => {};
    m.roteiro.splice(0, m.roteiro.length, m.roteiro.find((p) => p.tipo === 'corrida'));
    m.i = -1;
  });
  await pagina.waitForFunction(() => window.__GALAPAGO__.mapaTestes().correndo, null, { timeout: 180_000 });
  await pagina.evaluate(() => window.__GALAPAGO__.mapaTestes().vigia?.soltar());
}

async function abrir(base, preparar) {
  const navegador = await abrirChromium();
  // Sem service worker: o arquivo do Worker sai daqui com o contador na frente.
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const pagina = await contexto.newPage(), erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  await semDesenho(pagina);
  await pagina.addInitScript(() => localStorage.setItem('galapago-sobrevivencia', '0'));
  await preparar?.(contexto, pagina);
  await pagina.goto(`${base}?${caso.ensaio ? 'ensaio=1' : `semente=${caso.semente}&debug=1`}`, { waitUntil: 'domcontentloaded' });
  await pagina.waitForFunction(() => document.querySelector('#loading.off:not(.segura)') || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  if (await pagina.locator('#loading.err').count()) throw new Error(`o jogo não abriu: ${erros[0] ?? 'sem erro na página'}`);
  if (caso.ensaio) await comecarEnsaio(pagina);
  await correr(pagina, AQUECE);
  return { navegador, contexto, pagina, erros, cdp: await contexto.newCDPSession(pagina) };
}

/** Nomes do código-fonte: `função (arquivo:linha)`, pelo mapa que sai junto do build. */
function criarNomes(dist) {
  const mapas = new Map(readdirSync(`${dist}/assets`).filter((f) => f.endsWith('.js.map'))
    .map((f) => [f.slice(0, -4), new SourceMap(JSON.parse(readFileSync(`${dist}/assets/${f}`, 'utf8')))]));
  // `linha` e `coluna` a partir de 0; `null` se não é código do jogo.
  return (url, linha, coluna, funcao) => {
    const e = mapas.get(basename(url.split('?')[0]))?.findEntry(linha, coluna);
    return e?.originalSource ? `${funcao || 'anônima'} (${basename(e.originalSource)}:${e.originalLine + 1})` : null;
  };
}

/** Soma a amostra do heap por função; o que é do motor (sem script) vai para quem o chamou. */
function donosDaAmostra(cabeca, nomeDe) {
  const donos = {};
  const andar = (no, dono) => {
    const f = no.callFrame;
    const d = Number(f.scriptId) ? nomeDe(f.url, f.lineNumber, f.columnNumber, f.functionName) ?? `${f.functionName || 'anônima'} (fora do jogo)` : dono;
    if (no.selfSize) donos[d] = (donos[d] ?? 0) + no.selfSize;
    for (const filho of no.children) andar(filho, d);
  };
  andar(cabeca, 'fora do jogo');
  return donos;
}

/** O dono de cada pilha: a primeira linha do jogo que não é a do contador. */
function donosDosBuffers(donos, nomeDe, linhasNaFrente) {
  const r = {};
  for (const [pilha, bytes] of Object.entries(donos)) {
    let nome = pilha === 'pequenos' ? 'blocos de menos de 2 KB' : null;
    for (const l of nome ? [] : pilha.split('\n').slice(1)) {
      const m = l.match(/at (?:(.*?) \()?(\S+?):(\d+):(\d+)\)?$/);
      if (!m || /contarBuffers|Object\.construct|embrulhar/.test(l)) continue;
      nome = nomeDe(m[2], Number(m[3]) - 1 - linhasNaFrente, Number(m[4]) - 1, m[1]);
      if (nome) break;
    }
    r[nome ?? 'fora do jogo'] = (r[nome ?? 'fora do jogo'] ?? 0) + bytes;
  }
  return r;
}

/** Quem mais pesa, por quadro. */
const maiores = (donos, n = DONOS) => Object.entries(donos).sort((a, b) => b[1] - a[1]).slice(0, n)
  .map(([nome, bytes]) => ({ nome, kb_quadro: bytes / 1024 / QUADROS }));

/** As coletas do traço da thread principal da página, com o heap antes e depois. */
async function comTraco(navegador, cdp, medir) {
  const nav = await navegador.newBrowserCDPSession(), eventos = [];
  nav.on('Tracing.dataCollected', (d) => eventos.push(...d.value));
  const antes = await cdp.send('Runtime.getHeapUsage');
  await nav.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'v8', '__metadata'], excludedCategories: ['*'] } });
  const r = await medir();
  const depois = await cdp.send('Runtime.getHeapUsage');
  const fim = new Promise((ok) => nav.once('Tracing.tracingComplete', ok));
  await nav.send('Tracing.end');
  await fim;
  const threads = new Map(eventos.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
  const coletas = eventos.filter((e) => /^(Minor|Major)GC$/.test(e.name) && e.args?.usedHeapSizeAfter !== undefined)
    .map((e) => ({ grande: e.name === 'MajorGC', ms: (e.dur ?? 0) / 1000, t: e.ts, antes: e.args.usedHeapSizeBefore, depois: e.args.usedHeapSizeAfter, thread: threads.get(`${e.pid}:${e.tid}`) ?? '?' }))
    .sort((a, b) => a.t - b.t);
  return { r, antes, depois, coletas };
}

/** Coletas, KB por quadro, quem os faz e quanto sobrou vivo. */
async function lixo(base, nomeDe) {
  const p = await abrir(base), { cdp } = p;
  const vivo = async () => {
    for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage');
    const h = await cdp.send('Runtime.getHeapUsage');
    return { heap: h.usedSize, blocos: h.backingStorageSize };
  };
  await cdp.send('HeapProfiler.enable');
  const comeco = await vivo();
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const inicio = Date.now();
  const { r: trocas, antes, depois, coletas } = await comTraco(p.navegador, cdp, () => correr(p.pagina, QUADROS, op.vazar));
  const segundos = (Date.now() - inicio) / 1000;
  const donos = donosDaAmostra((await cdp.send('HeapProfiler.stopSampling')).profile.head, nomeDe);
  const fim = await vivo();
  const daPagina = coletas.filter((c) => c.thread === 'CrRendererMain'), doWorker = coletas.filter((c) => /Worker/.test(c.thread));
  // O que nasceu entre duas coletas é a subida do heap entre o fim de uma e o começo da outra.
  let nasceu = 0, ultimo = antes.usedSize;
  for (const c of daPagina) { nasceu += c.antes - ultimo; ultimo = c.depois; }
  nasceu += depois.usedSize - ultimo;
  const conta = (l) => ({ pequenas: l.filter((c) => !c.grande).length, grandes: l.filter((c) => c.grande).length,
    ms: l.reduce((s, c) => s + c.ms, 0), pior_ms: Math.max(0, ...l.map((c) => c.ms)) });
  await p.navegador.close();
  return {
    segundos, trocas, erros: p.erros, kb_quadro: nasceu / 1024 / QUADROS,
    coletas: { pagina: conta(daPagina), worker: conta(doWorker) },
    vivo: { heap_mb: [comeco.heap / 1e6, fim.heap / 1e6], blocos_mb: [comeco.blocos / 1e6, fim.blocos / 1e6],
      sobra_kb_quadro: (fim.heap - comeco.heap + fim.blocos - comeco.blocos) / 1024 / QUADROS },
    donos: maiores(donos),
  };
}

/** Cada `ArrayBuffer`, e quem fez o que ficou vivo. */
async function blocos(base, nomeDe) {
  const frente = `(${contarBuffers})();\n`;
  const p = await abrir(base, async (contexto, pagina) => {
    await pagina.addInitScript(contarBuffers);
    await contexto.route(/prefetch_worker.*\.js/, async (rota) => {
      const r = await rota.fetch();
      await rota.fulfill({ response: r, body: frente + await r.text() });
    });
  });
  const onde = [p.pagina, ...p.pagina.workers()];
  if (onde.length < 2) throw new Error('o Worker do mundo não apareceu: os blocos dele ficariam fora da conta');
  await Promise.all(onde.map((o) => o.evaluate(() => { globalThis.__buffers.ligado = true; })));
  await p.cdp.send('HeapProfiler.enable');
  await p.cdp.send('HeapProfiler.collectGarbage');
  // Sem as opções de incluir o que já morreu, a amostra traz só o que nasceu daqui para a frente e segue vivo.
  await p.cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384 });
  await correr(p.pagina, QUADROS, op.vazar);
  await p.cdp.send('HeapProfiler.collectGarbage');
  const presos = donosDaAmostra((await p.cdp.send('HeapProfiler.stopSampling')).profile.head, nomeDe);
  const [pagina, ...workers] = await Promise.all(onde.map((o) => o.evaluate(() => globalThis.__buffers)));
  await p.navegador.close();
  const soma = (c) => workers.reduce((s, w) => s + w[c], 0), donosWorker = {};
  for (const w of workers) for (const [k, b] of Object.entries(w.donos)) donosWorker[k] = (donosWorker[k] ?? 0) + b;
  return {
    erros: p.erros, presos: maiores(presos, 6),
    nascidos: { pagina_mb: pagina.bytes / 1e6, pagina_n: pagina.n, worker_mb: soma('bytes') / 1e6, worker_n: soma('n'), entregues_mb: soma('entregues') / 1e6 },
    donos_blocos: maiores(donosDosBuffers(pagina.donos, nomeDe, 0), 10),
    donos_blocos_worker: maiores(donosDosBuffers(donosWorker, nomeDe, frente.split('\n').length - 1), 6),
  };
}

function imprimir(a, b) {
  const n = (x, casas = 1) => x === undefined ? '?' : x.toFixed(casas);
  const linha = (nome, le, un = '', casas = 1) => console.log(`${nome.padEnd(60)} ${n(le(a), casas).padStart(9)}${b ? ` ${n(le(b), casas).padStart(9)}` : ''} ${un}`);
  // A mesma função muda de linha entre duas versões do código.
  const semLinha = (nome) => nome.replace(/:\d+\)$/, ')');
  const lista = (titulo, le) => {
    const la = le(a), lb = b ? le(b) : [];
    console.log(`\n${titulo}`);
    for (const { nome, kb_quadro } of la) linha(`  ${nome}`.slice(0, 60), (r) => r === a ? kb_quadro : lb.find((x) => semLinha(x.nome) === semLinha(nome))?.kb_quadro, 'KB');
  };
  console.log(`${a.caso}: ${a.quadros} quadros, ${a.lixo.trocas} trocas de janela, ${n(a.lixo.segundos)} s${b ? `   (à direita: o de --contra, ${b.lixo.trocas} trocas)` : ''}`);
  linha('lixo da thread principal, por quadro', (r) => r.lixo.kb_quadro, 'KB');
  linha('coletas pequenas', (r) => r.lixo.coletas.pagina.pequenas, '', 0);
  linha('coletas grandes', (r) => r.lixo.coletas.pagina.grandes, '', 0);
  linha('tempo em coleta / a pior', (r) => r.lixo.coletas.pagina.ms, `ms / ${n(a.lixo.coletas.pagina.pior_ms)} ms`);
  linha('coletas do Worker (pequenas + grandes)', (r) => r.lixo.coletas.worker.pequenas + r.lixo.coletas.worker.grandes, '', 0);
  linha('ArrayBuffer nascidos na thread principal', (r) => r.blocos.nascidos.pagina_mb, 'MB');
  linha('ArrayBuffer nascidos no Worker', (r) => r.blocos.nascidos.worker_mb, 'MB');
  linha('  deles, entregues à página', (r) => r.blocos.nascidos.entregues_mb, 'MB');
  linha('vivo no fim: heap', (r) => r.lixo.vivo.heap_mb[1], `MB (no começo ${n(a.lixo.vivo.heap_mb[0])})`);
  linha('vivo no fim: ArrayBuffer', (r) => r.lixo.vivo.blocos_mb[1], `MB (no começo ${n(a.lixo.vivo.blocos_mb[0])})`);
  linha('SOBRA por quadro (vazamento, se não para)', (r) => r.lixo.vivo.sobra_kb_quadro, 'KB');
  lista('Quem faz o lixo, por quadro:', (r) => r.lixo.donos);
  lista('Quem cria os ArrayBuffer na thread principal, por quadro:', (r) => r.blocos.donos_blocos);
  lista('Quem os cria no Worker, por quadro:', (r) => r.blocos.donos_blocos_worker);
  lista('Quem fez o que ficou vivo no heap, por quadro:', (r) => r.blocos.presos);
  const erros = [...a.lixo.erros, ...a.blocos.erros];
  if (erros.length) console.log('\nerros na página:', erros.slice(0, 3));
}

const dist = mkdtempSync(join(tmpdir(), 'galapago-regua-'));
process.on('exit', () => rmSync(dist, { recursive: true, force: true }));
const build = spawnSync('pnpm', ['exec', 'vite', 'build', '--minify', 'false', '--sourcemap', '--outDir', dist, '--emptyOutDir'],
  { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' });
if (build.status !== 0) { console.error(build.stdout, build.stderr); process.exit(2); }
const nomeDe = criarNomes(dist), base = await abrirPreview(dist);
const [l, b] = await Promise.all([lixo(base, nomeDe), blocos(base, nomeDe)]);
const resultado = { caso: op.caso, quadros: QUADROS, vazar: op.vazar, lixo: l, blocos: b };
if (op.saida) writeFileSync(op.saida, JSON.stringify(resultado, null, 1));
imprimir(resultado, op.contra ? JSON.parse(readFileSync(op.contra, 'utf8')) : null);
process.exit(0);
