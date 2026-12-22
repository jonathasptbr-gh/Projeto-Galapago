// O bote acerta o caçador: o corpo dele salta quanto num quadro só?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: 42 }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = [];
 for (const [esp, bt, id, cor] of [['carnivoro', 'chamarCarnivoro', 'reativo:1', 0x4a3a30], ['herbivoro', 'chamarHerbivoro', 'reativo:2', 0x8b7355]]) {
  F.clic(bt); c.quadro(16.7); c.quadro(16.7); const b = F.c[esp]; const G = g.scene.children.find((o) => o.isGroup && o.children[0]?.material?.color?.getHex?.() === cor);
  F.ir(b.x + 2, b.z); b.ignoraT = 99; b.estado = 'ronda'; b.wx = b.x; b.wz = b.z; for (let k = 0; k < 3; k++) c.quadro(16.7);
  g.corpo.marcar(id); const vida = b.vida; let ax = G.position.x, az = G.position.z, m = 0; const rr = g.corpo.comandar({ acao: 'pular', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
  for (let k = 0; k < 60; k++) { c.quadro(16.7); m = Math.max(m, Math.hypot(G.position.x - ax, G.position.z - az)); ax = G.position.x; az = G.position.z; }
  out.push(`${esp}: ${rr}, vida ${vida} -> ${b.vida.toFixed(2)}, maior deslocamento desenhado num quadro de 16,7 ms: ${m.toFixed(2)} m (a corrida dele dá ${(5.5 / 60).toFixed(2)} m)`);
 } return out; });
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
