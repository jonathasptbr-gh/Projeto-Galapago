// AGD4: anoitecer do dia 40 no jogo real: uAguaBrilhoLua quadro a quadro, relógio do jogo; e fotos dos dois lados do degrau.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const D = new URL('.', import.meta.url).pathname;
const j = await abrir({ base: await servir(), semente: 42, largura: 300, altura: 400 });
console.log(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca;
  const a = g.agua; let m = -1, at; for (let z = 25; z < 55; z++) for (let x = 25; x < 55; x++) { let n = 0; for (let d = -5; d <= 5; d++) for (let e = -5; e <= 5; e++) if (a.agua[(z + d) * a.largura + x + e] > .1) n++; if (n > m) { m = n; at = [x, z]; } }
  g.corpo.cancelarRota(); g.corpo.pos = { x: at[0] * 32, y: at[1] * 32 };
  const props = g.pipeline.renderer.properties; let u = null; g.scene.traverse((o) => { if (o.material?.name === 'agua_contorno') u ??= props.get(o.material).uniforms; }); window.__u = u;
  const est = Math.floor(40 / 28), dia = 40 % 28; const e0 = g.tempo.pularPara({ estacao: est, diaDaEstacao: dia, hora: 18.78 }); const e = g.tempo.estado(); g.clima.forcar('limpo'); { const az = u.uAguaAstroLua.value; window.__k0 = az.toArray?.(); g.rig.yaw = Math.atan2(-az.x, -az.z); } await c.passar(50, 16.67);
  return [m, at, e.diaNoAno, e.hora, Object.keys(u).filter((k) => /lua/i.test(k))]; }));
console.log(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, u = window.__u, k = Object.keys(u).find((k) => /brilholua/i.test(k)); let ant = u[k].value.r; const L = []; let mx = 0, q = 0; const s = [];
  for (; q < 1500; q++) { c.quadro(1000 / 60); if (q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); const v = u[k].value.r; const e = g.tempo.estado(); s.push(v); if (Math.abs(v - ant) > .004) { L.push({ q, hora: e.hora, sol: e.elevacaoSol, lua: e.elevacaoLua, de: ant, para: v }); break; } ant = v; } const at = s.length; for (let i = 0; i < 0; i++) { if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0)); c.quadro(1000 / 60); s.push(u[k].value.r); } return { k, L, astro: u.uAguaAstroLua.value.toArray?.() }; }));
const foto = async (n, z) => { await j.ev(async (z) => { const c = window.__caca, k = Object.keys(window.__u).find((k) => /brilholua/i.test(k)); if (z) { const v = window.__u[k].value; v.setRGB(0, 0, 0); v.setRGB = () => ({ lerp: () => ({ multiplyScalar() {} }) }); } c.desenho = true; await c.passar(17, 17); }, z); await j.page.screenshot({ path: D + n, timeout: 60000 }); };
await foto('lua_com.png', 0); await foto('lua_sem.png', 1); await j.fechar(); process.exit(0);
