// Compara o mundo antes e depois de recarregar dentro de uma cratera nova (em terra e na beira da água).
import { abrir, est, curto, por } from './apoio.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ semente: sem });
const foto = () => j.ev(() => {
  const g = window.__GALAPAGO__, o = g.origem, e = g.edicoesRelevo, out = { prof: [], arv: [], cam: [] };
  for (const s of e) for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    const x = s.x + dx, z = s.z + dz; out.prof.push([+x.toFixed(1), +z.toFixed(1), +g.profundidadeAgua(x, z).toFixed(3)]);
  }
  out.arv = Object.fromEntries(Object.entries(g.vegetacao).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  const m = g.mundo; let cam = 0; out.col = m.colisores?.length ?? m._colisores?.length ?? null;
  return out;
});
// acha a beira de água mais perto
const beira = await j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, p = g.corpo.pos; let b = null, d = 1e9; for (let i = 8; i < 72; i++) for (let k = 8; k < 72; k++) { const x = o.x + i + .5, z = o.y + k + .5; if (g.profundidadeAgua(x, z) > 0.3) continue; if (g.profundidadeAgua(x + 2, z) > 0.2 && g.profundidadeAgua(x, z) < .02) { const q = Math.hypot(i - p.x / 32, k - p.y / 32); if (q < d) { d = q; b = [x, z]; } } } return b; });
console.log('beira', beira);
await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.passar(1000);
if (beira) { await por(j, ...beira); await j.ev(() => { window.__GALAPAGO__.corpo.olhar = { x: 1, y: 0 }; window.__GALAPAGO__.editarRelevo('cratera'); }); }
for (let k = 0; k < 10; k++) { await j.passar(2000, 33); await new Promise((r) => setTimeout(r, 150)); }
const e = (await j.ev(() => window.__GALAPAGO__.edicoesRelevo)); console.log('selos', JSON.stringify(e));
await por(j, e.at(-1).x, e.at(-1).z); await j.passar(300);
const A = await foto(), a = await est(j); console.log('ANTES ', curto(a), JSON.stringify(A.arv));
await j.recarregar(); await j.passar(100);
const comp = async (n) => { const B = await foto(); let s = 0, mx = 0, w = null; A.prof.forEach((p, i) => { const q = Math.abs(p[2] - B.prof[i][2]); s += q; if (q > mx) { mx = q; w = [p, B.prof[i]]; } }); console.log(n, curto(await est(j)), JSON.stringify(B.arv), 'dif média prof', (s / A.prof.length).toFixed(3), 'máx', mx.toFixed(3), JSON.stringify(w)); };
await comp('DEPOIS 0,1s'); await j.passar(20000, 33); await comp('DEPOIS 20s');
console.log(j.erros); await j.fechar(); process.exit(0);
