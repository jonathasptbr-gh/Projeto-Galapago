// CLIMA-3 e 4: outono, semente 7, jogo real, clima natural, 25 min seguidos; ângulo da folha pelos uniforms. Depois fim do outono e controle no inverno.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 7 }); const D = 86400;
await j.ev((s) => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; g.tempo.segundos = s; g.scene.traverse((o) => { if (o.name === 'particulas_folhas') window.__f = o; }); }, 60 * D);
const t0 = Date.now(); let min = 0;
while (min < 26 && Date.now() - t0 < 110000) {
  const r = await j.ev(async () => { const c = window.__caca, u = window.__f.material.uniforms; const A = () => u.uTempo.value * 1.3 * (1 + u.uVentoForca.value); let a = A(), p = 0, s = 0, neg = 0, n = 0; for (let k = 0; k < 1200; k++) { c.quadro(100); if (k % 100 === 0) await new Promise((r) => setTimeout(r, 0)); const b = A(), v = (b - a) / .1; a = b; p = Math.max(p, Math.abs(v)); s += Math.abs(v); if (v < 0) neg++; n++; } return { uTempo: +u.uTempo.value.toFixed(0), pior_rad_s: +p.toFixed(1), media: +(s / n).toFixed(1), contraPct: +(100 * neg / n).toFixed(0), folhas: window.__f.geometry.drawRange.count }; });
  min += 2; console.log('min', min, JSON.stringify(r));
}
for (const [n, d] of [['outono meio', 70.5], ['outono 27, 12h', 82.5], ['outono 28, 12h', 83.5], ['inverno 2 (controle)', 85.5], ['primavera 1, 12h', 112.5], ['primavera 12', 123.5]]) console.log(n, JSON.stringify(await j.ev((s) => { const g = window.__GALAPAGO__, c = window.__caca; g.tempo.segundos = s; for (let k = 0; k < 120; k++) c.quadro(100); return { uQuedaT3: +g.world.folhagem.uQuedaT3.value.toFixed(3), folhas: window.__f.visible ? window.__f.geometry.drawRange.count : 0, clima: g.clima.atualizar(g.tempo.estado()).rotulo }; }, d * D)));
console.log('erros', j.erros.length); await j.fechar(); process.exit(0);
