// Imagem: pássaro no poleiro de árvore nua (inverno). A câmera do jogo em volta dele.
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: 42, largura: 540, altura: 960 }); await j.passar(500);
const r = await j.ev(async (est) => { const g = __GALAPAGO__, c = __caca; const e = g.tempo.estado(); g.tempo.pularPara({ estacao: est, diaDaEstacao: 14, hora: 12 }); for (let k = 0; k < 20; k++) c.quadro(60);
  const p = F.pos(); const bs = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.poleiroY !== null).map((b) => ({ b, t: g.vegetacao.arvores.reduce((m, a) => (Math.hypot(a.x - b.x, a.z - b.z) < Math.hypot(m.x - b.x, m.z - b.z) ? a : m)) }));
  const q = bs.filter((o) => !/conif|pinh|sempre/i.test(o.t.especie)).sort((a, b) => Math.hypot(a.b.x - p.x, a.b.z - p.z) - Math.hypot(b.b.x - p.x, b.b.z - p.z))[0]; if (!q) return bs.map((o) => o.t.especie);
  F.ir(q.b.x, q.b.z + 3); g.rig.height = 6; for (let k = 0; k < 12; k++) c.quadro(40); c.desenho = true; g.rig.height = 6; c.quadro(16); c.quadro(16); g.rig.camera.updateMatrixWorld(true);
  const v = g.rig.camera.position.clone().set(q.b.x, q.b.poleiroY, q.b.z).project(g.rig.camera); const pe = g.rig.camera.position.clone().set(q.t.x, g.rig.focus.y, q.t.z).project(g.rig.camera); return { pe: [(pe.x + 1) * 270, (1 - pe.y) * 480], esp: q.t.especie, porte: q.t.porte, dist: Math.hypot(q.b.x - q.t.x, q.b.z - q.t.z), alto: q.b.poleiroY - g.rig.focus.y, px: [(v.x + 1) * 270, (1 - v.y) * 480], estado: q.b.estado, h: g.rig.height }; }, Number(process.argv[2] ?? 3));
console.log(r); await j.page.screenshot({ path: `/tmp/claude-0/s/989411346146/scratchpad/wt/caca/r2_fauna/copa_nua_${process.argv[2] ?? 3}.png` }); console.log(j.erros); await j.fechar(); process.exit(0);
