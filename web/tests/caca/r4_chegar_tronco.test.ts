// Traço reto que TERMINA em cima (ou na beira) de um tronco caído em terra firme.
// ESPERADO: ela para junto do tronco, perto do fim do traço. OBTIDO: às vezes anda o tronco inteiro e para metros adiante.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32;
function um(altura: number, compr: number, ang: number, longe: number, u: number, s: number, dist = 5) {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] }, terrenos as unknown as Terrenos);
  const y0 = 20 - compr * u;
  colisoresDe(m).definir('arvores', []);
  colisoresDe(m).definir('flora', [{ tipo: 'tronco', a: { x: 20 * P, y: y0 * P }, b: { x: 20 * P, y: (y0 + compr) * P }, raio: altura / 2 * P, altura }]);
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9;
  const f = { x: (20 + longe) * P, y: 20 * P }; c.pos = { x: f.x - Math.cos(ang) * dist * P, y: f.y - Math.sin(ang) * dist * P };
  const de = { ...c.pos }, pts = Array.from({ length: 40 }, (_, i) => ({ x: de.x + (f.x - de.x) * i / 39, y: de.y + (f.y - de.y) * i / 39 }));
  c.tracar(pts, m, true, []); let t = 0, perto = 1e9, and = 0;
  for (; t < 20 && (c.emRota() || c.emInercia()); t += 1 / 60) { const q = c.pos; c.passo(1 / 60, m, []); and += Math.hypot(c.pos.x - q.x, c.pos.y - q.y) / P; perto = Math.min(perto, Math.hypot(c.pos.x - f.x, c.pos.y - f.y) / P); }
  return { t, and, perto, fim: Math.hypot(c.pos.x - f.x, c.pos.y - f.y) / P, sem: c.emRota() };
}
it('para perto do fim do traço', () => {
  const ruins: string[] = [];
  for (const altura of [0.3, 0.6]) for (const longe of [-0.25, -0.1, 0, 0.1]) { let n = 0, longeN = 0, sem = 0, pior = 0, tp = 0, lento = 0;
    for (const ang of [-1.2, -0.8, -0.4, -0.1, 0.1, 0.4, 0.8, 1.2]) for (const u of [0.25, 0.5, 0.75]) for (let s = 1; s <= 6; s++) { const r = um(altura, 5, ang, longe, u, s); n++; if (r.sem) sem++; if (!r.sem && r.fim > 1.5) longeN++; if (r.t > 4) lento++; if (r.fim > pior) pior = r.fim; tp = Math.max(tp, r.t); }
    console.log(`altura ${altura} m, fim a ${longe} m do eixo: ${n} traços; parou a mais de 1,5 m do fim: ${longeN} (ESPERADO 0); rota sem fim em 20 s: ${sem}; mais de 4 s (reto: 1,7 s): ${lento}; mais longe ${pior.toFixed(1)} m`); if (longeN || sem) ruins.push(`${altura}/${longe}`); }
  expect(ruins).toEqual([]);
});
