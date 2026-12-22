// O rato (e o esquilo) volta para casa em passinhos com pausa: o rumo DESENHADO (matriz da instância) entre dois quadros.
import { jogo } from './apoio.mjs';
const semente = Number(process.argv[2] ?? 42);
const j = await jogo({ semente }); await j.passar(1500);
const r = await j.ev(async (qual) => {
  const g = __GALAPAGO__, c = __caca, sc = g.scene; const mF = sc.getObjectByName('microfauna-formas'), mC = sc.getObjectByName('cenario-formas') ;
  const out = [];
  const rumo = (m, x, z) => { let best = null, d0 = 0.02; for (let i = 0; i < m.count; i++) { const a = m.instanceMatrix.array, k = i * 16, d = Math.hypot(a[k + 12] - x, a[k + 14] - z); if (d < d0) { d0 = d; best = Math.atan2(-a[k + 2], a[k]); } } return best; };
  const dif = (a, b) => { let d = a - b; d -= Math.round(d / 6.283185307) * 6.283185307; return Math.abs(d) * 57.2958; };
  for (const [esp, mapa, malha] of [['rato', F.bichos, mF], ['esquilo', F.seres, mC]].filter((q) => q[0] === qual)) {
    const b = [...mapa.values()].filter((b) => b.esp === esp && b.estado === 'livre').sort((a, b) => { const p = F.pos(); return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z); })[0];
    if (!b) { out.push([esp, 'nenhum']); continue; }
    F.ir(b.x + 2, b.z); // ao lado
    g.corpo.comandar({ acao: 'mover', alvo: { x: (b.x - g.origem.x) * 32, y: (b.z - g.origem.y) * 32 }, pontos: [{ x: (b.x - g.origem.x) * 32, y: (b.z - g.origem.y) * 32 }] }, g.mundo, g.alvos);
    for (let k = 0; k < 20; k++) c.quadro(16.7);
    const e1 = b.estado;
    F.ir(b.x + 10, b.z); // ela sai para longe e fica
    const giros = []; let ant = null, est = [], tt = 0;
    for (let k = 0; k < 30 * 48; k++) { c.quadro(33.3); tt += 0.0333; if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0));
      if (est.at(-1) !== b.estado) est.push(b.estado);
      if (k % 300 === 0) { const p = F.pos(); if (Math.hypot(p.x - b.x, p.z - b.z) < 9.5 || Math.hypot(p.x - b.x, p.z - b.z) > 20) F.ir(b.x + 11, b.z); }
      const ru = b.estado === 'livre' && !(b.sobe > 0) ? rumo(malha, b.x, b.z) : null;
      if (ru !== null && ant !== null) { const d = dif(ru, ant); if (d > 15) giros.push([+tt.toFixed(1), Math.round(d), +Math.hypot(b.x - b.casaX, b.z - b.casaZ).toFixed(2)]); }
      ant = ru; }
    out.push([esp, 'assustou:' + e1, est.join('>'), 'giros > 15° num quadro de 33 ms [t s, graus, m até a casa]: ' + JSON.stringify(giros)]);
  }
  return out;
}, process.argv[3] ?? 'rato');
for (const l of r) console.log(l.join('\n  '));
console.log(j.erros); await j.fechar(); process.exit(0);
