// O bote no chão, embaixo do pássaro pousado no alto da copa: ele é comido? E a corrida por baixo do pássaro que voa?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(1000);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, P = 32; const sim = (x, z) => ({ x: (x - g.origem.x) * P, y: (z - g.origem.y) * P });
  const out = []; const alt = () => g.world.wolf.root.position.y;
  const comidos = () => JSON.parse(g.registro()).microfauna.comidos.passaro;
  const todos = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.poleiroY !== null);
  out.push(`pássaros no anel ${[...F.bichos.values()].filter((b) => b.esp === 'passaro').length}, em copa ${todos.length}`);
  let feitos = 0;
  for (const b of todos) {
    if (feitos >= 6 || !F.bichos.has(b.id) || b.estado !== 'livre' || b.poleiroY === null) continue;
    // ao lado, a 2 m, parada (não assusta)
    let a = 0, ok = false; for (; a < 6.28; a += 0.4) { const p = sim(b.x + Math.cos(a) * 2, b.z + Math.sin(a) * 2); if (g.mundo.andavel(g.mundo.celulaDe(p), 'superficie') && g.profundidadeAgua(b.x + Math.cos(a) * 2, b.z + Math.sin(a) * 2) < 0.05) { ok = true; break; } }
    if (!ok) continue;
    F.ir(b.x + Math.cos(a) * 2, b.z + Math.sin(a) * 2); g.corpo.olhar = { x: -Math.cos(a), y: -Math.sin(a) };
    for (let k = 0; k < 20; k++) c.quadro(33);
    if (b.estado !== 'livre' || b.poleiroY === null) continue;
    const y0 = b.poleiroY, n0 = comidos(); let yMax = -99;
    const resp = g.corpo.comandar({ acao: 'pular', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
    for (let k = 0; k < 60; k++) { c.quadro(16.7); yMax = Math.max(yMax, alt()); }
    const p = F.pos(); feitos++;
    out.push(`pássaro a ${(y0 - alt()).toFixed(1)} m acima do chão dela; o bote (${resp}) subiu ${(yMax - alt()).toFixed(2)} m e caiu a ${Math.hypot(p.x - b.x, p.z - b.z).toFixed(2)} m do pé dele -> comido: ${comidos() - n0}, sumiu: ${!F.bichos.has(b.id)}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
});
console.log('ESPERADO: pássaro no alto da copa não é pego do chão.\n' + r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
