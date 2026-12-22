// O carnívoro a persegue pela troca de janela, e depois o teleporte: salto do bicho por quadro, zona no lugar certo, e se ele congela.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; F.clic('chamarCarnivoro'); c.quadro(33);
  let o0 = g.origem.x + ',' + g.origem.y, trocas = [], maior = 0, parado = 0, hits = 0, maxY = 0, congel = 0; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); if (e.includes('levou:golpe')) hits++; return e; };
  const G = g.scene.children.find((o) => o.type === 'Group' && o.children[0]?.material?.color?.getHex?.() === 0x4a3a30); let ant = null;
  for (let k = 0; k < 900; k++) { const q = F.c.carnivoro; const p = F.pos(); if (k % 10 === 0) { F.clic('reporNecessidades'); } q.estado = q.ataque || q.golpeT > 0 ? q.estado : 'perseguir'; q.motivo = 'fome'; q.fome = 1; q.folego = 1; q.lugar = { x: p.x, z: p.z }; 
    F.ir(p.x + 0.13, p.z); const antes = { x: q.x, z: q.z }, golpe = q.golpeT > 0; c.quadro(33); const dd = Math.hypot(q.x - antes.x, q.z - antes.z); if (!golpe) maior = Math.max(maior, dd); if (!q.ataque && !golpe && dd < 1e-6 && Math.hypot(q.x - p.x, q.z - p.z) > 1.5) congel++; if (ant !== null) maxY = Math.max(maxY, Math.abs(G.position.y - ant)); ant = G.position.y;
    const o = g.origem.x + ',' + g.origem.y; if (o !== o0) { trocas.push({ k, dist: +Math.hypot(q.x - p.x, q.z - p.z).toFixed(1), passo: +dd.toFixed(2) }); o0 = o; } if (k % 4 === 0) await new Promise((r) => setTimeout(r, 6)); }
  return { trocas, 'maior passo dele num quadro (m)': +maior.toFixed(2), 'maior salto de altura num quadro (u)': +maxY.toFixed(2), 'quadros congelado': congel, hits };
});
console.log(r); console.log(j.erros); await j.fechar(); process.exit(0);
