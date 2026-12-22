// Cético QUADRO-1: rota riscada por toque real, semente 7. Posição do lobo na tela (px, buffer 720) por quadro.
// Controle A: 60 fps exatos. Controle B: a mesma cadência, mas com o lobo reposicionado pela fração do acumulador (interpolação feita aqui).
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const j = await abrir({ base: await servir(), semente: 7, largura: 412, altura: 915, pref: { 'galapago-camera-auto': '0' } });
await j.passar(1000);
for (const fps of [60, 120, 90, 45]) {
  await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(1000);
  await j.toque('touchStart', [[206, 600, 1]]);
  for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[206, 600 - k * 40, 1]]); await j.passar(17); }
  await j.toque('touchEnd', []); await j.passar(700);
  const r = await j.ev(async (fps) => {
    const g = window.__GALAPAGO__, c = window.__caca, V = g.rig.focus.constructor, s = [];
    const N = Math.round(fps * 0.8);
    for (let i = 0; i < N; i++) { c.quadro(1000 / fps); const w = g.world.wolf.root.position; const v = new V(w.x, w.y, w.z).project(g.rig.camera);
      const f = g.rig.focus; const h = new V(f.x, f.y, f.z);
      s.push([v.x * 360, v.y * 360 * innerHeight / innerWidth, w.x, w.z, h.x, h.z, g.corpo.emRota()]); if (i % 8 === 0) await new Promise((q) => setTimeout(q, 0)); }
    const acel = (a, b) => { let t = 0, m = 0, n = 0; for (let i = 2; i < s.length; i++) { const d = Math.hypot(s[i][a] - 2 * s[i-1][a] + s[i-2][a], s[i][b] - 2 * s[i-1][b] + s[i-2][b]); t += d; m = Math.max(m, d); n++; } return [+(t / n).toFixed(4), +m.toFixed(4)]; };
    const passos = s.slice(1).map((q, i) => +Math.hypot(q[2] - s[i][2], q[3] - s[i][3]).toFixed(3));
    // vaivém: desvio da posição na tela contra a média móvel de 2 quadros (amplitude real vista)
    let vv = 0; for (let i = 1; i < s.length - 1; i++) vv = Math.max(vv, Math.hypot(s[i][0] - (s[i-1][0] + s[i+1][0]) / 2, s[i][1] - (s[i-1][1] + s[i+1][1]) / 2));
    return { fps, emRota: s.at(-1)[6], lobo_tela_px: acel(0, 1), amplitude_px: +vv.toFixed(2), foco_camera_m: acel(4, 5), passos_m: passos.slice(10, 20).join(' ') };
  }, fps);
  console.log(JSON.stringify(r));
}
console.log(j.erros); await j.fechar(); process.exit(0);
