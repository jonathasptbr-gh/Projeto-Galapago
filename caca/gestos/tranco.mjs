// O MESMO toque de 90 ms no lobo, com e sem um tranco de 250 ms da thread principal no meio.
import { abrir } from './base.mjs'; // só vale a linha em que o dedo ficou < 260 ms na tela (toque_max_ms)
const j = await abrir({ semente: 42, relogio: false, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const aviso = () => j.ev(() => document.getElementById('avisoNec').textContent);
await j.ev(() => { window.ev = []; for (const t of ['pointerdown', 'pointerup']) addEventListener(t, (e) => ev.push([t, +e.timeStamp.toFixed(0), +performance.now().toFixed(0)]), true); });
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
for (const ms of [0, 300, 0, 300, 0, 300, 0, 300]) {
  await dorme(3000);
  const [x, y] = await j.ev(() => { const g = window.__GALAPAGO__, p = g.world.wolf.root.position, v = p.clone().project(g.rig.camera); ev.length = 0; return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await T('Start', [x, y, 1]);
  const t0 = Date.now();
  let p = null; if (ms) p = j.ev((ms) => { const t = performance.now(); while (performance.now() - t < ms); }, ms);
  await dorme(90); const s = T('End', [x, y, 1]); await s; await p; await dorme(700);
  const e = await j.ev(() => ev);
  console.log(`tranco ${ms} ms: dedo ${e[1][1] - e[0][1]} ms na tela pelo timeStamp; o jogo mediu ${e[1][2] - e[0][2]} ms; aviso "${await aviso()}" (esperado SEM SONO)`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
