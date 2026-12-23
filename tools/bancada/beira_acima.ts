// Bancada: quanto do rio fica mais alto que o chão seco ao lado dele (nível da água − chão, a ~0,5..0,9 u da beira).
// Rodar: tools/bancada/beira_acima.sh "42 7 2 6" [r][m]  (r = RELEVO_NOVO, m = MARGEM_NO_CHAO, se o ramo as tem). ~1 min por semente.
// Sai: % da margem acima de 0,05..1 u, os piores [altura, x, z] e a causa provável dos > 0,15 u.
import { aguaFixaEm, aguaComBordaEm, margemVivaDoRelevo } from '../../web/src/sim/mapa/relevo';
import { alturaJogoEm } from '../../web/src/sim/mapa/altura_jogo';
import { troncosNaCurva } from '../../web/src/sim/mapa/beira_mata';
//OPCAO
const s = Number(process.argv[2]), R = 420;
const h = (x: number, z: number) => alturaJogoEm(x, z, s);
const ab = (x: number, z: number) => aguaComBordaEm(x, z, s) as any;
// margem: ponto seco com agua a ate 0,6 u; queda = nivel ali - chao no ponto seco (a 0,5..1 u da beira)
const cls = [0.05, 0.15, 0.3, 0.6, 1]; const n = [0, 0, 0, 0, 0]; let tot = 0; const piores: any[] = [];
const testa = (x: number, z: number) => { const o = ab(x, z); if (o.agua || !(o.borda > -0.9 && o.borda < -0.45)) return null; let nv = NaN, tipo = ''; for (let k = 0; k < 8 && !(nv === nv); k++) { const a = ab(x + 1.1 * Math.cos(k * .785), z + 1.1 * Math.sin(k * .785)).agua; if (a) { nv = a.nivel; tipo = a.tipo; } } if (nv !== nv) return null; return { q: nv - h(x, z), tipo }; };
const t0 = Date.now();
for (let z = -R; z < R && Date.now() - t0 < 60000; z += 1.7) for (let x = -R; x < R; x += 1.7) { const r = testa(x, z); if (!r || r.tipo !== 'rio') continue; tot++; cls.forEach((c, i) => { if (r.q > c) n[i]++; }); if (r.q > 0.15) piores.push([+r.q.toFixed(2), +x.toFixed(1), +z.toFixed(1)]); }
const tr = troncosNaCurva(-R, -R, R, R, s, ab, (x, z) => margemVivaDoRelevo(x, z, s), h);
let pt = 0; const m = [0, 0, 0, 0, 0]; let comT = 0; const ex: any[] = [];
for (const t of tr) { let pior = -9, px = 0, pz = 0; for (let l = -1; l <= 5; l += 0.4) for (let q = -1.6; q <= 1.6; q += 0.4) { const x = t.x + t.dx * l - t.dz * q, z = t.z + t.dz * l + t.dx * q; const r = testa(x, z); if (!r) continue; pt++; cls.forEach((c, i) => { if (r.q > c) m[i]++; }); if (r.q > pior) { pior = r.q; px = x; pz = z; } } if (pior > 0.15) { comT++; ex.push([+pior.toFixed(2), +t.x.toFixed(1), +t.z.toFixed(1)]); } }
const pc = (a: number[], T: number) => a.map((v, i) => `>${cls[i]}: ${(100 * v / T).toFixed(2)}%`).join('  ');
console.log(`s${s} margem do rio (${tot} pontos)  ${pc(n, tot)}`); console.log(`   perto de tronco (${tr.length} troncos, ${pt} pontos)  ${pc(m, pt)}; troncos com borda >0,15: ${comT}`);
console.log('   piores', JSON.stringify(piores.sort((a, b) => b[0] - a[0]).slice(0, 4)), 'troncos', JSON.stringify(ex.sort((a, b) => b[0] - a[0]).slice(0, 4)));

const causas: any = {}; const soma = (k: string) => { causas[k] = (causas[k] ?? 0) + 1; };
for (const [q, x, z] of piores) { const mv: any = margemVivaDoRelevo(x, z, s); let nv = -9, outra = 9; for (let r = 0.6; r <= 6; r += 0.6) for (let k = 0; k < 16; k++) { const a = ab(x + r * Math.cos(k * .3927), z + r * Math.sin(k * .3927)).agua; if (a) { nv = Math.max(nv, a.nivel); outra = Math.min(outra, a.nivel); } } const base = Math.min(...[2, 3, 4].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const X = x + r * Math.cos(k * .785), Z = z + r * Math.sin(k * .785); return ab(X, Z).agua ? 9 : h(X, Z); }))); soma(nv - outra > 0.25 ? 'outra agua mais baixa a ate 6 u' : base < nv - 0.3 ? 'terreno cai para longe (crista/encosta)' : 'cova rasa junto da beira'); }
console.log('   causas dos >0,15:', JSON.stringify(causas));
