// JAN-2 com o caçador À FRENTE (na tela) na hora da troca. Põe ela 3 m antes da linha e o caçador nasce perto.
import { comecar } from './apoio.mjs';
const sem = +(process.argv[2] ?? 123);
const j = await comecar({ semente: sem }); await j.andar(20);
const id = 'reativo:2';
for (let r = 0; r < 5; r++) {
  await j.ev(() => document.getElementById('chamarHerbivoro').click()); await j.andar(6, 1);
  const inf = await j.ev((id) => { const k = window.__k, b = k.bicho(id), e = k.eu(), g = window.__GALAPAGO__; return { b, e, o: [g.origem.x, g.origem.y] }; }, id);
  if (!inf.b) { console.log('sem bicho'); continue; }
  // recua até o meio da janela e vai do bicho para a linha de troca: ela entre a linha e o bicho
  const dx = inf.b.x - inf.e.x, dz = inf.b.z - inf.e.z, eixoX = Math.abs(dx) > Math.abs(dz), s = Math.sign(eixoX ? dx : dz);
  const lin = (eixoX ? inf.o[0] : inf.o[1]) + (s > 0 ? 56 : 24);
  await j.ev(async ([x, z]) => { const k = window.__k; k.por(x, z); await k.andar(12, 12); }, eixoX ? [lin - s * 2, inf.e.z] : [inf.e.x, lin - s * 2]);
  await j.ev(() => document.getElementById('chamarHerbivoro').click()); await j.andar(6);
  const b = await j.ev((id) => { const k = window.__k, b = k.bicho(id); if (!b) return null; k.virar(b.x, b.z); return { b, e: k.eu(), t: k.tela(b.x, b.z) }; }, id);
  if (!b) continue;
  await j.tocar(b.t[0], b.t[1]); await j.andar(24);
  const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId);
  await j.arrastar(180, 540, 330); await j.soltar();
  const q = await j.andar(110, 5); let n = 0;
  for (let i = 1; i < q.length - 1; i++) if (q[i - 1].o.join() !== q[i].o.join()) { n++; const D = (p, w) => p.anel && w.anel && +Math.hypot(p.anel.x - w.anel.x, p.anel.z - w.anel.z).toFixed(2);
    console.log('TROCA', q[i - 1].o, q[i].o, 'marca', q[i].marca, 'anel m', D(q[i - 1], q[i]), D(q[i], q[i + 1]), 'tela', q[i - 1].anel?.tela, q[i].anel?.tela, q[i + 1].anel?.tela); }
  console.log('rodada', r, 'marca', m, 'trocas', n, 'bicho na tela', b.t.map(Math.round));
}
console.log(j.erros); process.exit(0);
