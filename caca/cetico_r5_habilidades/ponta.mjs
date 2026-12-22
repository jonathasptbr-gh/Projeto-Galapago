// Cratera por toque com o CENTRO a `alem` m além da PONTA do tronco (pé a L+alem). argv: semente alem
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const [semente = 6, alem = 0] = process.argv.slice(2).map(Number); const base = await servir();
let n = 9; for (let q = 0; q < n && q < 4; q++) {
  const j = await abrir({ semente, base, pref: { 'galapago-hab-cratera': '1' } }); await j.passar(300);
  const f = await j.ev(([q, alem]) => { const g = __GALAPAGO__, o = g.origem; const ok = (v, a) => v > a + 9 && v < a + 71; const l = g.cenaJanela.caidas().filter((f) => ok(f.x0, o.x) && ok(f.x1, o.x) && ok(f.z0, o.y) && ok(f.z1, o.y)); const f = l[q]; if (!f) return { n: l.length }; const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), ux = (f.x1 - f.x0) / L, uz = (f.z1 - f.z0) / L, c = g.corpo; c.cancelarRota(); c._autoEspera = 1e9; c.pos = { x: (f.x0 + ux * (L + alem + 3) - o.x) * 32, y: (f.z0 + uz * (L + alem + 3) - o.y) * 32 }; c.olhar = { x: -ux, y: -uz }; return { ...f, L, n: l.length }; }, [q, alem]);
  n = f.n; if (!f.L) { await j.fechar(); break; }
  const conta = () => j.ev(([x, z]) => { const g = __GALAPAGO__; return { tronco: g.cenaJanela.caidas().some((v) => Math.hypot(v.x0 - x, v.z0 - z) < .05), cr: g.edicoesRelevo.map((e) => +Math.hypot(e.x - x, e.z - z).toFixed(2)) }; }, [f.x0, f.z0]);
  await j.passar(200); const a = await conta();
  await j.toque('touchStart', [[120, 300, 1]]); for (let k = 0; k < 12; k++) { await new Promise((r) => setTimeout(r, 50)); await j.passar(50); } await j.toque('touchEnd', []);
  for (let k = 0; k < 20; k++) { await j.passar(200); await new Promise((r) => setTimeout(r, 60)); }
  const d = await conta(); console.log(`s${semente} além ${alem} ${f.tipo} L=${f.L.toFixed(1)} antes ${a.tronco} depois ${d.tronco} pé→centro ${d.cr}  fora do buraco (raio 3): ${Math.max(0, d.cr[0] - 3).toFixed(1)} m ${!d.tronco ? 'SUMIU' : ''}`); await j.fechar();
}
process.exit(0);
