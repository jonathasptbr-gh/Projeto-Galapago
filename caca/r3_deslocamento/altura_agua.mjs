// Altura do modelo ao cruzar água e barranco andando (passo de 1,8 px = trote): maior degrau num quadro fora da ponte. ESPERADO <= 0,06 m (45 graus).
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480, query: process.argv[3] ?? '' });
await j.passar(300);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, m = g.mundo, ag = g.agua, w = g.world.wolf; c._autoEspera = 1e9; const W = ag.largura, o = []; let maxP = 0, seca = 0, nado = 0; const alvo = []; for (let i = 0; i < ag.agua.length; i++) { const x = i % W, y = (i / W) | 0; if (ag.agua[i] > .08 && x > 28 && x < W - 28 && y > 28 && y < ag.altura - 28) alvo.push([x, y]); maxP = Math.max(maxP, ag.agua[i]); }
  if (!alvo.length) return { maxP, alvo: 0 }; let q = 0; let T0 = performance.timeOrigin; const t0 = Date.now(); let lin = 0;
  while (Date.now() - t0 < 75000 && lin < 60) { const [x, y] = alvo[(lin * 37) % alvo.length], a = lin * 2.4; lin++; let ya = null; for (let s = -90; s <= 90; s += 1.8) { c.pos = { x: (x + .5) * 32 + Math.cos(a) * s, y: (y + .5) * 32 + Math.sin(a) * s }; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; c._autoEspera = 1e9; __caca.quadro(1000 / 60); const Y = w.root.position.y; const X = g.origem.x + c.pos.x / 32, Z = g.origem.y + c.pos.y / 32; if (ya !== null && Math.abs(Y - ya) > .06) o.push([+(Y - ya).toFixed(2), +X.toFixed(2), +Z.toFixed(2), +g.profundidadeAgua(X, Z).toFixed(2)]); ya = Y; if (++q % 8 === 0) await new Promise((r) => setTimeout(r)); } }
  o.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])); return { maxP, alvo: alvo.length, lin, n: o.length, o: o.slice(0, 15) }; });
console.log(JSON.stringify(r)); console.log(j.erros); await j.fechar(); process.exit(0);
