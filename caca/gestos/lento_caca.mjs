// Corrida travada (segurar com rota e arrastar o mesmo dedo) com o carnívoro atrás: dedo na tela × dedo solto.
import { abrir } from './base.mjs';
const T = (j, t, ...p) => j.toque('touch' + t, p);
const med = (j) => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo, r = JSON.parse(g.registro()); return { x: o.x + c.pos.x / 32, z: o.y + c.pos.y / 32, sprint: c.correndo(), rotaT: c.rotaT / 32, car: r.perigo?.cacadores?.carnivoro, vida: r.sobrevivencia?.vida }; });
for (const soltar of [true, false]) {
  const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
  await j.passar(500);
  await T(j, 'Start', [120, 400, 1]);
  for (let k = 1; k <= 10; k++) { await T(j, 'Move', [120, 400 - 10 * k, 1]); await j.passar(17, 17); }
  await T(j, 'End', [120, 300, 1]);
  await j.passar(100);
  await T(j, 'Start', [120, 460, 2]); await j.passar(500); // segurar: corre
  console.log(' correndo:', (await med(j)).sprint);
  await j.ev(() => document.getElementById('predadorPerto').click());
  for (let k = 1; k <= 30; k++) { await T(j, 'Move', [120, 460 - 13 * k, 2]); await j.passar(8.5, 8.5); }
  if (soltar) await T(j, 'End', [120, 70, 2]);
  let a = await med(j);
  for (let s = 0; s < 6; s++) {
    await j.passar(500); const b = await med(j);
    const d = (p, q) => p && q ? Math.hypot(p.x - q.x, p.z - q.z) : NaN;
    console.log(` ${soltar ? 'SOLTO' : 'NA TELA'} t=${(s + 1) / 2}s ela ${(d(a, b) / .5).toFixed(1)} m/s sprint=${b.sprint} | carnívoro ${JSON.stringify(b.car)?.slice(0, 170)} vel ${(d(a.car, b.car) / .5).toFixed(1)} dist ${d(b, b.car).toFixed(1)} vida ${b.vida}`);
    a = b;
  }
  console.log(j.erros); await j.fechar();
}
process.exit(0);
