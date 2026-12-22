// ÁGUA ligada: ela corre por cima da água (sem nadar). Fica encharcada? E o caçador na caça?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, P = 32, out = [], prof = g.profundidadeAgua; F.clic('habAgua'); F.clic('testeAguaPeixes'); for (let k = 0; k < 15; k++) c.quadro(33);
  const p0 = F.pos(); let L = null; for (let r = 2; r < 36 && !L; r++) for (let k = 0; k < 48 && !L; k++) for (let h = 0; h < 8 && !L; h++) { const x = p0.x + Math.cos(k * .131) * r, z = p0.z + Math.sin(k * .131) * r, ux = Math.cos(h * .785), uz = Math.sin(h * .785); if (prof(x, z) > 0.02) continue; let n = 0; for (let s = 2.5; s < 5; s += .5) if (prof(x + ux * s, z + uz * s) >= 0.25) n++; if (n >= 4) L = { x, z, ux, uz }; }
  if (!L) return ['sem lago fundo perto'];
  const est = () => { const R = JSON.parse(g.registro()); const s = R.sobrevivencia ?? R.jogo?.sobrevivencia; return { m: s.molhado, p: (R.perigo ?? R.jogo.perigo).cacadores.carnivoro?.estado }; };
  document.querySelectorAll('button').forEach((b) => { if (/ÁGUA: OFF/i.test(b.textContent)) out.push('chave: ' + b.id); });
  F.ir(L.x - L.ux * 2, L.z - L.uz * 2); for (let k = 0; k < 5; k++) c.quadro(33); out.push('seca: molhado ' + est().m);
  const pts = []; for (let s = 0; s <= 12; s += .5) pts.push({ x: (L.x + L.ux * s - g.origem.x) * P, y: (L.z + L.uz * s - g.origem.y) * P });
  out.push(g.corpo.comandar({ acao: 'mover', alvo: pts.at(-1), pontos: pts }, g.mundo, g.alvos)); out.push(g.corpo.comandar({ acao: 'segurar', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos));
  for (let k = 0; k < 90; k++) { c.quadro(33); const p = F.pos(), pr = prof(p.x, p.z); if (k % 5 === 0 && pr > 0.1) { const i = g.agua.indice({ x: Math.floor(p.x - g.origem.x), y: Math.floor(p.z - g.origem.y) }); const e = est(); out.push(`água ${pr.toFixed(2)} m, correndo ${g.corpo.correndo()}, pés ${(g.world.wolf.root.position.y - (g.agua.chao[i] + g.agua.agua[i])).toFixed(2)} m em relação à lâmina, molhado ${e.m}`); } }
  return out; });
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
