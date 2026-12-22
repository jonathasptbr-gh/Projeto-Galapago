// Quanto do mapa não tem abrigo pela regra do jogo (nenhuma árvore a 12 m)? E, num campo assim, em quantos sonos ela apaga marchando (sono NÃO escolhido).
// Controle: no mesmo campo, a que apaga PARADA não marcha.
import { abrir, save, leve } from '../r5_sequencias_longas/base.mjs';
const sems = process.argv[2].split(',').map(Number), N = +(process.argv[3] ?? 6); let n = 0, m = 0;
for (const sem of sems) {
  const j = await abrir({ semente: sem }); await j.passar(200);
  const a = await j.ev(() => { const g = __GALAPAGO__, arv = g.corpo._religado.col.lista().filter((k) => k.tipo === 'arvore'); let t = 0, l = 0, m = null; for (let x = 24; x < g.mundo.largura - 24; x += 2) for (let y = 24; y < g.mundo.alturaGrade - 24; y += 2) { if (g.mundo.bloqueio({ x, y }, 'superficie') || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; let d = 1e9; for (const k of arv) d = Math.min(d, Math.hypot(k.a.x / 32 - x - .5, k.a.y / 32 - y - .5)); t++; if (d > 12) l++; if (!m || d > m.d) m = { d, x: g.origem.x + x + .5, z: g.origem.y + y + .5, origemX: g.origem.x, origemZ: g.origem.y }; } return { t, l, m }; });
  console.log('semente', sem, `sem árvore a 12 m: ${a.l}/${a.t} pontos`, 'pior', a.m.d.toFixed(1));
  if (a.m.d > 13.5) for (let i = 0; i < N; i++) {
    const s = JSON.parse(save(sem, { sono: .003 + i * .0011 })); s.posicao = { semente: sem, olharX: 1, olharZ: 0, ...a.m };
    await j.ev((t) => { localStorage.setItem('galapago-vida-v1', t); Storage.prototype.setItem = () => {}; }, JSON.stringify(s)); await j.recarregar(); await leve(j);
    const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf; let t = 0, ap = null, aut, q = 0, wk = 0, p0, vag = 0, av; while (t < 40) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (ap === null && c.autonomia === 'vagar') vag++; if (ap === null && c.bloqueio.quieta) { ap = t; aut = c.autonomia; av = aviso(); p0 = P(); } if (ap !== null) { if (t - ap > .5 && w.faseMarcha()?.clipe === 'Walk') wk++; if (t - ap > 8.5) break; } } const p = P(); return { ap: ap && +ap.toFixed(1), aut, av, walkS: +(wk / 60).toFixed(1), de: 8, vagarAntes: +(vag / 60).toFixed(1), moveu: +Math.hypot(p[0] - p0[0], p[1] - p0[1]).toFixed(3) }; });
    console.log('  ', JSON.stringify(r)); n++; if (r.walkS > 1) m++;
  }
  await j.fechar();
}
console.log(`ESPERADO 0 marchando; OBTIDO ${m} de ${n}`); process.exit(0);
