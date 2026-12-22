// CETICO r2_fauna-9: mesma travessia correndo com AGUA off/on, e o rastro no seco; semente propria.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 7) }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, P = 32, out = [], prof = g.profundidadeAgua; F.clic('testeAguaPeixes'); for (let k = 0; k < 15; k++) c.quadro(33);
  const p0 = F.pos(); let L = null; for (let r = 2; r < 36 && !L; r++) for (let k = 0; k < 48 && !L; k++) for (let h = 0; h < 8 && !L; h++) { const x = p0.x + Math.cos(k * .131) * r, z = p0.z + Math.sin(k * .131) * r, ux = Math.cos(h * .785), uz = Math.sin(h * .785); if (prof(x, z) > .01 || prof(x - ux * 2, z - uz * 2) > .01) continue; let n = 0; for (let s = 2.5; s < 5; s += .5) if (prof(x + ux * s, z + uz * s) >= .22) n++; if (n >= 4) L = { x, z, ux, uz }; } if (!L) return ['sem lago'];
  const S = () => JSON.parse(g.registro()).sobrevivencia;
  for (const on of [true, false]) { if (on) F.clic('habAgua'); else F.clic('habAgua'); const pts = []; for (let s = 0; s <= 8; s += .5) pts.push({ x: (L.x + L.ux * s - g.origem.x) * P, y: (L.z + L.uz * s - g.origem.y) * P });
    F.ir(L.x - L.ux * 2, L.z - L.uz * 2); for (let k = 0; k < 40 * 30 && S().molhado > 0; k += 10) { for (let q = 0; q < 10; q++) c.quadro(100); await new Promise((r) => setTimeout(r)); }
    const m0 = S().molhado; g.corpo.comandar({ acao: 'mover', alvo: pts.at(-1), pontos: pts }, g.mundo, g.alvos); g.corpo.comandar({ acao: 'segurar', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); let seco = 0, mAgua = 0, pe = [], pmax = 0;
    for (let k = 0; k < 80; k++) { c.quadro(33); const p = F.pos(), pr = prof(p.x, p.z), m = S().molhado; if (pr < .02 && !pmax) seco = Math.max(seco, m); else { pmax = Math.max(pmax, pr); mAgua = Math.max(mAgua, m); if (pr > .2) { const i = g.agua.indice({ x: Math.floor(p.x - g.origem.x), y: Math.floor(p.z - g.origem.y) }); pe.push(+(g.world.wolf.root.position.y - g.agua.chao[i] - g.agua.agua[i]).toFixed(2)); } } }
    out.push(`${document.getElementById('habAgua').textContent}: molhado inicio ${m0}, correndo no seco ${seco}, na agua (ate ${pmax.toFixed(2)} m) ${mAgua}; pes x lamina min ${Math.min(...pe)} max ${Math.max(...pe)}`); }
  return out; });
console.log(r.join('\n'), j.erros); await j.fechar(); process.exit(0);
