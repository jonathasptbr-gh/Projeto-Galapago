// FOGO-1 e FOGO-4: impacto do tiro no pé (fila do corpo, com umidade e clima valendo); cratera por segurar de verdade. Controles: árvore de fruto e árvore do mesmo chunk não queimadas.
import { abrir, T, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
await instalar(j); await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 12 })); await j.passar(300);
const arvs = await j.ev(() => window.__GALAPAGO__.arvoresFruto(70)); let a, antes; const t0 = Date.now();
for (const b of arvs) { if (Date.now() - t0 > 50e3) break; await j.ev((b) => K.por(b, 3), b); await j.passar(800, 33); antes = await j.ev((b) => [K.copa(b), K.frutos(b)], b); if (antes[1][0] < 3) continue;
  await j.ev((b) => { K.por(b, 3); K.tiro(b); }, b); await j.passar(6000, 50); if (await j.ev((b) => K.copa(b), b) < antes[0] * 0.95) { a = b; break; } }
if (!a) { console.log('nada queimou', arvs.length, antes); await j.fechar(); process.exit(0); }
await j.ev((b) => K.por(b, 4), a); const c = await j.ev((a) => window.__GALAPAGO__.arvoresFruto(12).filter((b) => Math.hypot(b.x-a.x, b.z-a.z) > 3).map((b) => ({ x: b.x, z: b.z, f: K.frutos(b) })).find((b) => b.f[0] > 2) ?? null, a);
for (let s = 0; s < 30; s += 5) { await j.passar(5000, 50); if (s % 10 === 0) await j.ev((b) => K.por(b, 4), a); }
await j.passar(200);
const est = () => j.ev((a) => { const g = window.__GALAPAGO__; return { copa: K.copa(a), frutos: K.frutos(a), estado: g.fogo.estado({ x: Math.floor(a.x)-g.origem.x, y: Math.floor(a.z)-g.origem.y }) }; }, a);
console.log('FOGO-1 antes', antes, 'depois', await est(), 'controle', c, c && await j.ev((c) => [K.copa(c), K.frutos(c)], c));
// ainda derruba? corre contra a árvore queimada
await j.ev((a) => K.por(a, 5), a); await j.passar(100);
const n0 = await j.ev(() => window.__GALAPAGO__.frutos());
await T(j, 'Start', [120, 400, 1]); for (let k = 1; k <= 10; k++) { await T(j, 'Move', [120, 400 - 20 * k, 1]); await j.passar(17, 17); } await T(j, 'End'); await j.passar(50); await T(j, 'Start', [120, 440, 2]); await j.passar(4000, 25); await T(j, 'End');
console.log('esbarrão na árvore queimada: balanços/caídos', n0, '->', await j.ev(() => window.__GALAPAGO__.frutos()));
// FOGO-4
const viz = await j.ev((a) => window.__GALAPAGO__.vegetacao.arvores.map((v) => ({ x: v.x, z: v.z })).find((v) => Math.floor(v.x/16) === Math.floor(a.x/16) && Math.floor(v.z/16) === Math.floor(a.z/16) && Math.hypot(v.x-a.x, v.z-a.z) > 3 && K.copa(v) > 0.2) ?? null, a);
await j.ev((a) => K.por(a, 7.7), a); await j.passar(1200, 33); await j.ev((a) => K.por(a, 7.7), a); await j.passar(50, 17);
await T(j, 'Start', [120, 440, 2]);
const s = await j.ev(async ([a, v]) => { const g = window.__GALAPAGO__, k = window.__caca, n = g.edicoesRelevo.length, o = [], w = []; let nasce = -1; const add = (o, v) => { const u = o.at(-1); if (u && u[0] === v) u[1]++; else o.push([v, 1]); };
  for (let q = 0; q < 400; q++) { k.quadro(16.7); await new Promise((r) => setTimeout(r, 3)); if (nasce < 0 && g.edicoesRelevo.length > n) nasce = q; add(o, K.copa(a)); if (v) add(w, K.copa(v)); if (nasce >= 0 && q > nasce + 150) break; }
  const e = g.edicoesRelevo.at(-1); return { nasce, dist: e && +Math.hypot(e.x-a.x, e.z-a.z).toFixed(2), o, w }; }, [a, viz]); await T(j, 'End');
const f = (o) => o.map(([v, n]) => `${v} x${n}`).join(' -> ');
console.log(`FOGO-4 cratera no quadro ${s.nasce} a ${s.dist} m; copa queimada: ${f(s.o)} (esperado sempre 0); controle verde: ${f(s.w)}`);
console.log(j.erros); await j.fechar(); process.exit(0);
