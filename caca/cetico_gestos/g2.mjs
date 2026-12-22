// GEST-2: outra semente; 2 s de trote com o dedo solto × parado na tela no fim do traço; quanto anda ela, a fome e a presa/caçador.
import { abrir } from '../gestos/base.mjs';
const j = await abrir({ semente: 7, largura: 300, altura: 640, pref: { 'galapago-sobrevivencia': '1' } });
const med = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo, r = JSON.parse(g.registro()); return { x: o.x + c.pos.x / 32, z: o.y + c.pos.y / 32, sede: r.sobrevivencia.sede, sono: r.sobrevivencia.sono, h: g.tempo?.estado?.().hora ?? null, car: r.perigo?.cacadores?.carnivoro, rota: c.emRota(), restante: (c.totalTraco() - c.tracoT) / 32 }; });
await j.passar(500);
for (const ms of [100, 1000]) for (const solto of [true, false]) {
  await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); }); await j.passar(500);
  await j.toque('touchStart', [[230, 300, 1]]);
  for (let k = 1; k <= 12; k++) { await j.toque('touchMove', [[230 - 14 * k, 300 + 10 * k, 1]]); await j.passar(17, 17); }
  if (solto) await j.toque('touchEnd', []);
  await j.passar(400, 17);
  const a = await med(); let d = 0, p = a; for (let k = 0; k < 10; k++) { await j.passar(ms / 10, 1000 / 60); const q = await med(); d += Math.hypot(q.x - p.x, q.z - p.z); p = q; }
  if (ms === 1000) console.log(`${solto ? 'SOLTO ' : 'NA TELA (parado)'} ela anda ${d.toFixed(2)} m em 1 s; sede ${(a.sede - p.sede).toFixed(4)}, rota ${p.rota}, hora ${a.h}->${p.h}`);
  if (!solto) await j.toque('touchEnd', []);
  await j.passar(50);
}
console.log(j.erros); await j.fechar(); process.exit(0);
