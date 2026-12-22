import { abrir } from './base.mjs';
const j = await abrir({ semente: 123, query: 'x=48&z=-160' });
console.log(await j.ev(() => { const g = __GALAPAGO__, m = g.mundo; const c = {}; let mx = 0; const o = g.origem; for (let y = 10; y < m.alturaGrade - 10; y++) for (let x = 10; x < m.largura - 10; x++) { const a = m.alturaEm({ x: x * 32, y: y * 32 }), b = m.alturaEm({ x: x * 32 + 96, y: y * 32 }); const k = Math.round((b - a) * 2) / 2; c[k] = (c[k] ?? 0) + 1; mx = Math.max(mx, m.inclinacaoNo({ x: x * 32, y: y * 32 })); } return { o, w: m.largura, h: m.alturaGrade, c, mx, rel: !!m.relevo, pos: g.corpo.pos }; }));
await j.fechar(); process.exit(0);
