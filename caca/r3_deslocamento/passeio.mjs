// Sem tocar em nada: o passeio sozinho. ESPERADO: o corpo vira aos poucos, como no traço (até 720 graus/s = 12 graus/quadro).
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480 });
await j.passar(300);
const r = await j.ev(async (seg) => { const g = __GALAPAGO__, w = g.world.wolf, c = g.corpo, o = []; let ry = w.root.rotation.y, px = g.origem.x + c.pos.x / 32, pz = g.origem.y + c.pos.y / 32, ox = g.origem.x; const jumps = []; let t = 0, molh = 0;
  for (let k = 0; k < seg * 60; k++) { __caca.quadro(1000 / 60); t += 1 / 60; let d = w.root.rotation.y - ry; d = Math.atan2(Math.sin(d), Math.cos(d)) * 57.3; ry = w.root.rotation.y; if (Math.abs(d) > 12.5) jumps.push([+t.toFixed(2), Math.round(d), c.autonomia, w.faseMarcha().clipe]); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); }
  return { jumps, andou: Math.hypot(g.origem.x + c.pos.x / 32 - px, g.origem.y + c.pos.y / 32 - pz) }; }, +(process.argv[3] ?? 90));
console.log('viradas acima de 12,5 graus num quadro:', r.jumps.length, 'maior', Math.max(0, ...r.jumps.map((x) => Math.abs(x[1])))); console.log(JSON.stringify(r.jumps)); console.log('deslocou', r.andou.toFixed(1), 'm', j.erros);
await j.fechar(); process.exit(0);
