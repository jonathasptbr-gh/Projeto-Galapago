// Giro da folha que cai: vAng = uTempo * aGiro * (1 + uVentoForca). Mede a velocidade angular real
// (derivada quadro a quadro, com os uniforms do jogo) contra a esperada aGiro*(1+uVentoForca).
import { abrir } from './servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42) });
const r = await j.ev(async (min) => {
  const g = window.__GALAPAGO__, c = window.__caca;
  g.tempo.pularPara({ estacao: 2, diaDaEstacao: 2, hora: 10 });
  await c.passar(300, 16.7);
  let m; g.scene.traverse((o) => { if (o.name === 'particulas_folhas') m = o; });
  const u = m.material.uniforms, giro = m.geometry.getAttribute('aGiro').array;
  const gm = giro.reduce((a, b) => a + b, 0) / giro.length;
  const faixas = []; let ant = null, t0 = performance.now(); const real0 = performance.now;
  const N = min * 60 * 10; let f = null;
  for (let k = 0; k < N; k++) {
    c.quadro(100); if (k % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    const T = u.uTempo.value, F = u.uVentoForca.value, a = T * gm * (1 + F);
    if (ant) {
      const w = (a - ant.a) / (T - ant.T), esp = gm * (1 + F);
      const mi = Math.floor(T / 60);
      if (!f || f.min !== mi) faixas.push(f = { min: mi, n: 0, espMax: 0, obtMax: 0, ruins: 0, tras: 0, F0: +F.toFixed(2), vis: 0 });
      f.n++; f.espMax = Math.max(f.espMax, esp); f.obtMax = Math.max(f.obtMax, Math.abs(w)); if (Math.abs(w) > 3 * esp) f.ruins++; if (w < 0) f.tras++; if (m.visible) f.vis++;
    }
    ant = { a, T };
  }
  return { gm, faixas: faixas.map((f) => ({ min: f.min, vento: f.F0, visivel: +(f.vis / f.n).toFixed(2), esperado_max_rad_s: +f.espMax.toFixed(2), obtido_max_rad_s: +f.obtMax.toFixed(2), fracao_3x: +(f.ruins / f.n).toFixed(2), fracao_ao_contrario: +(f.tras / f.n).toFixed(2) })) };
}, +(process.argv[3] ?? 8));
console.log(r.gm); console.table(r.faixas); console.log(j.erros);
await j.fechar(); process.exit(0);
