// Pássaro pousado na copa; o fogo chega à árvore (aceso na célula dela, com fogo de verdade); depois de queimada, o pássaro segue onde?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; const p = F.pos();
  const bs = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.poleiroY !== null).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 5);
  F.ir(bs[0].x + 6, bs[0].z); for (let k = 0; k < 10; k++) c.quadro(33);
  const L = bs.filter((b) => b.poleiroY !== null).map((b) => ({ b, t: g.vegetacao.arvores.reduce((m, a) => (Math.hypot(a.x - b.x, a.z - b.z) < Math.hypot(m.x - b.x, m.z - b.z) ? a : m)) }));
  const cel = (t) => ({ x: Math.floor(t.x - g.fogo.origem[0]), y: Math.floor(t.z - g.fogo.origem[1]) });
  const ac = L.map(({ t }) => g.fogo.acender(cel(t), undefined, g.agua));
  const est0 = L.map(({ t }) => g.fogo.estado(cel(t)));
  let k = 0; const hist = L.map(() => []); for (; k < 30 * 60; k++) { c.quadro(33); if (k % 30 === 0) { await new Promise((r) => setTimeout(r, 0)); L.forEach(({ b, t }, i) => { const e = g.fogo.estado(cel(t)); const s = e + (b.poleiroY !== null && !b.trajeto ? ' poleiro' : ' saiu') + (F.bichos.has(b.id) ? '' : ' removido'); if (hist[i].at(-1)?.[1] !== s) hist[i].push([(k / 30).toFixed(0) + ' s', s]); }); } }
  L.forEach(({ b, t }, i) => out.push(`${b.id} em ${t.especie} porte ${t.porte?.toFixed(2)}, acendeu ${ac[i]} (${est0[i]}): ${hist[i].map((h) => h.join(' ')).join(' > ')}; a ${Math.hypot(b.x - t.x, b.z - t.z).toFixed(2)} m do eixo do tronco, ${b.poleiroY === null ? 'no chão' : (b.poleiroY - g.rig.focus.y).toFixed(1) + ' m acima do foco'}`));
  return out;
});
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
