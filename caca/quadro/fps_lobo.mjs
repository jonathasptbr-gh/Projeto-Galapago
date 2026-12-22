// O mesmo trecho reto a 30/60/90/120/144 fps: tremor do lobo na tela e passada (patas presas no chão).
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const lento = process.argv[2] ?? 'trote';
const j = await abrir({ base: await servir(), semente: 42, largura: 412, altura: 915, pref: { 'galapago-camera-auto': '0' } });
await j.passar(1500);
const r = await j.ev(async ({ lento }) => {
  const g = window.__GALAPAGO__, c = window.__caca, PX = 32;
  const V = g.rig.focus.constructor;
  const p0 = { ...g.corpo.pos };
  const leitor = g.world.wolf.patas;
  let desv = null; const fx = leitor.fixar.bind(leitor); 
  leitor.fixar = (d) => { desv = d; return fx(d); };
  // rumo livre: o de rota aceita mais longa
  const PASSO = 8 * 40;
  const saida = [];
  for (const fps of [30, 60, 90, 120, 144, 240]) {
    let melhor = null;
    g.corpo.cancelarRota(); g.corpo.pos.x = p0.x; g.corpo.pos.y = p0.y;
    await c.passar(3000, 1000 / 60); g.corpo.cancelarRota(); g.corpo.pos.x = p0.x; g.corpo.pos.y = p0.y;
    await c.passar(300, 1000 / 60);
    g.corpo.cancelarRota();
    const a = window.__rumo ?? 0;
    const pts = [0, .25, .5, .75, 1].map((k) => ({ x: p0.x + Math.cos(a) * PASSO * k, y: p0.y + Math.sin(a) * PASSO * k }));
    const resp = g.corpo.comandar({ acao: 'mover', alvo: pts[4], pontos: pts }, g.mundo, g.alvos);
    const dt = 1000 / fps, tela = [], pre = [], vel = [];
    let pousos = 0; const t0 = [NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN]; const preso = [0, 0, 0, 0];
    let am = [], ant = null, presos = 0, n = 0, slip = 0, slipT = 0;
    for (let t = 0; t < 2600; t += dt) {
      c.quadro(dt);
      if (t < 1000) { continue; }
      n++;
      const w = g.world.wolf.root.position;
      const v = new V(w.x, w.y, w.z).project(g.rig.camera);
      tela.push([v.x * 0.5 * 720, v.y * 0.5 * 720 * 915 / 412]);
      // pés visíveis; preso = o ponto visível não anda
      const vis = leitor.ler([]).map((q) => ({ x: q.x, z: q.z, h: q.h }));
      if (ant) for (let i = 0; i < 4; i++) {
        const p = Math.hypot(vis[i].x - ant[i].x, vis[i].z - ant[i].z) < 1e-3;
        if (p) presos++;
        if (p && !preso[i]) pousos++;
        preso[i] = p;
      }
      ant = vis;
    }
    // tremor: 2ª diferença da posição na tela, em px de 720p
    let tr = 0, mx = 0;
    for (let i = 2; i < tela.length; i++) { const d = Math.hypot(tela[i][0] - 2 * tela[i - 1][0] + tela[i - 2][0], tela[i][1] - 2 * tela[i - 1][1] + tela[i - 2][1]); tr += d; mx = Math.max(mx, d); }
    saida.push({ fps, resp, trote: g.corpo.trotando(), andou_m: +(Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / PX).toFixed(2), tremorMedio_px720: +(tr / (tela.length - 2)).toFixed(3), tremorMax: +mx.toFixed(2), patasPresas_pct: +(100 * presos / (4 * n)).toFixed(1), pousosPresos: pousos });
  }
  return saida;
}, { lento });
console.table(r); console.log(j.erros);
await j.fechar(); process.exit(0);
