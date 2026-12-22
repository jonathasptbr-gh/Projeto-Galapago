// Varredura (sem defeito esperado): os mesmos 6 s a 10/20/30/60/120/240 fps; e a volta da aba (1 quadro de 30 s), dt 0 e negativo.
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': process.argv[2] ?? '1' } });
await j.passar(1000);
const r = await j.ev(async (LISTA) => {
  const g = window.__GALAPAGO__, c = window.__caca; const out = [];
  const m0 = { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 };
  const est = () => { const s = JSON.parse(g.registro()).sobrevivencia; return { fome: s.fome, sede: s.sede, sono: s.sono, t: g.tempo.segundos, v: g.world.wind.time.value, yaw: g.rig.yaw, x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32, fx: g.rig.focus.x, fz: g.rig.focus.z, nuv: g.world.nuvens?.uNuvemOff.value.x ?? 0 }; };
  const voltar = async () => { g.corpo.cancelarRota(); g.corpo.pos.x = (m0.x - g.origem.x) * 32; g.corpo.pos.y = (m0.z - g.origem.y) * 32; g.corpo.olhar = { x: 1, y: 0 }; g.rig.yaw = 0; g.rig.updatePosition(); };
  for (const fps of LISTA) {
    await voltar(); await c.passar(1500, 1000 / 60); await voltar(); await c.passar(100, 1000 / 60); await voltar();
    const p = { ...g.corpo.pos }, pts = [0, .5, 1].map((k) => ({ x: p.x + 480 * k, y: p.y }));
    g.corpo.comandar({ acao: 'mover', alvo: pts[2], pontos: pts }, g.mundo, g.alvos);
    const a = est(); await c.passar(3000, 1000 / fps); const b = est();
    out.push({ caso: fps + ' fps', andou: Math.hypot(b.x - a.x, b.z - a.z), atrasoCam: Math.hypot(b.fx - b.x, b.fz - b.z), yaw: b.yaw, relogio: b.t - a.t, vento: b.v - a.v, sede: (a.sede - b.sede) * 1e4, fome: (a.fome - b.fome) * 1e4, sono: (a.sono - b.sono) * 1e4 });
  }
  for (const [n, dt] of [['volta da aba 30 s', 30000], ['dt 0', 0], ['dt -5000', -5000], ['quadro seguinte', 16.7]]) { const a = est(); c.quadro(dt); const b = est(); out.push({ caso: n, andou: Math.hypot(b.x - a.x, b.z - a.z), atrasoCam: Math.hypot(b.fx - b.x, b.fz - b.z), yaw: b.yaw, relogio: b.t - a.t, vento: b.v - a.v }); }
  return out.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])));
}, (process.argv[3] ?? '60,10,20,30,120').split(',').map(Number));
console.table(r); console.log(j.erros); await j.fechar(); process.exit(0);
