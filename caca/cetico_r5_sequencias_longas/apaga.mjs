// Sono acabando sozinho, SEM escolher o instante: lugares sorteados na semente e no ponto inicial; conta em quantos ela apaga marchando.
import { abrir, save, leve } from '../r5_sequencias_longas/base.mjs';
const sem = +(process.argv[2] ?? 5), N = +(process.argv[3] ?? 7); let k = sem * 7919; const rnd = () => (k = (k * 1103515245 + 12345) % 2147483648) / 2147483648;
const j = await abrir({ semente: sem }); await j.passar(200);
const pts = await j.ev((rs) => { const g = __GALAPAGO__, o = []; for (const [a, b] of rs) { const x = 24 + Math.floor(a * (g.mundo.largura - 48)), y = 24 + Math.floor(b * (g.mundo.alturaGrade - 48)); if (g.mundo.bloqueio({ x, y }, 'superficie') || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; o.push({ x: g.origem.x + x + .5, z: g.origem.y + y + .5, origemX: g.origem.x, origemZ: g.origem.y }); } return o; }, Array.from({ length: 60 }, () => [rnd(), rnd()]));
let n = 0, m = 0;
for (const pos of [null, ...pts].slice(0, N)) {
  const s = JSON.parse(save(sem, { sono: .003 + rnd() * .006 })); s.posicao = pos && { semente: sem, olharX: 1, olharZ: 0, ...pos };
  await j.ev((t) => { localStorage.setItem('galapago-vida-v1', t); Storage.prototype.setItem = () => {}; }, JSON.stringify(s)); await j.recarregar(); await leve(j);
  const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf; let t = 0, ap = null, av = '', aut, q = 0, wk = 0, p0; const avs = new Set();
    while (t < 40) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (S().apagada && aviso()) avs.add(aviso()); if (ap === null && c.bloqueio.quieta) { ap = t; aut = c.autonomia; p0 = P(); } if (ap !== null) { if (t - ap > .5 && w.faseMarcha()?.clipe === 'Walk') wk++; if (t - ap > 8.5) break; } }
    if (ap === null) return null; const p = P(); return { apagou: +ap.toFixed(1), aut, walkS: +(wk / 60).toFixed(1), de: 8, moveu: +Math.hypot(p[0] - p0[0], p[1] - p0[1]).toFixed(3), avs: [...avs] }; });
  console.log(sem, pos ? [pos.x, pos.z] : 'inicial', JSON.stringify(r)); if (r) { n++; if (r.walkS > 1) m++; }
}
console.log(`ESPERADO 0 apagadas marchando; OBTIDO ${m} de ${n}`); await j.fechar(); process.exit(0);
