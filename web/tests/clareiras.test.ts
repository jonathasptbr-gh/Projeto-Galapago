import { describe, expect, it } from 'vitest';
import { POI_GRADE, POI_INICIO_RAIO, clareiraDaGrade, clareirasPerto, type Clareira } from '../src/sim/mapa/clareiras';
import { inicioDoMundo } from '../src/sim/mapa/inicio';

const CELULAS = Array.from({ length: 1600 }, (_, i) => [(i % 40) - 20, Math.floor(i / 40) - 20] as const);
const chave = (c: Clareira): string => `${c.x.toFixed(4)},${c.z.toFixed(4)},${c.raio.toFixed(4)}`;
/** Quantas há nestas células e as três primeiras (x, z, raio), iguais às de antes de a conta sair de `vegetacao.ts`. */
const FIXAS = [546, '-2559.4472,-2559.5559,2.5999', '-2303.5119,-2559.6915,2.7750', '-1791.2936,-2559.4941,3.8534'];

describe('as clareiras sorteadas (B87)', () => {
  it('uma em cada três células, no canto da célula e com raio de 2,5 a 4 u', () => {
    const cs = CELULAS.map(([gx, gz]) => [gx, gz, clareiraDaGrade(gx, gz)] as const).filter((c) => c[2]);
    expect(cs.length / CELULAS.length).toBeGreaterThan(0.3);
    expect(cs.length / CELULAS.length).toBeLessThan(0.4);
    for (const [gx, gz, c] of cs) {
      for (const d of [c!.x - gx * POI_GRADE, c!.z - gz * POI_GRADE]) {
        expect(d).toBeGreaterThanOrEqual(0.15);
        expect(d).toBeLessThanOrEqual(0.85);
      }
    }
    const raios = cs.map((c) => c[2]!.raio);
    expect(Math.min(...raios)).toBeGreaterThanOrEqual(2.5);
    expect(Math.min(...raios)).toBeLessThan(2.6);
    expect(Math.max(...raios)).toBeLessThanOrEqual(4);
    expect(Math.max(...raios)).toBeGreaterThan(3.9);
  });

  it('o mundo do jogador não muda: as mesmas clareiras de sempre', () => {
    const cs = CELULAS.map(([gx, gz]) => clareiraDaGrade(gx, gz)).filter((c) => c !== null);
    expect([cs.length, ...cs.slice(0, 3).map(chave)]).toEqual(FIXAS);
  });

  it.each([42, 7, 1234, 99, 2024])('perto de um retângulo vêm todas as que o alcançam, e só elas (semente %i)', (semente) => {
    const [ix, iz] = inicioDoMundo(semente), folga = 2;
    const todas = [{ x: ix + 0.5, z: iz + 0.5, raio: POI_INICIO_RAIO }, ...CELULAS.flatMap(([gx, gz]) => clareiraDaGrade(gx, gz) ?? [])];
    let achadas = 0;
    // Chunks em volta dos cantos da grade (onde a clareira cai) e do início, com e sem ela dentro.
    for (const [cx, cz] of [...CELULAS.filter((_, i) => i % 9 === 0).map(([gx, gz]) => [gx * POI_GRADE, gz * POI_GRADE] as const), [ix, iz] as const]) {
      for (const [dx, dz] of [[-16, -16], [0, 0], [-20, 0], [4, -16], [6.4, 0], [0, 6.4], [-22.5, -16], [40, 40]]) {
        const x0 = cx + dx, z0 = cz + dz, x1 = x0 + 16, z1 = z0 + 16;
        const espera = todas.filter((c) => c.x + c.raio + folga > x0 && c.x - c.raio - folga < x1 && c.z + c.raio + folga > z0 && c.z - c.raio - folga < z1);
        achadas += espera.length;
        expect(clareirasPerto(x0, z0, x1, z1, semente).map(chave).sort()).toEqual(espera.map(chave).sort());
      }
    }
    expect(achadas).toBeGreaterThan(100);
  });
});
