// Vida retomada do save (sem botões de teste): fome 40 %, sede 20 %, a ~2,5 m da água. UM traço real até a beira, solta e olha 10 s.
// ESPERADO: bebe até encher (2 controles: fome 90 %; carnívora com a mesma fome). OBTIDO com o defeito: larga a água com sede baixa.
import { abrir, instalar, save } from '../r4_vida_real/ap.mjs';
const [sem, dia, F, S, N] = [1234, 63, .4, .2, 3].map((v, i) => Number(process.argv[2 + i] ?? v)), T0 = Date.now(), h = dia * 86400 + 9 * 3600;
const pos = ([x, z]) => ({ semente: sem, origemX: Math.floor((x - 40) / 16) * 16, origemZ: Math.floor((z - 40) / 16) * 16, x, z, olharX: 1, olharZ: 0 });
const abre = async (v, p, dieta) => { const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-dieta': dieta, 'galapago-vida-v1': save(sem, v, {}, p, h) } }); await instalar(j);
  await j.ev(() => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; window.molha = (X, Z) => { for (let k = 0; k < 8; k++) if (g.profundidadeAgua(X + .8 * Math.cos(k * .785), Z + .8 * Math.sin(k * .785)) > .03) return true; return false; }; }); await j.passar(300, 50); return j; };
let j = await abre({ fome: F, sede: 1 }, null, 'onivora');
const L = await j.ev(async ([T, N]) => { const g = window.__GALAPAGO__; let s = 99; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, px = g.mundo.celulaPx, r = []; const ok = (x, z) => g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie');
  while (Date.now() < T && r.length < N) { const X = g.origem.x + 18 + rnd() * 44, Z = g.origem.y + 18 + rnd() * 44; if (!ok(X, Z) || g.profundidadeAgua(X, Z) > .02 || !window.molha(X, Z)) continue; const a = rnd() * 6.283, A = [X + 2.5 * Math.cos(a), Z + 2.5 * Math.sin(a)]; if (!ok(...A) || window.molha(...A)) continue; if (r.some((q) => Math.hypot(q.P[0] - X, q.P[1] - Z) < 6)) continue;
    g.corpo.cancelarRota(); g.corpo.pos = { x: (X - g.origem.x) * px, y: (Z - g.origem.y) * px }; await window.__caca.passar(600, 50); const i = window.S().instintoAlvo; const d = i ? Math.hypot(i.x - X, i.z - Z) : 0; if (d > 2 && d < 12) r.push({ P: [X, Z], A, fruto: +d.toFixed(1) }); } return r; }, [T0 + 60000, N]);
await j.fechar(); console.log(`semente ${sem} dia ${dia}: ${L.length} lugares`);
for (const l of L) for (const [nome, v, d] of [['onívora fome baixa', { fome: F, sede: S }, 'onivora'], ['controle: fome 90 %', { fome: .9, sede: S }, 'onivora'], ['controle: carnívora, mesma fome', { fome: F, sede: S }, 'carnivora']]) {
  if (Date.now() - T0 > 150000) break; j = await abre(v, pos(l.A), d);
  let [dx, dy] = await j.ev(([p, q]) => { const A = window.tela(...p, 0), B = window.tela(...q, 0); return [B[0] - A[0], B[1] - A[1]]; }, [await j.ev(() => window.P()), l.P]); // o traço vale 1:1 na tela a menos do fator medido
  dx /= 2; if (dy > 0) dy /= 2; const k = Math.max(1, 24 / Math.hypot(dx, dy)); dx *= k; dy *= k;
  await j.toque('touchStart', [[150, 330, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[150 + dx * q / 6, 330 + dy * q / 6, 1]]); await j.passar(33, 33); } await j.toque('touchEnd', []);
  const o = []; for (let t = .5; t <= 10; t += .5) { await j.passar(500, 1000 / 30); o.push(await j.ev(() => `${Math.round(window.S().sede * 100)}%${window.molha(...window.P()) ? 'B' : '-'}${window.S().ida ? 'i' : ''}`) + (o.av !== (o.av = await j.ev(() => window.aviso())) ? `"${o.av}"` : '')); }
  console.log(`fruto a ${l.fruto} m | ${nome}: ${o.join(' ')}`); if (j.erros.length) console.log(j.erros.slice(0, 2)); await j.fechar(); }
process.exit(0);
