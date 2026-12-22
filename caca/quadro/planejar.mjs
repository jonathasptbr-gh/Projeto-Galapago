// QUADRO-3: riscando (dedo na tela desenhando) o tempo lento (0,35×) vale só para a criatura; o carnívoro, o relógio e a fome seguem a 1×.
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1', 'galapago-camera-auto': '0' } });
await j.passar(1000);
const est = () => j.ev(() => { const g = window.__GALAPAGO__; const r = JSON.parse(g.registro()); return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32, t: g.tempo.segundos, r: Object.keys(r).filter((k) => /perigo|cacad|sobre/i.test(k)), perigo: r.perigo ?? null, vida: r.sobrevivencia?.vida }; });
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
console.log((await est()).r, JSON.stringify((await est()).perigo).slice(0, 600));
const cac = (e) => e.perigo?.carnivoro ?? e.perigo?.cacadores?.carnivoro ?? null;
async function correr(riscando) {
  await j.ev(() => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); });
  await j.passar(1500);
  // risco comprido para cima
  await j.toque('touchStart', [[206, 500, 1]]);
  for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[206, 500 - k * 25, 1]]); await j.passar(17); }
  if (!riscando) await j.toque('touchEnd', []);
  await j.passar(500);
  await j.ev(() => document.querySelector('#predadorPerto').click());
  await j.passar(100);
  const a = await est();
  await j.passar(1500);
  const b = await est();
  if (riscando) await j.toque('touchEnd', []);
  return { riscando, ela_ms: +(d(a, b) / 1.5).toFixed(2), relogio_s: +(b.t - a.t).toFixed(1), cacadorAntes: JSON.stringify(cac(a)), depois: JSON.stringify(cac(b)) };
}
console.log(await correr(false)); console.log(await correr(true)); console.log(j.erros);
await j.fechar(); process.exit(0);
