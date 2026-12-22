// AGD4: congela um quadro e troca só uAguaBrilhoLua (0 x 0,043 do degrau x 0 de novo): pixels da água.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const D = new URL('.', import.meta.url).pathname;
const j = await abrir({ base: await servir(), semente: 42, largura: 300, altura: 400 });
await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar('limpo'); const a = g.agua; let m = -1, at; for (let z = 25; z < 55; z++) for (let x = 25; x < 55; x++) { let n = 0; for (let d = -5; d <= 5; d++) for (let e = -5; e <= 5; e++) if (a.agua[(z + d) * a.largura + x + e] > .1) n++; if (n > m) { m = n; at = [x, z]; } } g.corpo.cancelarRota(); g.corpo.pos = { x: at[0] * 32, y: at[1] * 32 };
  const props = g.pipeline.renderer.properties; let u = null; g.scene.traverse((o) => { if (o.material?.name === 'agua_contorno') u ??= props.get(o.material).uniforms; }); window.__u = u; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 12, hora: 18.86 }); const az = u.uAguaAstroLua.value; await c.passar(60, 20); g.rig.yaw = Math.atan2(-az.x, -az.z); g.rig.height *= 0.6; await c.passar(2000, 40); window.__p = g.rig.pitch; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 12, hora: 18.86 });
  const v = u.uAguaBrilhoLua.value; window.__f = null; const s0 = v.setRGB.bind(v); v.setRGB = (r) => { s0(window.__b, window.__b, window.__b * .9); return { lerp: () => ({ multiplyScalar() {} }) }; }; window.__b = 0; });
for (const [n, b] of [['px0.png',0],['px1.png',.043],['px3.png',.28],['px2.png',0]]) { await j.ev(async (b) => { window.__b = b; window.__caca.desenho = true; await window.__caca.passar(.001, .001); }, b); await j.page.screenshot({ path: D + n, timeout: 60000 }); }
await j.fechar(); process.exit(0);
