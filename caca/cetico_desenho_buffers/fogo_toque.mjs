// BUF-2 e BUF-3 por TOQUE REAL: impacto do tiro (fila corpo.impactos, o caminho do tiro em main.ts: umidade e clima valem) no pé da árvore; por toque, segurar parada = cratera.
import { abrir, T, instalar } from './comum.mjs';
const sem = +(process.argv[2] ?? 11), foto = process.argv[3];
const j = await abrir({ semente: sem, pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
await instalar(j);
await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 1, diaDaEstacao: 12, hora: 12 })); await j.passar(300);
const arvs = await j.ev(() => window.__GALAPAGO__.arvoresFruto(70).map((a) => ({ x: a.x, z: a.z })));
console.log('árvores', arvs.length); const t0 = Date.now(); let alvo = null, antes;
for (const a of arvs.slice(+(process.argv[4] ?? 0))) {
  if (Date.now() - t0 > 60e3) break;
  await j.ev((a) => K.por(a, 3), a); await j.passar(1000, 33);
  antes = await j.ev((a) => ({ f: K.frutos(a), copa: K.copa(a) }), a); if (antes.f[0] < 4) continue;
  await j.ev((a) => K.por(a, 3), a);
  await j.ev((a) => { const g = window.__GALAPAGO__; g.corpo.impactos.push({ x: (a.x-g.origem.x)*32, y: (a.z-g.origem.y)*32 }); }, a);
  await j.passar(6000, 50);
  const c = await j.ev((a) => K.copa(a), a);
  console.log('tiro: copa', antes.copa, '->', c);
  if (c < antes.copa * 0.95) { alvo = a; break; }
}
if (!alvo) { console.log('nenhuma queimou', j.erros); await j.fechar(); process.exit(0); }
const contr = await j.ev(async (a) => { const g = window.__GALAPAGO__; let m = null; for (const b of g.arvoresFruto(40)) { if (Math.hypot(b.x-a.x,b.z-a.z) < 3) continue; const f = K.frutos(b); if (f[0] > 3 && K.copa(b) > 0) { m = { x: b.x, z: b.z, f0: f[0] }; break; } } return m; }, alvo);
for (let k = 0; k < 8; k++) { await j.passar(4000, 50); if (await j.ev((a) => K.copa(a), alvo) === 0 && k > 4) break; }
const fim = await j.ev((a) => ({ f: K.frutos(a), copa: K.copa(a) }), alvo);
console.log(`BUF-2 antes ${JSON.stringify(antes)}; ESPERADO 0 no galho com copa 0; OBTIDO ${JSON.stringify(fim)}; controle (árvore não queimada) ${contr ? contr.f0 + ' -> ' + JSON.stringify(await j.ev((b) => ({ f: K.frutos(b), copa: K.copa(b) }), contr)) : 'sem'}`);
if (foto) { await j.ev(async () => { const c = window.__caca; c.desenho = true; for (let i = 0; i < 2; i++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 50)); } }); await j.page.screenshot({ path: foto, timeout: 60000 }); console.log('frutos na tela', JSON.stringify(await j.ev((a) => { const g = window.__GALAPAGO__, l = []; g.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.tipo === 'fruto') { const b = o.geometry.getAttribute('aBase').array, e = o.matrixWorld.elements, M = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (Math.hypot(b[i*4]+e[12]-a.x, b[i*4+2]+e[14]-a.z) < 0.1) { const v = g.rig.focus.clone().set(M[i*16+12]+e[12], M[i*16+13]+e[13], M[i*16+14]+e[14]).project(g.rig.camera); l.push([Math.round((v.x+1)*120), Math.round((1-v.y)*240)]); } } }); return l; }, alvo))); await j.ev(() => { window.__caca.desenho = false; }); }
// cratera: para a ~7,5 m, de frente; segura parada. Conta os quadros com a copa de volta.
await j.ev((a) => K.por(a, 7.7), alvo); await j.passar(1500, 33);
await j.ev((a) => K.por(a, 7.7), alvo); await j.passar(50, 17); // o passeio automático daria rota
await T(j, 'Start', [120, 440, 2]);
const s = await j.ev(async (a) => { const g = window.__GALAPAGO__, c = window.__caca, n = g.edicoesRelevo.length, o = []; let nasce = -1;
  for (let q = 0; q < 360; q++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 2)); if (nasce < 0 && g.edicoesRelevo.length > n) nasce = q; const v = K.copa(a), u = o.at(-1); if (u && u[0] === v) u[1]++; else o.push([v, 1]); if (nasce >= 0 && q > nasce + 60) break; }
  const e = g.edicoesRelevo.at(-1); return { nasce, dist: e && +Math.hypot(e.x - a.x, e.z - a.z).toFixed(2), o }; }, alvo);
await T(j, 'End');
console.log(`BUF-3 cratera no quadro ${s.nasce}, a ${s.dist} m; ESPERADO copa 0 sempre; OBTIDO ${s.o.map(([v, n]) => `${v} por ${n}`).join(' -> ')}`);
console.log(j.erros); await j.fechar(); process.exit(0);
