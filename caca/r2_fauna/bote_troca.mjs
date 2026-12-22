// O bote num caçador marcado: no quadro logo depois da troca de janela × num quadro comum.
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: 42 }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = []; F.clic('chamarCarnivoro'); c.quadro(33); c.quadro(33); const b = F.c.carnivoro; b.vida = 99;
  const teste = (nome) => { const p = F.pos(); const n = g.corpo.comandar({ acao: 'pular', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); c.quadro(16.7); const q = g.corpo._boteAte, d = g.corpo._boteDe; for (let k = 0; k < 50; k++) c.quadro(16.7); const f = F.pos(); out.push(`${nome}: caçador a (${(b0.x - p.x).toFixed(1)}, ${(b0.z - p.z).toFixed(1)}) m; o bote (${n}) foi para (${((q.x - d.x) / 32).toFixed(1)}, ${((q.y - d.y) / 32).toFixed(1)}) m; caiu a ${Math.hypot(f.x - b0.x, f.z - b0.z).toFixed(1)} m dele`); };
  let b0; const segue = () => { const p = F.pos(); b.x = p.x + 1.5; b.z = p.z + 1.5; b.ignoraT = 99; b.estado = 'ronda'; b.lugar = { x: b.x, z: b.z }; b.wx = b.x; b.wz = b.z; b.ataque = null; b0 = { x: b.x, z: b.z }; };
  for (let i = 0; i < 3; i++) { segue(); c.quadro(16.7); g.corpo.marcar('reativo:1'); } teste('quadro comum');
  let o = g.origem.x; let tr = 0; for (let k = 0; k < 700 && tr < 2; k++) { const p = F.pos(); F.ir(p.x + 0.12, p.z); segue(); g.corpo.marcar('reativo:1'); c.quadro(16.7); if (k % 3 === 0) await new Promise((r) => setTimeout(r, 10)); if (g.origem.x !== o) { o = g.origem.x; tr++; const t = g.alvos.find((a) => a.id === 'reativo:1'); b0 = { x: b.x, z: b.z }; teste('quadro após a troca'); for (let q = 0; q < 60; q++) c.quadro(16.7); } }
  return out; });
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
