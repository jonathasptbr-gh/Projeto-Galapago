// O pássaro do chão perto da água, assustado por ela vinda do lado seco (o caminho dela até a água): onde pousa e o que faz ali?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; let n = 0, agua = 0, fundo = 0, ratos = 0, ratoAgua = 0; const prof = g.profundidadeAgua; const mF = g.scene.getObjectByName('microfauna-formas');
  F.clic('testeAguaPeixes'); for (let k = 0; k < 20; k++) c.quadro(33); await new Promise((r) => setTimeout(r, 0));
  const feitos = new Set();
  for (let v = 0; v < 9 && n < 7; v++) {
    const p = F.pos();
    const b = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.estado === 'livre' && !b.trajeto && b.poleiroY === null && !feitos.has(b.id) && Array.from({ length: 12 }, (_, k) => prof(b.x + Math.cos(k * .524) * 6, b.z + Math.sin(k * .524) * 6)).some((q) => q > 0.05)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!b) break; feitos.add(b.id);
    // ela vem do seco mais longe da água
    let best = null; for (let k = 0; k < 12; k++) { const x = b.x + Math.cos(k * .524) * 2.4, z = b.z + Math.sin(k * .524) * 2.4; if (prof(x, z) > 0.02) continue; const x2 = b.x + Math.cos(k * .524) * 5, z2 = b.z + Math.sin(k * .524) * 5; const s = -prof(b.x - Math.cos(k * .524) * 6, b.z - Math.sin(k * .524) * 6) + prof(x2, z2); if (!best || s < best.s) best = { x, z, s }; }
    if (!best) continue;
    F.ir(best.x, best.z); const alvo = { x: (b.x - g.origem.x) * 32, y: (b.z - g.origem.y) * 32 }; g.corpo.comandar({ acao: 'mover', alvo, pontos: [alvo] }, g.mundo, g.alvos);
    let k = 0; for (; k < 30 && !b.trajeto; k++) c.quadro(33); if (!b.trajeto) continue;
    for (k = 0; k < 150 && b.trajeto; k++) c.quadro(33); n++; const pr = prof(b.x, b.z); g.corpo.cancelarRota();
    if (pr > 0.05) { agua++; if (pr > 0.4) fundo++; const x0 = b.x, z0 = b.z; const bw = 0; let bica = 0, pul = 0, na = 0, naT = 0; for (let q = 0; q < 120; q++) { c.quadro(33); naT++; if (prof(b.x, b.z) > 0.05 && !b.trajeto) na++; if (b.acao === 'bica') bica++; if (b.salto) pul++; }
      out.push(`${b.id}: pousou a ${Math.hypot(b.x - best.x, b.z - best.z).toFixed(1)} m dela com ${pr.toFixed(2)} m de água; nos 4 s seguintes: ${(na / naT * 100).toFixed(0)}% na água, bicando ${(bica / naT * 100).toFixed(0)}%, pulinhos ${(pul / naT * 100).toFixed(0)}%`); }
    await new Promise((r) => setTimeout(r, 0));
  }
  return { n, agua, fundo, out };
});
console.log('ESPERADO: o pássaro do chão não pousa nem cisca em cima da água.\n', r); console.log(j.erros); await j.fechar(); process.exit(0);
