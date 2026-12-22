// CLIMA-2: jogo real aberto longe (?x&z), semente 7; lê uVentoDir/uVentoTime/uVentoBase que os shaders usam e refaz o GLSL no pé do animal.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const [x, z] = [process.argv[2], process.argv[3]];
const j = await abrir({ base: await servir(), semente: 7, query: x ? `x=${x}&z=${z}` : '' });
for (const est of [process.argv[4] ?? "tempestade"]) {
  const r = await j.ev(async (est) => {
    const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar(est); for (let k = 0; k < 100; k++) c.quadro(100);
    const w = g.world, u = w.grama.uniforms, S = [[20, 4, 0, .5, 0], [7, 3, .35, .3, 1.7], [2.4, 2, -.5, .2, 4.1]];
    const T = Math.min(9, 0.6);
    const amostra = () => { const p = w.wolf.root?.position ?? g.rig.focus, d = window.__p ??= { x: g.rig.focus.x, z: g.rig.focus.z }; const D = w.wind.dir.value, t = w.wind.time.value;
      const ao = d.x * D.x + d.z * D.y, at = -d.x * D.y + d.z * D.x; let s = 0, q = 0; for (const [l, v, a, pe, f] of S) { const r = (T / (l / v)) ** 2, k = pe / (1 + r * r); s += k * (.5 + .5 * Math.sin(2 * Math.PI / l * (ao * Math.cos(a) + at * Math.sin(a) - v * t) + f)); q += k; }
      const m = .7 + .3 * (.5 + .5 * Math.sin(at * .23 + ao * .07 - t * .3)); const forte = Math.min(1, Math.max(0, (u.uVentoBase.value - .8) / 1.2)); return { v: m * s / q, ao, forte }; };
    let a = amostra(), sinal = 0, tr = 0, soma = 0, contra = 0, pior = 0, fm = 0; g.pipeline.render = () => {}; const N = 60 * 60;
    for (let k = 0; k < N; k++) { c.quadro(1000 / 60); if (k % 200 === 0) await new Promise((r) => setTimeout(r, 0)); const b = amostra(), d = b.v - a.v; soma += Math.abs(d); pior = Math.max(pior, Math.abs(d)); const s = Math.sign(d); if (s && s !== sinal) { tr++; sinal = s; } if (4 - (b.ao - a.ao) * 60 < 0) contra++; fm += b.forte; a = b; }
    return { est, foco: [window.__p.x | 0, window.__p.z | 0], vaivens_s: +(tr / 2 / 60).toFixed(2), ritmo: +(soma / 60).toFixed(2), piorDegrau: +pior.toFixed(3), contraPct: +(100 * contra / N).toFixed(0), pesoForte: +(fm / N).toFixed(2) };
  }, est); console.log(JSON.stringify(r));
}
console.log('erros', j.erros.length); await j.fechar(); process.exit(0);
