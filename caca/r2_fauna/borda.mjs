// Células do anel (28–30 m) lidas fora da janela ficam na memória como "seco, sem tronco": bicho de terra dentro d'água depois de andar?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; let menor = 99; const mau = new Map(), todos = new Map(); let foraJ = 0, leu = 0; const ja = new Set(F.bichos.keys()); let o0 = g.origem.x + ',' + g.origem.y, trocas = 0;
  let p = F.pos(); let dir = [1, 0];
  for (let k = 0; k < 900; k++) { const q = F.pos(); const J = g.janela; menor = Math.min(menor, q.x - J.origem[0], q.z - J.origem[1], J.origem[0] + J.largura - q.x, J.origem[1] + J.altura - q.z);
    if (k === 450) dir = [0, 1];
    F.ir(q.x + dir[0] * 0.18, q.z + dir[1] * 0.18); c.quadro(33); if (k % 4 === 0) await new Promise((r) => setTimeout(r, 12));
    const o = g.origem.x + ',' + g.origem.y; if (o !== o0) { trocas++; o0 = o; }
    for (const [id, b] of F.bichos) { if (!ja.has(id)) { ja.add(id); leu++; if (b.casaX < J.origem[0] || b.casaZ < J.origem[1] || b.casaX >= J.origem[0] + J.largura || b.casaZ >= J.origem[1] + J.altura) foraJ++; } const pr = Math.hypot(b.casaX - q.x, b.casaZ - q.z) < 14 ? g.profundidadeAgua(b.casaX, b.casaZ) : 0; todos.set(id, 1); if (pr > 0.1 && b.esp !== 'peixe' && b.esp !== 'sapo' && b.esp !== 'insetos') mau.set(id, pr); } }
  return { andou: Math.hypot(F.pos().x - p.x, F.pos().z - p.z), trocas, menorDistanciaDaBorda: menor, bichosNovos: leu, nasceramForaDaJanela: foraJ, deTerraNaAgua: [...mau].map(([i, v]) => i + ' ' + v.toFixed(2)), total: todos.size };
});
console.log(r); console.log(j.erros); await j.fechar(); process.exit(0);
