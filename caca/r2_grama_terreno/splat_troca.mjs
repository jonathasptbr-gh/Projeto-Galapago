// O splat (neve, umidade, serrapilheira, pisada) e a sombra de abrigo nos mesmos pontos de mundo, quadro a quadro em volta da troca: maior salto num quadro × fora da troca.
import { base } from '../sombra_recorte/base.mjs';
const j = await base({ semente: +(process.argv[2] ?? 42), largura: 300, altura: 480 });
await j.ev(() => { const g = __GALAPAGO__; g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado'; relogio(false);
  window.pts = () => { const o = g.janela.origem, r = []; for (let z = 4; z < 76; z++) for (let x = 24; x < 76; x++) r.push([o[0] + x + .5, o[1] + z + .5]); return r; };
  window.ler = (ps) => ps.map(([x, z]) => { const a = g.superficie.amostrar(x, z); return [a.neve, a.umidade, a.serrapilheira ?? a.folhas ?? 0, a.pisada ?? 0]; });
  window.difs = (a, b) => [0, 1, 2, 3].map(k => { let m = 0, n = 0; a.forEach((v, i) => { const d = Math.abs(v[k] - b[i][k]); if (d > 0.02) n++; if (d > m) m = d; }); return +m.toFixed(3) + ' (' + n + ')'; });
  window.P = pts(); window.S = ler(P); const p = { ...g.corpo.pos }; });
console.log('chaves', await j.ev(() => JSON.stringify(__GALAPAGO__.superficie.amostrar(P[0][0], P[0][1]))));
const esp = async (n) => { for (let i = 0; i < n; i++) { await j.passar(300, 30); await new Promise(r => setTimeout(r, 60)); } };
await esp(10); console.log('CONTROLE 3 s sem troca: neve, umidade, folhas, pisada', JSON.stringify(await j.ev(() => { const N = ler(P), d = difs(S, N); window.S = N; return d; })));
let o = await j.ev(() => __GALAPAGO__.janela.origem.join()), n = o;
await j.ev(() => { const g = __GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); for (let k = 0; k < 16; k++) for (const s of [1, -1]) for (const dx of [16, 20]) { const p = { x: c.x + dx, y: c.y + s * k }; if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); return; } } });
for (let i = 0; i < 200 && n === o; i++) { const r = await j.ev(() => { const o = __GALAPAGO__.janela.origem.join(); window.S = ler(P); __caca.quadro(16); return [__GALAPAGO__.janela.origem.join(), difs(S, ler(P))]; }); n = r[0]; if (n !== o) console.log('NO QUADRO DA TROCA', o, '->', n, JSON.stringify(r[1])); await new Promise(r => setTimeout(r, 30)); }
await j.ev(() => { window.S = ler(P); }); await esp(10); console.log('3 s depois da troca', JSON.stringify(await j.ev(() => difs(S, ler(P)))));
console.log(j.erros); await j.fechar(); process.exit(0);
