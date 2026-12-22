import { afterEach, describe, expect, it } from 'vitest';
import { baciasDescritasNaArea, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';

/**
 * MA2 (B84): na montanha todo rio só desce e corre no fundo de um vale. Medido
 * na água como o jogo a desenha (`aguaFixaEm`: a mesma lâmina e a mesma
 * corrente), a cada 2 u de cada rio, em dez sementes.
 */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

afterEach(() => {
  MONTANHA.ligada = false;
  esquecerBacias();
});

/** O que se vê ao seguir os rios da montanha da semente, da nascente à foz. */
function seguirRios(s: number) {
  const m = primeiraMontanha(s), R = RAIO_MACICO;
  const r = { pontos: 0, secos: 0, sobe: 0, maiorSubida: 0, contra: 0, umLado: 0, crista: 0, piorCrista: 0, noAr: 0 };
  for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)) for (const rio of b.rios) {
    const nf = rio.fino.length / 2 - 1, n = rio.niveis.length - 1;
    let antes = Infinity;
    for (let i = 8; i < nf - 8; i += 4) {
      const x = rio.fino[i * 2], z = rio.fino[i * 2 + 1];
      if (pesoDaMontanha(x, z, s) < 0.5) continue;
      r.pontos++;
      const agua = aguaFixaEm(x, z, s);
      if (!agua) { r.secos++; continue; }
      if (agua.nivel > antes + 0.02) { r.sobe++; r.maiorSubida = Math.max(r.maiorSubida, agua.nivel - antes); }
      antes = agua.nivel;
      const adiante = aguaFixaEm(x + agua.direcao.x * 1.5, z + agua.direcao.y * 1.5, s);
      if (adiante && adiante.nivel > agua.nivel + 0.02) r.contra++;
      // O chão dos dois lados, até 12 u da beira: o mais baixo de cada um.
      const tx = rio.fino[i * 2 + 4] - rio.fino[i * 2 - 4], tz = rio.fino[i * 2 + 5] - rio.fino[i * 2 - 3], l = Math.hypot(tx, tz) || 1;
      const beira = rio.raios[Math.round((i / nf) * n)] * 0.84 + 0.4;
      const lado = (q: number): number => Math.min(...[3, 5, 8, 12].map((d) =>
        alturaProcedural(x - (tz / l) * q * (beira + d), z + (tx / l) * q * (beira + d), s)));
      // B80: o chão seco rente à água (até ~3 u) não fica sob ela.
      for (const q of [1, -1]) for (let d = 0.5; d < beira + 3; d += 0.5) {
        const px = x - (tz / l) * q * d, pz = z + (tx / l) * q * d;
        if (!aguaFixaEm(px, pz, s) && agua.nivel - alturaProcedural(px, pz, s) > 0.5) { r.noAr++; break; }
      }
      const a = agua.nivel - lado(1), c = agua.nivel - lado(-1);
      if (Math.max(a, c) > 0.3) r.umLado++;
      if (Math.min(a, c) > 0.3) r.crista++;
      r.piorCrista = Math.max(r.piorCrista, Math.min(a, c));
    }
  }
  return r;
}

describe('MA2: os rios da montanha', () => {
  it.each(SEMENTES)('semente %i: a água só desce, a corrente vai junto e o rio corre no fundo do vale', (s) => {
    MONTANHA.ligada = true;
    const r = seguirRios(s);
    expect(r.pontos).toBeGreaterThan(800);
    expect(r.secos / r.pontos).toBeLessThan(0.005);
    // Só junto da foz, onde a água de um rio puxa a do outro.
    expect(r.sobe / r.pontos).toBeLessThan(0.003);
    expect(r.maiorSubida).toBeLessThan(0.5);
    expect(r.contra / r.pontos).toBeLessThan(0.004);
    // Antes: 26 a 37% dos trechos com um lado mais baixo que a água, e cristas de até 10 u.
    expect(r.umLado / r.pontos).toBeLessThan(0.08);
    expect(r.crista / r.pontos).toBeLessThan(0.01);
    expect(r.piorCrista).toBeLessThan(0.8);
    expect(r.noAr / r.pontos).toBeLessThan(0.01);
  });
});
