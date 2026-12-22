// O guia: "Chuva, neve e água apagam". Fogo numa árvore com o clima CHUVA do jogo × seco × TEMPESTADE.
import { abrir } from './servir.mjs';
const j = await abrir({ semente: 42 });
await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 12 }));
let k = 1; const chv = () => j.ev(() => { const g = window.__GALAPAGO__; return g.clima.atualizar(g.tempo.estado()).chuva; });
await j.por(152, -88); await j.jogar(1500, 50);
for (const [e, espera] of [['limpo', 3000], ['chuva', 20000], ['tempestade', 20000]]) {
  await j.ev((e) => window.__GALAPAGO__.clima.forcar(e), e); await j.jogar(espera, 100);
  const cs = await j.ev((k) => { const g = window.__GALAPAGO__, f = g.fogo, r = []; for (const a of g.vegetacao.arvores) { const x = Math.floor(a.x) - g.origem.x, y = Math.floor(a.z) - g.origem.y; if (x < 8 || y < 8 || x > 72 || y > 72) continue; const i = y * f.largura + x; if (f.umidadeBase[i] < 0.4 && f.queimado[i] === 0 && f.carga.arvore[i] === 1 && f.carga.capim[i] > 0) r.push([x, y]); } const out = []; for (const c of r.slice(k * 7)) if (out.length < 4 && out.every((d) => Math.hypot(d[0] - c[0], d[1] - c[1]) > 8)) out.push(c); return out.map((c) => { const i = c[1] * f.largura + c[0]; return { c, m: [c[0] + f.origem[0], c[1] + f.origem[1]], ok: f.acender({ x: c[0], y: c[1] }), ub: f.umidadeBase[i], agUm: g.agua.umidade[i], ag: g.agua.agua[i], fim: 0 }; }); }, k++);
  let t = 0; const serie = [];
  for (; t < 34000; t += 1000) { await j.jogar(1000, 100); const q = await j.ev((cs) => { const f = window.__GALAPAGO__.fogo; return cs.map(({ m }) => { const i = (m[1] - f.origem[1]) * f.largura + m[0] - f.origem[0]; return [f.calor[i], f.resta.arvore[i]]; }); }, cs); q.forEach((v, n) => { if (v[0] <= 0 && !cs[n].fim) { cs[n].fim = t / 1000 + 1; cs[n].resta = +v[1].toFixed(2); } }); if (t % 5000 === 0) serie.push(q.map((v) => v[0].toFixed(2)).join('/')); if (cs.every((c) => c.fim)) break; }
  console.log(e, 'chuva', await chv(), '\n  por árvore:', cs.map((c) => `acendeu ${c.ok}, apagou em ${c.fim || '>34'} s, copa que restou ${c.resta ?? '-'} (umid ${c.agUm.toFixed(2)} água ${c.ag.toFixed(3)})`).join('\n              '), '\n  calor a cada 5 s:', serie.join('  '));
}
console.log(j.erros); await j.fechar(); process.exit(0);
