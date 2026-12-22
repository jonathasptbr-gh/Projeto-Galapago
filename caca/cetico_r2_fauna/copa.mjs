// CETICO r2_fauna-6: semente 7; ela a 3 m, parada, SEM marca, botao PULAR; controle: na mesma distancia, de costas.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 7) }); await j.passar(1000);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = []; const T = { frente: [0, 0], costas: [0, 0] }; const L = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.poleiroY !== null);
  for (const b of L) for (const lado of ['costas', 'frente']) { if (!F.bichos.has(b.id) || b.estado !== 'livre' || b.poleiroY === null) continue; let q = null, a = 0; for (; a < 6.28 && !q; a += .4) { const x = b.x + Math.cos(a) * 2.8, z = b.z + Math.sin(a) * 2.8; if (g.profundidadeAgua(x, z) < .05 && g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie')) q = { x, z, a }; } if (!q) continue;
    F.ir(q.x, q.z); const s = lado === 'frente' ? -1 : 1; g.corpo.olhar = { x: s * Math.cos(q.a), y: s * Math.sin(q.a) }; for (let k = 0; k < 4; k++) c.quadro(33); if (b.estado !== 'livre') continue; const h = b.poleiroY - g.world.wolf.root.position.y; g.corpo.comandar({ acao: 'pular', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); for (let k = 0; k < 60; k++) c.quadro(16.7); T[lado][0]++; if (!F.bichos.has(b.id)) T[lado][1]++; out.push(`${lado}: passaro ${h.toFixed(1)} m acima, comido ${!F.bichos.has(b.id)}`); await new Promise((r) => setTimeout(r)); }
  out.push(JSON.stringify(T)); return out; });
console.log(r.join('\n'), j.erros); await j.fechar(); process.exit(0);
