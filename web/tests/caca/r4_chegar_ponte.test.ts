// Traço que passa por um tronco-ponte: vai reto, volta no meio, entra torto, sai de lado, termina em cima.
// ESPERADO: a rota acaba. OBTIDO: em parte deles ela fica tremendo em cima do tronco, sem sair do lugar, sem fim.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32, rng = new Rng(11), entre = (a: number, b: number) => a + rng.next() * (b - a);
type Pt = { x: number; y: number };
// tronco-ponte de 5 m deitado em y = 20, de x = 20 a 25; `via`: os cantos do traço (m)
function um(via: Pt[], s: number, raio: number, log = 0, semCentrar = false) {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 40 }, () => ','.repeat(45)), objetos: [] }, terrenos as unknown as Terrenos);
  colisoresDe(m).definir('arvores', []);
  colisoresDe(m).definir('flora', [{ tipo: 'tronco', a: { x: 20 * P, y: 20 * P }, b: { x: 25 * P, y: 20 * P }, raio: raio * P, altura: raio * 2, ponte: true }]);
  const pts: Pt[] = []; for (let i = 1; i < via.length; i++) { const L = Math.hypot(via[i].x - via[i - 1].x, via[i].y - via[i - 1].y), n = Math.max(1, Math.round(L / 0.2)); for (let k = i > 1 ? 1 : 0; k <= n; k++) pts.push({ x: (via[i - 1].x + (via[i].x - via[i - 1].x) * k / n) * P, y: (via[i - 1].y + (via[i].y - via[i - 1].y) * k / n) * P }); }
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { ...pts[0] }; if (semCentrar) c._centrarNaPonte = (p) => p; c.tracar(pts, m, true, []);
  let t = 0, vira = 0, ant = 0, p10 = c.pos;
  for (; t < 15 && c.emRota(); t += 1 / 60) { const q = c.pos; c.passo(1 / 60, m, []); const h = Math.atan2(c.pos.y - q.y, c.pos.x - q.x); if (t > 10) { if (Math.cos(h - ant) < -0.5) vira++; } else p10 = c.pos; ant = h;
    if (log && t > log && t < log + 0.12) console.log('QUADRO', t.toFixed(3), 'x', (c.pos.x / P).toFixed(3), 'y', (c.pos.y / P).toFixed(3), 'rotaT', (c.rotaT / P).toFixed(2), 'de', (c.totalRota / P).toFixed(2), 'na ponte', !!c._naPonte, 'olhar', (Math.atan2(c.olhar.y, c.olhar.x) * 57.3).toFixed(0)); }
  return { sem: c.emRota(), vira, sai: Math.hypot(c.pos.x - p10.x, c.pos.y - p10.y) / P, via };
}
const tipos: Record<string, () => Pt[]> = {
  'reto pelo tronco': () => { const o = entre(-0.4, 0.4); return [{ x: 17, y: 20 + o }, { x: 28, y: 20 + entre(-0.4, 0.4) }]; },
  'termina em cima': () => [{ x: 17, y: 20 + entre(-0.4, 0.4) }, { x: entre(21, 24.5), y: 20 + entre(-0.45, 0.45) }],
  'vai e volta': () => [{ x: 17, y: 20 + entre(-0.4, 0.4) }, { x: entre(21.5, 24.5), y: 20 + entre(-0.45, 0.45) }, { x: 17.5, y: 20 + entre(-0.5, 0.5) }],
  'nasce em cima, torto': () => { const a = entre(0, 6.283), x = entre(21, 24); return [{ x, y: 20 + entre(-0.1, 0.1) }, { x: x + Math.cos(a) * 1.5, y: 20 + Math.sin(a) * 0.45 }, { x: x + (rng.next() < .5 ? 6 : -6), y: 20 + entre(-0.6, 0.6) }]; },
  'ondulado': () => { const o = entre(0.3, 0.5) * (rng.next() < .5 ? 1 : -1); return [{ x: 17, y: 20 }, { x: 21, y: 20 + o }, { x: 23, y: 20 - o }, { x: 28, y: 20 + o }]; },
  'entra torto': () => { const a = entre(-0.6, 0.6); return [{ x: 17, y: 20 - Math.tan(a) * 4.5 }, { x: 28, y: 20 + Math.tan(a) * 6.5 }]; },
  'sai de lado': () => { const x = entre(21, 24.5), o = entre(-0.4, 0.4); return [{ x: 17, y: 20 + o }, { x, y: 20 + o }, { x: x + entre(-1, 2), y: 20 + (rng.next() < .5 ? 3 : -3) }]; },
};
it('todo traço pela ponte acaba', () => {
  const ruins: string[] = [];
  for (const [nome, f] of Object.entries(tipos)) { let n = 0, sem = 0, treme = 0, sc = 0; const ex: string[] = []; for (let s = 1; s <= 200; s++) { const via = f(), raio = 0.15 + (s % 4) * 0.05, r = um(via, s, raio); n++; if (um(via, s, raio, 0, true).sem) sc++; if (r.sem) { sem++; if (r.sai < 0.05) treme++; if (ex.length < 2) ex.push(JSON.stringify([s, r.via.map((p) => [+p.x.toFixed(2), +p.y.toFixed(2)]), r.vira, +r.sai.toFixed(2)])); } }
    console.log(`PONTE ${nome}: ${n} traços; sem fim em 15 s: ${sem} (ESPERADO 0); parada correndo no mesmo ponto (menos de 5 cm nos 5 s finais): ${treme}; sem o puxão para o eixo: ${sc} ${ex.join(' ')}`); if (sem) ruins.push(nome); }
  if (process.env.LOG) { um([{ x: 17, y: 19.72 }, { x: 23.34, y: 20.35 }, { x: 17.5, y: 19.73 }], 12, 0.15, 6); }
  expect(ruins).toEqual([]);
});
