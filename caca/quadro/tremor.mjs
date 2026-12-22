// QUADRO-1: o lobo treme na tela quando os quadros não caem em 1/60 s exatos.
// O mesmo trote reto e a mesma corrida; mede, por quadro, quanto o lobo se desloca NA TELA fora do movimento
// uniforme (2ª diferença da posição projetada, px num buffer de 720 px de largura).
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 412, altura: 915, pref: { 'galapago-camera-auto': '0' } });
await j.passar(1500);
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, c = window.__caca, PX = 32;
  const V = g.rig.focus.constructor;
  const m0 = { x: g.origem.x + g.corpo.pos.x / PX, z: g.origem.y + g.corpo.pos.y / PX };
  const voltar = () => { g.corpo.cancelarRota(); g.corpo.pos.x = (m0.x - g.origem.x) * PX; g.corpo.pos.y = (m0.z - g.origem.y) * PX; };
  // sequência de dt (ms) de cada caso
  let s = 7; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const casos = {
    '60 fps exatos': () => 1000 / 60, '30 fps': () => 1000 / 30,
    '60 Hz, carimbo 16,6/16,7': () => (rnd() < 2 / 3 ? 16.7 : 16.6),
    '50 fps': () => 20, '45 fps': () => 1000 / 45, '40 fps': () => 25,
    '120 Hz, quadro de 8,3 ou 16,7': () => (rnd() < .5 ? 1000 / 60 : 1000 / 120),
    '90 fps': () => 1000 / 90, '120 fps': () => 1000 / 120, '144 fps': () => 1000 / 144,
  };
  const saida = [];
  for (const [nome, prox] of Object.entries(casos)) {
    voltar(); await c.passar(2500, 1000 / 60); voltar(); await c.passar(200, 1000 / 60); voltar();
    const p0 = { ...g.corpo.pos };
    const pts = [0, .25, .5, .75, 1].map((k) => ({ x: p0.x + 320 * k, y: p0.y }));
    g.corpo.comandar({ acao: 'mover', alvo: pts[4], pontos: pts }, g.mundo, g.alvos);
    const d1 = []; let ant = null, k = 0, parados = 0, duplos = 0, antW = null;
    for (let t = 0; t < 2600;) {
      const dt = prox(); t += dt; c.quadro(dt);
      if (++k % 16 === 0) await new Promise((q) => setTimeout(q, 0));
      if (t < 1100) continue;
      const w = g.world.wolf.root.position;
      const v = new V(w.x, w.y, w.z).project(g.rig.camera);
      const p = [v.x * 360, v.y * 360 * 915 / 412];
      if (ant) d1.push([p[0] - ant[0], p[1] - ant[1]]);
      if (antW) { const a = Math.hypot(w.x - antW.x, w.z - antW.z); if (a < 1e-6) parados++; else if (a > 0.08) duplos++; }
      ant = p; antW = { x: w.x, z: w.z };
    }
    let tr = 0, mx = 0;
    for (let i = 1; i < d1.length; i++) { const d = Math.hypot(d1[i][0] - d1[i - 1][0], d1[i][1] - d1[i - 1][1]); tr += d; mx = Math.max(mx, d); }
    saida.push({ caso: nome, quadros: d1.length, semPasso: parados, passoDuplo: duplos, tremorMedio_px: +(tr / (d1.length - 1)).toFixed(2), tremorMax_px: +mx.toFixed(2) });
  }
  return saida;
});
console.table(r);
console.log('ESPERADO: tremor perto do de 60 fps exatos em toda cadência. OBTIDO: ver tremorMedio_px.');
console.log(j.erros);
await j.fechar(); process.exit(0);
