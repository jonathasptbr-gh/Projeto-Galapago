// R2-2: (a) traço que chega de lado e segue pelo tronco-ponte; (b) bote atravessando a ponte por cima. y do MODELO por quadro.
import { abrir } from './base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 123), query: process.argv[3] ?? 'x=48&z=-160', largura: 412, altura: 915 });
await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf, res = []; const b = document.getElementById('testePonte'); b.click(); await new Promise((r) => setTimeout(r, 500));
  const px = () => [g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32], P = (x, z) => ({ x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }); const [ax, az] = px();
  let f = null, dm = 9; for (const k of g.cenaJanela.caidas()) for (const [x, z] of [[k.x0, k.z0], [k.x1, k.z1]]) { const d = Math.hypot(x - ax, z - az); if (d < dm) { dm = d; f = k; } }
  const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), u = [(f.x1 - f.x0) / L, (f.z1 - f.z0) / L], n = [-u[1], u[0]]; const pt = (s, l) => [f.x0 + u[0] * s + n[0] * l, f.z0 + u[1] * s + n[1] * l];
  const corre = async (nome, ini, fn, N) => { c.cancelarRota(); c.pos = P(...ini); c._autoEspera = 1e9; for (let k = 0; k < 60; k++) { __caca.quadro(1000 / 60); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } fn(); let a = w.root.position.y; const o = []; for (let k = 0; k < N; k++) { __caca.quadro(1000 / 60); const y = w.root.position.y; o.push([k, y, c.z / 32, y - a, c.noAr(), !!c._naPonte, ...px()]); a = y; } res.push([nome, o]); };
  for (const lado of [1, -1]) for (const s of [L * .25, L * .5]) {
    await corre(`traço de lado ${lado} s=${s.toFixed(1)}/${L.toFixed(1)}`, pt(s - 2.6, lado * 1.8), () => { c.tracar([{ ...c.pos }, P(...pt(s, lado * .1)), P(...pt(L * .75, 0)), P(...pt(L + 1, 0))], g.mundo, true, []); c.finalizarRota([]); }, 200);
    await corre(`bote por cima ${lado} s=${s.toFixed(1)}`, pt(s, lado * 1.4), () => { c.olhar = { x: -n[0] * lado, y: -n[1] * lado }; c.comandar({ acao: 'pular' }, g.mundo, []); }, 40); }
  return res; });
for (const [n, o] of r) { const m = o.reduce((a, b) => (Math.abs(b[3]) > Math.abs(a[3]) ? b : a)); console.log(`${n}: maior Δy ${m[3].toFixed(2)} m no q${m[0]} (${m[4] ? 'ar' : 'chão'})`); if (Math.abs(m[3]) > .25) console.log('   y:', o.slice(Math.max(0, m[0] - 6), m[0] + 8).map((l) => l[1].toFixed(2)).join(' '), '| pulo:', o.slice(Math.max(0, m[0] - 6), m[0] + 8).map((l) => l[2].toFixed(2)).join(' ')); }
console.log(j.erros); await j.fechar(); process.exit(0);
