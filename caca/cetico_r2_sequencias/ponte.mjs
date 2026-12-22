// R2SEQ-2 (cético): só toques. O botão LEVAR À PONTE dá a ponte; o lobo é posto ao lado dela, o traço é guiado pelo dedo; bote = dois toques.
// controle: o mesmo traço/bote 6 m longe da ponte. ESPERADO: Δy por quadro no ar ≤ ~0,12 m.
import { abrir } from '../r2_sequencias/base.mjs';
const [sem, q] = [+(process.argv[2] ?? 123), process.argv[3] ?? 'x=48&z=-160'];
const j = await abrir({ semente: sem, query: q, largura: 412, altura: 915 }); await j.passar(500);
let txt; for (let t = 0; t < 5; t++) { txt = await j.ev(async () => { const b = document.getElementById('testePonte'); b.click(); await new Promise((r) => setTimeout(r, 1500)); return b.textContent; }); console.log(txt); await j.passar(1500); if (/\(\d+ M\)$/.test(txt)) break; await new Promise((r) => setTimeout(r, 2500)); await j.passar(1000); }
await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; const [ax, az] = [g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32]; let f = null, dm = 1e9;
  for (const k of g.cenaJanela.caidas()) { const d = Math.min(Math.hypot(k.x0 - ax, k.z0 - az), Math.hypot(k.x1 - ax, k.z1 - az)); if (d < dm) { dm = d; f = k; } }
  const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), u = [(f.x1 - f.x0) / L, (f.z1 - f.z0) / L], n = [-u[1], u[0]];
  window.PT = (s, l) => [f.x0 + u[0] * s + n[0] * l, f.z0 + u[1] * s + n[1] * l]; window.TL = L; window.NN = n; });
const L = await j.ev(() => TL);
const por = async (s, l, lado) => { await j.ev(([s, l, lado]) => { const g = __GALAPAGO__, c = g.corpo; c.cancelarRota(); const [x, z] = PT(s, l); c.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; c.olhar = { x: -NN[0] * lado, y: -NN[1] * lado }; c._autoEspera = 1e9; }, [s, l, lado]); await j.passar(2500); };
await j.ev(() => { window.LOG = []; const q0 = __caca.quadro; let a = null; __caca.quadro = (dt) => { q0(dt); const g = __GALAPAGO__, c = g.corpo, y = g.world.wolf.root.position.y; if (a !== null) LOG.push([y, c.z / 32, y - a, +c.noAr(), +!!c._naPonte]); a = y; }; });
const rel = async (nome) => { const o = await j.ev(() => { const l = LOG; LOG = []; return l; }); let i = 0; o.forEach((b, k) => { if (Math.abs(b[2]) > Math.abs(o[i][2])) i = k; }); const arMax = Math.max(0, ...o.filter((b) => b[3]).map((b) => Math.abs(b[2])));
  console.log(`${nome}: maior Δy ${o[i][2].toFixed(2)} (${o[i][3] ? 'ar' : 'chão'}), no ar ${arMax.toFixed(2)}, quadros no ar ${o.filter((b) => b[3]).length}, na ponte ${o.filter((b) => b[4]).length}`); if (Math.abs(o[i][2]) > .2) console.log('  y', o.slice(Math.max(0, i - 4), i + 6).map((b) => b[0].toFixed(2)).join(' '), '| z', o.slice(Math.max(0, i - 4), i + 6).map((b) => b[1].toFixed(2)).join(' ')); };
// dedo guiado: move na direção de tela que leva o fim do traço ao próximo alvo
const traco = async (alvos) => { let x = 206, y = 560; await j.toca('touchStart', [[x, y, 1]]); await j.passar(17); y -= 6; await j.toca('touchMove', [[x, y, 1]]); await j.passar(17); let k = 0, n = 0;
  while (k < alvos.length && n++ < 160) { const d = await j.ev(([s, l]) => { const g = __GALAPAGO__, c = g.corpo, t = c.traco.at(-1) ?? c.pos, [ax, az] = PT(s, l); const dx = ax - g.origem.x - t.x / 32, dz = az - g.origem.y - t.y / 32; const yw = g.rig.camera.matrixWorld.elements; const r = [yw[0], yw[2]], fr = [yw[8], yw[10]], nf = Math.hypot(...fr) || 1; return [dx * r[0] + dz * r[1], (dx * fr[0] + dz * fr[1]) / nf]; }, alvos[k]);
    const m = Math.hypot(...d); if (m < .25) { k++; continue; } const p = Math.min(6, 4 + m * 4); x += d[0] / m * p; y += d[1] / m * p; await j.toca('touchMove', [[x, y, 1]]); await j.passar(17); }
  await j.toca('touchEnd', []); return `alvos ${k}/${alvos.length}`; };
const bote = async () => { for (let i = 0; i < 2; i++) { await j.toca('touchStart', [[206, 300, 1]]); await j.passar(33); await j.toca('touchEnd', []); await j.passar(66); } };
for (const lado of [1, -1]) {
  await por(L * .3, lado * 1.8, lado); await j.ev(() => { LOG = []; }); const r = await traco([[L * .5, lado * .1], [L * .8, 0], [L + .8, 0]]); await j.passar(5000); await rel(`traço por toque, lado ${lado} (${r})`);
  await por(L * .4, lado * 1.4, lado); await j.ev(() => { LOG = []; }); await bote(); await j.passar(1500); await rel(`bote por dois toques, lado ${lado}`);
  await por(L * .4, lado * 7, lado); await j.ev(() => { LOG = []; }); await bote(); await j.passar(1500); await rel(`CONTROLE bote a 7 m, lado ${lado}`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
