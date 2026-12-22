// Tudo por TOQUE real, outra semente: beira do lago, segura 2x (crateras à frente), traça rota através da água, e bote na água funda.
// args: semente query sobrevivencia ncrateras
import { abrir, fim } from '../r4_agua_funda/base.mjs';
const [s, q, sob, n] = [+(process.argv[2] ?? 99), process.argv[3] ?? '', process.argv[4] ?? '0', +(process.argv[5] ?? 2)];
const j = await abrir({ semente: s, query: q, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': sob } });
await j.passar(500);
// água natural mais funda da janela, longe da borda; beira com reta na água
const alvo = await j.ev(() => { const G = __GALAPAGO__, m = G.janela, a = G.agua, [ox, oz] = m.origem; let b = null;
  for (let z = oz + 14; z < oz + 66; z++) for (let x = ox + 14; x < ox + 66; x++) { const P = (u, v) => G.profundidadeAgua(u + .5, v + .5); const p = P(x, z); if (p < .2) continue;
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let k = 0; while (k < 12 && P(x + ux * k, z + uz * k) > .05) k++; const larg = k; let soma = 0; for (let i = 0; i < k; i++) soma += P(x + ux * i, z + uz * i); if (larg >= 5 && larg < 12 && P(x - ux * 3, z - uz * 3) <= .05) { const nota = soma; if (!b || nota > b.nota) b = { x: x + .5, z: z + .5, ux, uz, p, larg, nota }; } } }
  return b; });
console.log('lago', JSON.stringify(alvo)); if (!alvo) await fim(j);
globalThis.A = alvo;
const st = () => j.ev(() => { const G = __GALAPAGO__, m = T.m(), l = T.lam(m.x, m.z), c = G.corpo; return { x: +m.x.toFixed(2), z: +m.z.toFixed(2), prof: +G.profundidadeAgua(m.x, m.z).toFixed(2), topo: l === null ? null : +(T.topo().alto - l).toFixed(3), porte: c.porte, rota: c.emRota(), ar: c.noAr() }; });
const dir = () => j.ev(([ux, uz]) => { const G = __GALAPAGO__, cam = G.camera ?? G.rig.camera, m = T.m(), V = G.world.wolf.root.position.clone().constructor; const y = G.world.wolf.root.position.y; const w = G.world.wolf.root.position; const p = (d) => { const v = new V(w.x + ux * d, y, w.z + uz * d).project(cam); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; }; return [p(0), p(1)]; }, [alvo.ux, alvo.uz]);
// 1. chega à beira/dentro do lago, vira para a água
await j.ev(async (a) => { T.por(a.x - a.ux * 2, a.z - a.uz * 2); await __caca.passar(1500, 16.7); }, alvo);
let d = await dir(); console.log('tela', JSON.stringify(d));
const traço = async (passos, px) => { const [p0, p1] = await dir(); const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); const u = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L]; const a = [180 - u[0] * passos * px / 2, 380 - u[1] * passos * px / 2]; await j.toque('touchStart', [[a[0], a[1], 1]]); for (let k = 1; k <= passos; k++) { await j.toque('touchMove', [[a[0] + u[0] * px * k, a[1] + u[1] * px * k, 1]]); await j.passar(33); } await j.toque('touchEnd', []); };
await traço(8, 6); for (let k = 0; k < 40; k++) { await j.passar(100); if (!(await st()).rota) break; } await j.ev(() => { __GALAPAGO__.corpo._autoEspera = 1e9; });
console.log('na beira', JSON.stringify(await st()));
if (n) { for (let k = 0; k < n; k++) { await j.toque('touchStart', [[60, 520, 1]]); await j.passar(1200); await new Promise((r) => setTimeout(r, 50)); await j.toque('touchEnd', []); await j.passar(600); }
  await j.passar(9000); const e = await j.ev(() => __GALAPAGO__.edicoesRelevo.map((e) => ({ ...e, prof: __GALAPAGO__.profundidadeAgua(e.x, e.z) }))); console.log('crateras por segurar', JSON.stringify(e)); }
// 2. travessia por traço
const reg = async (rot) => { let sub = 0, mol = 0, travada = 0, onde = null, min = 9; let ant = await st(); for (let k = 0; k < 120; k++) { await j.passar(100); const c = await st(); if (c.topo !== null) { mol++; if (c.topo < 0) sub++; min = Math.min(min, c.topo); } if (c.rota && Math.hypot(c.x - ant.x, c.z - ant.z) < .01) { travada++; onde ??= c; } ant = c; if (!c.rota) break; }
  const L = onde && await j.ev((o) => { const G = __GALAPAGO__; let mx = 0; for (let a = 0; a < 16; a++) mx = Math.max(mx, G.mundo.inclinacaoNo(T.p(o.x + Math.cos(a * .3927) * .2, o.z + Math.sin(a * .3927) * .2))); return mx; }, onde);
  console.log(rot, `na água ${(mol / 10).toFixed(1)} s, inteira submersa ${(sub / 10).toFixed(1)} s (topo−lâmina mín ${min}); travada com rota ${(travada / 10).toFixed(1)} s`, onde ? JSON.stringify(onde) + ` leito em volta até ${L.toFixed(0)}°` : '', 'fim', JSON.stringify(ant)); };
await traço(20, 10); await reg('travessia por traço:');
// 3. bote por toque duplo, do centro da cratera (ou do meio do lago = controle)
const c = await j.ev((a) => { const e = __GALAPAGO__.edicoesRelevo.at(-1); return e ? [e.x, e.z] : [a.x + a.ux * 2, a.z + a.uz * 2]; }, alvo);
for (let r = 0; r < 8; r++) { await j.ev(async ([c, r]) => { T.por(...c); await __caca.passar(120, 16.7); __GALAPAGO__.corpo.olhar = { x: Math.cos(r * Math.PI / 4), y: Math.sin(r * Math.PI / 4) }; }, [c, r]);
  for (let k = 0; k < 2; k++) { await j.toque('touchStart', [[40, 560, 1]]); await j.passar(33); await j.toque('touchEnd', []); await j.passar(33); }
  console.log(`bote ${r * 45}°`, await j.ev(async () => { const m0 = T.m(); const G = __GALAPAGO__; let far = 0, tr = 0, a = m0, fy = null, voou = false; const y0 = T.lam(m0.x, m0.z); for (let k = 0; k < 70; k++) { __caca.quadro(16.7); voou ||= G.corpo.noAr(); const q = T.m(), d = Math.hypot(q.x - m0.x, q.z - m0.z); if (d > far) { far = d; fy = q; } if (d < far - .001) tr = Math.max(tr, Math.hypot(q.x - a.x, q.z - a.z)); a = q; } const ys = fy ? (T.lam(fy.x, fy.z) ?? G.mundo.alturaEm(T.p(fy.x, fy.z))) : NaN; return `voou ${voou} foi ${far.toFixed(2)} (superfície ${(ys - y0).toFixed(2)} acima; terra=${fy && T.lam(fy.x, fy.z) === null}) recuo num quadro ${tr.toFixed(2)} ficou ${Math.hypot(a.x - m0.x, a.z - m0.z).toFixed(2)}`; })); }
// 4. da cratera para fora, traço por toque em 12 direções de tela
if (n) { let tr = 0; for (let r = 0; r < 12; r++) { await j.ev(async (c) => { T.por(...c); await __caca.passar(200, 16.7); }, c); const u = [Math.cos(r * Math.PI / 6), Math.sin(r * Math.PI / 6)];
  await j.toque('touchStart', [[180, 380, 1]]); for (let k = 1; k <= 14; k++) { await j.toque('touchMove', [[180 + u[0] * 10 * k, 380 + u[1] * 10 * k, 1]]); await j.passar(33); } await j.toque('touchEnd', []);
  const R = await j.ev(async (c) => { const G = __GALAPAGO__; let a = T.m(), par = 0, o = null, k = 0; for (; k < 600 && G.corpo.emRota(); k++) { __caca.quadro(16.7); const m = T.m(); if (Math.hypot(m.x - a.x, m.z - a.z) < .0003) { par++; o ??= m; } a = m; if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); }
    let mx = 0; if (o) for (let i = 0; i < 16; i++) mx = Math.max(mx, G.mundo.inclinacaoNo(T.p(o.x + Math.cos(i * .3927) * .15, o.z + Math.sin(i * .3927) * .15))); return { s: +(k / 60).toFixed(1), parada: +(par / 60).toFixed(1), prof: o && +G.profundidadeAgua(o.x, o.z).toFixed(2), leito: mx && +mx.toFixed(0), saiu: +Math.hypot(a.x - c[0], a.z - c[1]).toFixed(2) }; }, c);
  if (R.parada > 2 && R.prof >= .45) tr++; console.log(`rumo tela ${r * 30}°`, JSON.stringify(R)); } console.log(`ESPERADO 0 rumos travados em água funda; OBTIDO ${tr} de 12`); }
await fim(j);
