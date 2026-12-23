// Vai e volta por muitas janelas: vazamento (geometrias, texturas, programas, ouvintes, heap após GC) e CPU por quadro na travessia. uso: node janela.mjs <S> <semente> <voltas>
import { abrir, mediana } from './lib.mjs';
const [S, sem = '42', V = '3'] = process.argv.slice(2); const J = {}, R = {}, T = { base: [], atual: [] };
for (const v of ['base', 'atual']) { J[v] = await abrir(`${S}/wt-custo/${v}`, { semente: +sem, interno: true }); }
const cpu = async (j) => (await j.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ThreadTime').value * 1000;
const conta = () => J_.ev(async () => ({ ...G.pipeline.renderer.info.memory, progs: G.pipeline.renderer.info.programs.length, ouvintes: __c.ouvintes, heapMB: +((await gc2()) / 1048576).toFixed(1), obj: (() => { let n = 0; G.scene.traverse(() => n++); return n; })() }));
let J_;
const inicio = {};
for (const v in J) { J_ = J[v]; inicio[v] = await J_.ev(() => mundoPos()); await J_.passar(3000, 33); console.log(v, 'início', JSON.stringify(await conta())); }
for (let k = 0; k < +V; k++) for (const v of k % 2 ? ['atual', 'base'] : ['base', 'atual']) {
  J_ = J[v]; const a = await cpu(J_);
  const r = await J_.ev(async (i) => { // 160 m para o leste e volta, 12 m/s; depois 4 saltos de teleporte dentro da janela
    const q = [], o0 = G.origem.x; let trocas = 0, o = o0;
    for (const [de, ate] of [[0, 160], [160, 0]]) for (let s = 0; s <= 160; s += 0.2) { const x = i.x + (de < ate ? s : 160 - s); por(x, i.z); q.push(__c.quadro(1000 / 60)); if (G.origem.x !== o) { trocas++; o = G.origem.x; } if (q.length % 2 === 0) await new Promise((r) => setTimeout(r, 0)); }
    for (let n = 0; n < 4; n++) { por(G.origem.x + (n % 2 ? 12 : 68), G.origem.y + (n & 2 ? 12 : 68)); for (let m = 0; m < 60; m++) { q.push(__c.quadro(1000 / 60)); await new Promise((r) => setTimeout(r, 1)); } }
    por(i.x, i.z); for (let m = 0; m < 200; m++) { __c.quadro(1000 / 60); await new Promise((r) => setTimeout(r, 1)); }
    q.sort((a, b) => b - a); return { n: q.length, trocas, pior5: q.slice(0, 5).map((x) => +x.toFixed(1)), p99: +q[Math.floor(q.length / 100)].toFixed(1) };
  }, inicio[v]);
  const c = await cpu(J_) - a; T[v].push(c / r.n); console.log(v, 'volta', k + 1, `CPU ${(c / r.n).toFixed(2)} ms/quadro`, JSON.stringify(r), JSON.stringify(await conta()));
}
console.log('CPU/quadro mediana', mediana(T.base).toFixed(2), '->', mediana(T.atual).toFixed(2));
for (const v in J) { const g = await J[v].ev(() => { const r = JSON.parse(G.registro()), sh = r.shifts ?? [], S = {}; const med = (l) => l.sort((a, b) => a - b)[l.length >> 1]; const junta = (o, pre, k) => { for (const [n, x] of Object.entries(o ?? {})) if (typeof x === 'number') (S[pre + n] ??= []).push(x); else if (x && typeof x === 'object' && k < 3 && !Array.isArray(x)) junta(x, pre + n + '.', k + 1); }; for (const s of sh) junta(s, '', 0); return { n: sh.length, med: Object.fromEntries(Object.entries(S).map(([n, l]) => [n, [+med([...l]).toFixed(2), +Math.max(...l).toFixed(2)]])), piores: r.piores ?? r.piores_da_sessao ?? null }; }); R[v] = g; }
console.log('registro das trocas (mediana/máximo), n', R.base.n, R.atual.n); for (const k of new Set([...Object.keys(R.base.med), ...Object.keys(R.atual.med)])) if (/ms|pico|max|soma|trabalho/i.test(k)) console.log('  ', k, JSON.stringify(R.base.med[k]), '->', JSON.stringify(R.atual.med[k]));
for (const v in J) { console.log(v, J[v].erros.slice(0, 3)); await J[v].fechar(); }
process.exit(0);
