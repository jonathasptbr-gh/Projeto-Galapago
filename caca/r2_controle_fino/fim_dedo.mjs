// O traço acaba (ela chega) com o dedo ainda na tela: ESPERADO parada no fim; OBTIDO?
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
// args: reta|laco|curto  cameraAuto(1|0)  segundos com o dedo parado depois do traço (0 = controle: solta logo)
const j = await abrir({ base: await servir(), semente: Number(process.argv[5] ?? 42), pref: { 'galapago-camera-auto': process.argv[3] ?? '1' } });
const forma = process.argv[2] ?? 'reta';
const est = () => j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo; return [c.pos.x, c.pos.y, c.rotaT, c.totalRota, c.traco.length ? c.traco[c.traco.length - 1] : null, c.emRota(), g.rig.yaw]; });
const f = (e) => `pos ${(e[0] / 32).toFixed(2)},${(e[1] / 32).toFixed(2)} rotaT ${(e[2] / 32).toFixed(2)}/${(e[3] / 32).toFixed(2)} m fim ${e[4] ? (e[4].x / 32).toFixed(2) + ',' + (e[4].y / 32).toFixed(2) : '-'} dist_fim ${e[4] ? (Math.hypot(e[0] - e[4].x, e[1] - e[4].y) / 32).toFixed(2) : '-'} rota ${e[5]} yaw ${(e[6]*57.3).toFixed(0)}`;
await j.passar(500);
console.log('inicio', f(await est()));
let pts = [];
if (forma === 'reta') for (let k = 1; k <= 12; k++) pts.push([120, 300 - k * 8]);
else if (forma === 'curto') for (let k = 1; k <= 8; k++) pts.push([120, 300 - k * 5]);
else if (forma === 'laco') { // sobe e volta pelo lado: termina perto do começo
  for (let k = 1; k <= 24; k++) { const a = k / 24 * 2 * Math.PI; const y = 300 - 45 * (1 - Math.cos(a)) * (a <= Math.PI ? 1 : 1); pts.push([120 + 22 * Math.sin(a), k <= 12 ? y : 210 + (y - 210) / 1.9]); }
}
await j.toque('touchStart', [[120, 300, 1]]);
for (const [x, y] of pts) { await j.toque('touchMove', [[x, y, 1]]); await j.passar(33); }
let ant = await est(), and = 0;
for (let s = 1; s <= Number(process.argv[4] ?? 13) * 2; s++) {
  await j.passar(500); const e = await est();
  and = Math.hypot(e[0] - ant[0], e[1] - ant[1]) / 32; ant = e;
  console.log(`dedo parado ${(s * .5).toFixed(1)}s`, f(e), 'andou', and.toFixed(2));
}
await j.toque('touchEnd', []);
for (let s = 1; s <= 14; s++) { await j.passar(400); const e = await est(); and = Math.hypot(e[0] - ant[0], e[1] - ant[1]) / 32; ant = e; console.log(`soltou +${(s * .4).toFixed(1)}s`, f(e), 'andou', and.toFixed(2)); }
console.log(j.erros); await j.fechar(); process.exit(0);
