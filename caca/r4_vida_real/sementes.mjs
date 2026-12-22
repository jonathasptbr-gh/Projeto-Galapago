// Nascimento em várias sementes: célula, água, copa, frutos e presa a pé; preso? na água? caçador perto?
import { abrir, instalar } from './ap.mjs';
for (const sem of process.argv.slice(2).map(Number)) {
  const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
  await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; }); await j.passar(500);
  const r = await j.ev(() => { const g = window.__GALAPAGO__, m = g.mundo, px = m.celulaPx, c0 = m.celulaDe(g.corpo.pos), W = 80;
    const d = new Int16Array(W * W).fill(-1), q = [c0]; d[c0.y * W + c0.x] = 0; let n = 0, agua = -1, funda = -1, borda = -1;
    while (q.length) { const c = q.shift(), k = d[c.y * W + c.x]; n++; const X = g.origem.x + c.x + .5, Z = g.origem.y + c.y + .5, p = Math.max(...[[0,0],[1,0],[-1,0],[0,1],[0,-1]].map(([a, b]) => g.profundidadeAgua(X + a, Z + b)));
      if (p > .02 && agua < 0) agua = k; if (p >= .45 && funda < 0) funda = [k, X, Z]; if ((c.x < 2 || c.y < 2 || c.x > W - 3 || c.y > W - 3) && borda < 0) borda = k;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c.x + a, y = c.y + b; if (x < 0 || y < 0 || x >= W || y >= W || d[y * W + x] >= 0 || !m.andavel({ x, y }, 'superficie')) continue; d[y * W + x] = k + 1; q.push({ x, y }); } }
    const P = window.P(); return { P: P.map((v) => +v.toFixed(1)), prof: +g.profundidadeAgua(...P).toFixed(2), andavel: m.andavel(c0, 'superficie'), regiao: n, agua, funda, borda, frutos: g.arvoresFruto(30).length }; });
  // 60 s parada/passeio: chega a presa? caçadores? e temperatura
  const p0 = r.P; let presa = -1, carn = 99, herb = 99; for (let t = 0; t < 90; t += 2) { await j.passar(2000, 50); const e = await j.ev(() => { const r = JSON.parse(window.__GALAPAGO__.registro()), q = r.perigo ?? r.jogo.perigo, P = window.P(), d = (b) => b && b.estado !== 'ausente' && b.x !== undefined ? Math.hypot(b.x - P[0], b.z - P[1]) : 99; return { pr: !!q.presa, c: d(q.cacadores.carnivoro), h: d(q.cacadores.herbivoro) }; }); if (e.pr && presa < 0) presa = t + 2; carn = Math.min(carn, e.c); herb = Math.min(herb, e.h); }
  const s = await j.ev(() => { const s = window.S(); return { vida: s.vida, fome: s.fome, sede: s.sede, comeu: s.comeu, sentida: s.sentidaC, P: window.P().map((v) => +v.toFixed(1)) }; });
  console.log(sem, JSON.stringify(r), 'presa aos', presa, 's; carnívoro a', carn.toFixed(0), 'herbívoro a', herb.toFixed(0), JSON.stringify(s), j.erros.slice(0, 1)); await j.fechar();
}
process.exit(0);
