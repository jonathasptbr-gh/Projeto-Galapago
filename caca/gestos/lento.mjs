// Com o dedo desenhando (inclusive parado na tela), o corpo anda a 0,35x; o caçador, a 1x.
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const med = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo; const r = JSON.parse(g.registro()); return { x: o.x + c.pos.x / 32, z: o.y + c.pos.y / 32, sprint: c.correndo(), rotaT: c.rotaT, per: r.perigo }; });
await j.passar(500);
console.log(JSON.stringify((await med()).per));
const corre = async (soltar) => {
  await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(200);
  await T('Start', [120, 300, 1]);
  for (let k = 1; k <= 16; k++) { await T('Move', [120, 300 - 10 * k + 0, 1]); await j.passar(17, 17); }
  if (soltar) await T('End', [120, 140, 1]);
  await j.passar(600); const a = await med(); await j.passar(1000); const b = await med();
  if (!soltar) await T('End', [120, 140, 1]);
  return (b.rotaT - a.rotaT) / 32;
};
const solto = await corre(true), preso = await corre(false);
console.log(`trote, 1 s: dedo solto ${solto.toFixed(2)} m, dedo ainda na tela no fim do traço ${preso.toFixed(2)} m (${(preso / solto).toFixed(2)}x)`);
console.log(j.erros); await j.fechar(); process.exit(0);
