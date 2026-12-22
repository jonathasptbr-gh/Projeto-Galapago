// Sono acabando sozinho com ela JÁ DEBAIXO DE COPA (mata comum): o ponto com mais troncos a 4 m. Sono em passos fixos, sem escolher o instante.
import { abrir, save, leve } from '../r5_sequencias_longas/base.mjs';
const sem = +process.argv[2], N = +(process.argv[3] ?? 8); let n = 0, m = 0, sob = 0;
const j = await abrir({ semente: sem }); await j.passar(200);
const pos = await j.ev(() => { const g = __GALAPAGO__, arv = g.corpo._religado.col.lista().filter((k) => k.tipo === 'arvore'); let m = null; for (let x = 24; x < g.mundo.largura - 24; x++) for (let y = 24; y < g.mundo.alturaGrade - 24; y++) { if (g.mundo.bloqueio({ x, y }, 'superficie') || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; const d = arv.filter((k) => Math.hypot(k.a.x / 32 - x - .5, k.a.y / 32 - y - .5) < 4).length; if (!m || d > m.d) m = { d, x: g.origem.x + x + .5, z: g.origem.y + y + .5, origemX: g.origem.x, origemZ: g.origem.y }; } return m; });
console.log('semente', sem, 'troncos a 4 m', pos.d);
for (let i = 0; i < N; i++) {
  const s = JSON.parse(save(sem, { sono: .003 + i * .0011 })); s.posicao = { semente: sem, olharX: 1, olharZ: 0, ...pos };
  await j.ev((t) => { localStorage.setItem('galapago-vida-v1', t); Storage.prototype.setItem = () => {}; }, JSON.stringify(s)); await j.recarregar(); await leve(j);
  const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf; let t = 0, ap = null, aut, q = 0, wk = 0, av = ''; while (t < 40) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (!av && /EXAUSTA|APAGOU/.test(aviso())) av = aviso(); if (ap === null && c.bloqueio.quieta) { ap = t; aut = c.autonomia; } if (ap !== null) { if (t - ap > .5 && w.faseMarcha()?.clipe === 'Walk') wk++; if (t - ap > 8.5) break; } } return { ap: ap && +ap.toFixed(1), aut, av, walkS: +(wk / 60).toFixed(1), de: 8 }; });
  console.log('  ', JSON.stringify(r)); n++; if (r.av.startsWith('APAGOU')) sob++; if (r.walkS > 1) m++;
}
console.log(`ESPERADO 0 marchando; OBTIDO ${m} de ${n} (sem caminhada até abrigo: ${sob})`); await j.fechar(); process.exit(0);
