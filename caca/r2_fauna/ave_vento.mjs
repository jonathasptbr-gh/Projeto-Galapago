// Tempo normal (AUTO), ela parada: até onde a rajada leva os pássaros, e quantos sobram na tela/perto? E pousam na água?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const S = Number(process.argv[3] ?? 80);
const r = await j.ev(async (S) => {
  const g = __GALAPAGO__, c = __caca, out = []; const p0 = F.pos(); const max = new Map(), voos = new Map(), agua = new Set(), ant = new Map(); let t = 0; let n0 = [...F.bichos.values()].filter((b) => b.esp === 'passaro').length;
  g.tempo.pularPara({ estacao: 0, diaDaEstacao: 12, hora: 8 });
  for (let k = 0; k < S * 12.5; k++) { c.quadro(80); t += 0.08;
    for (const b of F.bichos.values()) { if (b.esp !== 'passaro') continue; const d = Math.hypot(b.x - b.casaX, b.z - b.casaZ); if (d > (max.get(b.id) ?? 0)) max.set(b.id, d); if (b.trajeto && ant.get(b.id) !== b.trajeto) voos.set(b.id, (voos.get(b.id) ?? 0) + 1); ant.set(b.id, b.trajeto); if (!b.trajeto && b.estado === 'livre' && b.poleiroY === null && g.profundidadeAgua(b.x, b.z) > 0.05 && d > 1) agua.add(b.id); }
    if (k % 187 === 0) { await new Promise((r) => setTimeout(r, 0)); const A = [...F.bichos.values()].filter((b) => b.esp === 'passaro'); const p = F.pos(); const D = A.map((b) => Math.hypot(b.x - b.casaX, b.z - b.casaZ)); out.push(`${t.toFixed(0)} s: vento ${(g.clima.atualizar ? '' : '')}${JSON.parse(g.registro()).clima?.vento ?? '?'}; pássaros ${A.length}; a até 12 m dela ${A.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < 12).length}; longe de casa >8 m ${D.filter((d) => d > 8).length}, >28 m ${D.filter((d) => d > 28).length}, máx ${Math.max(0, ...D).toFixed(0)} m; voando ${A.filter((b) => b.trajeto).length}`); } }
  return { n0, out, voosMax: Math.max(...voos.values()), pousaramNaAgua: agua.size, vistos: max.size };
}, S);
console.log(r.out.join('\n')); console.log({ ...r, out: undefined }); console.log(j.erros); await j.fechar(); process.exit(0);
