// O QUADRO DA TROCA DE JANELA no jogo de verdade, sem desenhar (os `gl.draw*` viram nada): ela corre em
// linha reta e o registro de cada quadro (fases, etapas, bytes e buffers subidos) sai do `desempenho`.
// Diz o trabalho de CPU na troca e nos piores quadros. SwiftShader ≠ aparelho: valem a proporção e as contagens.
// Rodar (depois de `pnpm build`): node bench/troca_janela.mjs [segundos] [caso,caso…]
// GALAPAGO_TROCA_SAIDA=<pasta> grava os quadros; GALAPAGO_TROCA_PERFIL=<pasta>, o perfil de CPU.
import { readFileSync, writeFileSync } from 'node:fs';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { semDesenho } from '../e2e/sem_desenho.mjs';

/** Os nomes das fases e das etapas, na ordem do anel, lidos do fonte (o registro só importa pelo Vite). */
const fonte = readFileSync(new URL('../src/registro_desempenho.ts', import.meta.url), 'utf8');
const nomesDe = (lista) => [...fonte.match(new RegExp(`export const ${lista} = \\[([\\s\\S]*?)\\] as const`))[1]
  .replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
const NOMES = [...nomesDe('FASES'), ...nomesDe('ETAPAS')];

const SEGUNDOS = Number(process.argv[2] ?? 40);
/** Semente, rumo (células por segundo) e, na montanha, a parada de onde ela sai. */
const CASOS = {
  leste42: { semente: 42, v: [8, 0] },
  sul7: { semente: 7, v: [0, 8] },
  diagonal42: { semente: 42, v: [6, 6] },
  aparelho: { semente: 1691292606, v: [6, -5] },
  montanha42: { semente: 42, v: [5, 5], montanha: true },
};
const nomes = (process.argv[3] ?? Object.keys(CASOS).join(',')).split(',');

const pct = (v, p) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.min(o.length - 1, Math.floor(o.length * p))] : 0; };
const f1 = (n) => n.toFixed(1);
/** Os primeiros quadros são do JIT esquentando: fora da conta. */
const AQUECE_MS = 5000;

function imprimir(nome, { linhas: todas, nomes: N, erros }) {
  const linhas = todas.filter((l) => l.t >= todas[0].t + AQUECE_MS), T = N.length;
  const med = N.map((_, k) => pct(linhas.map((l) => l.q[k]), 0.5));
  const trabalho = linhas.map((l) => l.q[T]), acima = (ms) => trabalho.filter((x) => x > ms).length;
  const trocas = linhas.flatMap((l, i) => l.troca ? [i] : []);
  const maior = trocas.map((i) => Math.max(...trabalho.slice(i, i + 4)));
  console.log(`\n${nome}: ${linhas.length} quadros, ${trocas.length} trocas; trabalho p50 ${f1(pct(trabalho, 0.5))} p95 ${f1(pct(trabalho, 0.95))} ms; >16: ${acima(16)}, >25: ${acima(25)}, >33: ${acima(33)}`);
  console.log(`  quadro da troca: p50 ${f1(pct(trocas.map((i) => trabalho[i]), 0.5))}; o maior dos 4 primeiros: p50 ${f1(pct(maior, 0.5))} máx ${f1(pct(maior, 1))}; trocas com um deles >16: ${maior.filter((x) => x > 16).length}`);
  for (const i of trabalho.map((_, i) => i).sort((a, b) => trabalho[b] - trabalho[a]).slice(0, 6)) {
    const q = linhas[i].q, d = i - (trocas.filter((k) => k <= i).at(-1) ?? NaN);
    const partes = N.map((n, k) => [n, q[k] - med[k]]).filter((x) => x[1] > 2).sort((a, b) => b[1] - a[1]).slice(0, 6);
    console.log(`  ${f1(q[T])} ms, ${d} depois da troca, ${(q[T + 3] / 1e6).toFixed(2)} MB: ${partes.map(([n, v]) => `${n} +${f1(v)}`).join(', ')}`);
  }
  if (erros.length) console.log('  erros:', erros.slice(0, 2));
}

async function correr(navegador, base, nome) {
  const c = CASOS[nome];
  const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(e.message));
  await semDesenho(pagina);
  await pagina.addInitScript(() => localStorage.setItem('galapago-sobrevivencia', '0'));
  await pagina.goto(`${base}?semente=${c.semente}&debug=1`, { waitUntil: 'domcontentloaded' });
  await pagina.waitForFunction(() => document.querySelector('#loading.off:not(.segura)') || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  const cdp = process.env.GALAPAGO_TROCA_PERFIL ? await pagina.context().newCDPSession(pagina) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  const r = await pagina.evaluate(async ({ v, segundos, montanha }) => {
    const g = window.__GALAPAGO__, d = g.desempenho, PX = 32;
    if (montanha) {
      const p = g.lugarDaMontanha('alto') ?? g.lugarDaMontanha('cume') ?? g.lugarDaMontanha('pe');
      if (!p) return { erro: 'sem montanha' };
      g.corpo.pos.x = (p.x - g.origem.x) * PX;
      g.corpo.pos.y = (p.z - g.origem.y) * PX;
      await new Promise((ok) => setTimeout(ok, 15000));
    }
    const linhas = [];
    let antes = performance.now(), origem = `${g.origem.x},${g.origem.y}`;
    const geos = g.pipeline.renderer.info.memory;
    let nGeo = geos.geometries;
    const fim = antes + segundos * 1000;
    await new Promise((ok) => {
      const passo = (t) => {
        // O laço do jogo já fechou este quadro (o rAF dele foi pedido antes do nosso).
        const n = d.nAnel, l = (d.inicioAnel + n - 1) % d.tempos.length, C = d.anel.length / d.tempos.length;
        const agora = `${g.origem.x},${g.origem.y}`;
        linhas.push({ t: d.tempos[l], troca: agora !== origem, geo: geos.geometries - nGeo, q: Array.from(d.anel.subarray(l * C, (l + 1) * C)) });
        nGeo = geos.geometries;
        origem = agora;
        const dt = Math.min(0.05, (t - antes) / 1000);
        antes = t;
        g.corpo.cancelarRota();
        g.corpo.pos.x += v[0] * PX * dt;
        g.corpo.pos.y += v[1] * PX * dt;
        if (t < fim) requestAnimationFrame(passo); else ok();
      };
      requestAnimationFrame(passo);
    });
    return { linhas };
  }, { v: c.v, segundos: SEGUNDOS, montanha: !!c.montanha });
  if (cdp) writeFileSync(`${process.env.GALAPAGO_TROCA_PERFIL}/${nome}.cpuprofile`, JSON.stringify((await cdp.send('Profiler.stop')).profile));
  await pagina.close();
  if (r.erro) return console.log(`${nome}: ${r.erro}`);
  return { ...r, nomes: NOMES, erros };
}
process.on('unhandledRejection', (e) => { console.error(e); process.exit(1); });
const base = await abrirPreview();
const navegador = await abrirChromium();
for (const nome of nomes) {
  const r = await correr(navegador, base, nome);
  if (!r) continue;
  if (process.env.GALAPAGO_TROCA_SAIDA) writeFileSync(`${process.env.GALAPAGO_TROCA_SAIDA}/${nome}.json`, JSON.stringify(r));
  imprimir(nome, r);
}
await navegador.close();
process.exit(0);
