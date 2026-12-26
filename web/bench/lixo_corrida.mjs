// O LIXO DE MEMÓRIA DA CORRIDA no jogo de verdade, sem desenhar (os `gl.draw*` viram nada): a corrida do
// MAPA DE TESTES (`corrida` do JSON) no mundo de ensaio, com o perfilador de heap do Chromium contando
// também o que já foi coletado. Diz os MB por segundo e por quadro, quem aloca, os buffers (fora do heap
// do JS) e as coletas. Os KB por quadro quase não dependem da máquina.
// Rodar (depois de `pnpm exec vite build --minify false`, que deixa os nomes): node bench/lixo_corrida.mjs [segundos]
// GALAPAGO_LIXO_SAIDA=<pasta> grava o perfil; GALAPAGO_LIXO_SEM_VIGIA=1 solta a vigia do GL, que é do teste e
// também aloca (o jogo comum não a tem);
// GALAPAGO_LIXO_SO=buffers só os buffers, com a pilha de quem os cria (mais lento, sem o perfil).
import { writeFileSync } from 'node:fs';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { semDesenho } from '../e2e/sem_desenho.mjs';

const MAX_S = Number(process.argv[2] ?? 40);
const SO_BUFFERS = process.env.GALAPAGO_LIXO_SO === 'buffers';
const INTERVALO = 4096;

const base = await abrirPreview();
const navegador = await abrirChromium();
const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
const erros = [];
pagina.on('pageerror', (e) => erros.push(e.message));
await semDesenho(pagina);
/** Conta os buffers criados, com a pilha. Só entra na corrida: desde o boot, deixaria a carga lenta demais. */
const contarBuffers = () => {
  const conta = window.__buffers = { n: 0, bytes: 0, por: new Map() };
  Error.stackTraceLimit = 14;
  const Bruto = ArrayBuffer;
  const anotar = (bytes) => {
    if (bytes < 1024) return;
    conta.n++;
    conta.bytes += bytes;
    const pilha = new Error().stack.split('\n').slice(3).map((l) => /at (?:new )?([^ (]+)/.exec(l)?.[1] ?? '?').filter((n) => !/^(Proxy|Reflect|construct)/.test(n)).slice(0, 5).join(' < ');
    const a = conta.por.get(pilha) ?? { n: 0, bytes: 0 };
    a.n++;
    a.bytes += bytes;
    conta.por.set(pilha, a);
  };
  for (const nome of ['Float32Array', 'Uint32Array', 'Uint16Array', 'Uint8Array', 'Int8Array', 'Int16Array', 'Int32Array', 'Float64Array', 'Uint8ClampedArray']) {
    const T = window[nome];
    window[nome] = new Proxy(T, { construct(alvo, a, novo) {
      const r = Reflect.construct(alvo, a, novo === window[nome] ? alvo : novo);
      if (!(a[0] instanceof Bruto)) anotar(r.byteLength);
      return r;
    } });
    const fatia = T.prototype.slice;
    Object.defineProperty(T.prototype, 'slice', { configurable: true, writable: true, value(...a) { const r = fatia.apply(this, a); anotar(r.byteLength); return r; } });
  }
};
await pagina.goto(`${base}?ensaio=1`, { waitUntil: 'domcontentloaded' });
await pagina.waitForFunction(() => document.querySelector('#loading.off:not(.segura)') || document.querySelector('#loading.err'), null, { timeout: 180_000 });
// Só a corrida: os outros passos do roteiro saem, e o fim não volta ao save.
await pagina.evaluate(() => {
  const m = window.__GALAPAGO__.mapaTestes();
  m.aoFim = () => {};
  const k = m.roteiro.findIndex((p) => p.tipo === 'corrida');
  m.roteiro.splice(0, m.roteiro.length, m.roteiro[k]);
  m.i = -1;
});
await pagina.waitForFunction(() => window.__GALAPAGO__.mapaTestes().correndo, null, { timeout: 300_000 });
if (process.env.GALAPAGO_LIXO_SEM_VIGIA === '1') await pagina.evaluate(() => window.__GALAPAGO__.mapaTestes().vigia?.soltar());
const cdp = await pagina.context().newCDPSession(pagina);
await cdp.send('HeapProfiler.enable');
const coleta = () => pagina.evaluate(() => { const d = window.__GALAPAGO__.desempenho; return { t: performance.now(), q: window.__GALAPAGO__.mapaTestes().quadros.length, todas: d.totalColetas, grandes: d.totalGc }; });
if (SO_BUFFERS) await pagina.evaluate(contarBuffers);
else await cdp.send('HeapProfiler.startSampling', { samplingInterval: INTERVALO, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
const a = await coleta();
await pagina.waitForFunction(({ fim }) => !window.__GALAPAGO__.mapaTestes().correndo || performance.now() > fim, { fim: a.t + MAX_S * 1000 }, { timeout: 300_000 });
const b = await coleta();
const s = (b.t - a.t) / 1000, quadros = await pagina.evaluate(() => window.__GALAPAGO__.mapaTestes().quadros.length) - a.q;
console.log(`corrida: ${s.toFixed(1)} s, ${quadros} quadros (${(quadros / s).toFixed(0)}/s); coletas ${b.todas - a.todas}, grandes ${b.grandes - a.grandes}`);
const mb = (n) => (n / 1e6).toFixed(2);
if (SO_BUFFERS) {
  const r = await pagina.evaluate(() => ({ n: window.__buffers.n, bytes: window.__buffers.bytes, por: [...window.__buffers.por] }));
  console.log(`buffers: ${r.n}, ${mb(r.bytes)} MB, ${mb(r.bytes / s)} MB/s, ${(r.bytes / quadros / 1e3).toFixed(1)} KB por quadro`);
  for (const [p, v] of r.por.sort((x, y) => y[1].bytes - x[1].bytes).slice(0, 45)) console.log(`  ${mb(v.bytes).padStart(7)} MB ${String(v.n).padStart(6)}  ${p}`);
} else {
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  if (process.env.GALAPAGO_LIXO_SAIDA) writeFileSync(`${process.env.GALAPAGO_LIXO_SAIDA}/corrida.heapprofile`, JSON.stringify(profile));
  const proprio = new Map(), total = new Map();
  let tudo = 0;
  const descer = (no, pilha) => {
    const nome = `${no.callFrame.functionName || '(anônima)'} ${no.callFrame.url.split('/').pop()}:${no.callFrame.lineNumber + 1}`;
    const novo = !pilha.has(nome);
    if (novo) pilha.add(nome);
    let soma = no.selfSize;
    tudo += no.selfSize;
    proprio.set(nome, (proprio.get(nome) ?? 0) + no.selfSize);
    for (const f of no.children) soma += descer(f, pilha);
    if (novo) { pilha.delete(nome); total.set(nome, (total.get(nome) ?? 0) + soma); }
    return soma;
  };
  descer(profile.head, new Set());
  console.log(`heap: ${mb(tudo)} MB, ${mb(tudo / s)} MB/s, ${(tudo / quadros / 1e3).toFixed(1)} KB por quadro`);
  for (const [titulo, m, n] of [['próprio', proprio, 60], ['com o que chama', total, 70]]) {
    console.log(`\n${titulo} (KB por quadro, %):`);
    for (const [nome, v] of [...m].sort((x, y) => y[1] - x[1]).slice(0, n)) console.log(`  ${(v / quadros / 1e3).toFixed(2).padStart(7)} ${(100 * v / tudo).toFixed(1).padStart(5)}%  ${nome}`);
  }
}
if (erros.length) console.log('erros:', erros.slice(0, 3));
await navegador.close();
process.exit(0);
