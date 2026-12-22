// JAN-2: caçador marcado por toque e À FRENTE; ela corre para ele por um traço e cruza a linha de troca.
import { comecar } from './apoio.mjs';
const sem = +(process.argv[2] ?? 123), id = 'reativo:2';
const j = await comecar({ semente: sem }); await j.andar(20);
let n = 0;
for (let r = 0; r < 6 && n < 2; r++) {
  if (await j.ev(() => window.__GALAPAGO__.corpo.marcaId) !== id) {
    await j.ev(() => document.getElementById('chamarHerbivoro').click()); await j.andar(6, 1);
    const t = await j.ev((id) => { const k = window.__k, b = k.bicho(id); if (!b) return null; k.virar(b.x, b.z); return k.tela(b.x, b.z); }, id);
    if (!t) continue; await j.tocar(t[0], t[1]); await j.andar(24, 1);
    if (await j.ev(() => window.__GALAPAGO__.corpo.marcaId) !== id) { console.log('toque sem marca', t.map(Math.round)); continue; }
  }
  const p = await j.ev(async (id) => { const k = window.__k, b = k.bicho(id); const L = Math.round((b.x - 8) / 16) * 16 + 8, s = b.x > L ? 1 : -1;
    k.por(L - s * 24, b.z); await k.andar(60, 6); k.por(L - s * 1.5, b.z); await k.andar(30, 6); const c = k.bicho(id); if (!c) return null; k.virar(c.x, c.z); await k.andar(2); const d = k.bicho(id), st = k.st(); return { L, s, st, b: d, t: d && k.tela(d.x, d.z) }; }, id);
  console.log('rodada', r, JSON.stringify(p)); if (!p) continue;
  await j.arrastar(180, 540, 330, 4); await j.soltar();
  const q = await j.andar(45, 5); await j.ev(([L, s]) => { const k = window.__k; k.por(L + s * .2, k.eu().z); }, [p.L, p.s]); q.push(...await j.andar(6, 5)); let normal = 0;
  const D = (a, b) => a.anel && b.anel && +Math.hypot(a.anel.x - b.anel.x, a.anel.z - b.anel.z).toFixed(2);
  for (let i = 1; i < q.length - 1; i++) if (q[i - 1].o.join() !== q[i].o.join()) { n++; console.log('TROCA', q[i - 1].o, q[i].o, 'marca', q[i].marca, 'anel anda (m)', D(q[i - 1], q[i]), D(q[i], q[i + 1]), 'tela', JSON.stringify([q[i - 1], q[i], q[i + 1]].map((s) => s.anel?.tela))); i++; } else normal = Math.max(normal, D(q[i - 1], q[i]) || 0);
  console.log('  maior passo do anel nos outros quadros', normal);
}
console.log(j.erros); process.exit(0);
