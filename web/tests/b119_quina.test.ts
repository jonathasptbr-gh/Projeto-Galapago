/** B119: ela não para na quina da falésia com o traço livre, em linha reta, logo à frente. */
import { expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { type Mundo, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { add, distance, fromAngle, mul, type Vec2, v2 } from '../src/sim/vec';
import { chaoDoLugar, PX } from './apoio/subida_barranco';

/** O traço de quem corre rente à borda da falésia: segue a curva de nível, com a mão tremendo. */
function rente(m: Mundo, p: Vec2, r: Rng, n: number): Vec2[] {
  const t = [{ ...p }], lado = r.next() < 0.5 ? 1 : -1;
  let a = 0, g = 0;
  for (let i = 0; i < n; i++) {
    const u = t[i], gx = m.alturaEm(add(u, v2(12, 0))) - m.alturaEm(add(u, v2(-12, 0))), gy = m.alturaEm(add(u, v2(0, 12))) - m.alturaEm(add(u, v2(0, -12)));
    const nivel = Math.atan2(gx * lado, -gy * lado);
    a = i ? a + Math.atan2(Math.sin(nivel - a), Math.cos(nivel - a)) * 0.35 : nivel;
    g = g * 0.9 + r.range(-0.12, 0.12);
    t.push(add(u, mul(fromAngle(a + g), 6)));
  }
  return t;
}

it.each([5, 99, 3, 2, 7].flatMap((s) => [[s, 'no trote'], [s, 'correndo']] as const))('semente %i, %s: parada, não há reta livre até o traço logo adiante', (s, marcha) => {
  const mt = primeiraMontanha(s), m = chaoDoLugar(mt.x - 200, mt.z + 120, 48, s), r = new Rng(s), presas: string[] = [];
  let tracos = 0, paradas = 0, furou = 0;
  for (let k = 0; k < 6000 && tracos < 120; k++) {
    const p = v2(r.range(8, 40) * PX, r.range(8, 40) * PX);
    const borda = [0, 1, 2, 3].some((q) => m.falesiaEm(add(p, mul(fromAngle(q * 1.571), 14))));
    if (!borda || m.falesiaEm(p) || !m.andavel(m.celulaDe(p), SUPERFICIE)) continue;
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(k);
    c.pos = { ...p };
    if (!c.tracar(rente(m, p, r, 60), m, true).startsWith('ok')) continue;
    c.dedoNoTraco = false;
    if (marcha === 'correndo') c.comandar({ acao: 'segurar' }, m, []);
    tracos++;
    let ref = c.pos, parada = 0, t = 0;
    for (; t < 20 && c.emRota() && parada < 1.5; t += 1 / 60) {
      const antes = { ...c.pos }, noChao = !c.noAr();
      c.passo(1 / 60, m, []);
      if (noChao && !c.noAr() && !m.caminhoLivre(antes, c.pos, SUPERFICIE)) furou++;
      parada += 1 / 60;
      if (distance(c.pos, ref) > 6) { ref = { ...c.pos }; parada = 0; }
    }
    // Toda rota acaba, ou ela para: não fica num vaivém.
    expect(t).toBeLessThan(20);
    if (!c.emRota()) continue;
    paradas++;
    for (let d = 8; d <= 2 * PX && c.rotaT + d + 2 * PX < c.totalRota; d += 4) {
      const [q, q1, q2] = [0, PX, 2 * PX].map((e) => c._pontoEmRota(c.rotaT + d + e));
      if (distance(q, c.pos) > 6 && m.caminhoLivre(c.pos, q, SUPERFICIE) && m.caminhoLivre(q, q1, SUPERFICIE) && m.caminhoLivre(q1, q2, SUPERFICIE)) { presas.push(`(${(c.pos.x / PX).toFixed(1)}, ${(c.pos.y / PX).toFixed(1)}) a ${(distance(q, c.pos) / PX).toFixed(2)} u`); break; }
    }
  }
  expect(paradas).toBeGreaterThan(5);
  expect(presas).toEqual([]);
  expect(furou, 'passos por dentro da falésia').toBe(0);
});
