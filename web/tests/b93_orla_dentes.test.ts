import { describe, expect, it } from 'vitest';
import { MARGEM_MAX } from '../src/sim/agua_margem';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { CANAIS_VIVA, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { FIM_DA_BEIRA, RUIDO_DO_FIM } from '../src/terreno_relevo_view';

/**
 * B93: a terra encharcada da orla acabava em dentes retos de triângulo. A cor
 * da beira lê canais por vértice que só existiam até `MARGEM_MAX` da água; no
 * triângulo do fim da faixa eles saltavam do valor real para "seco".
 */
const SEMENTES = [42, 7, 1, 3];
const N = TAMANHO_CHUNK * 2;

/** Os vértices de cada triângulo do chão que tem ao menos um vértice na faixa da beira. */
function* triangulosDaFaixa(margem: Float32Array): Generator<[number, number, number]> {
  const dentro = (i: number): boolean => margem[i] > -MARGEM_MAX + 1e-3;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const a = z * (N + 1) + x, d = a + N + 2;
    for (const t of [[a, d, a + 1], [a, a + N + 1, d]] as Array<[number, number, number]>) if (t.some(dentro)) yield t;
  }
}

describe('B93: a orla não acaba em dentes', () => {
  it('todo triângulo da faixa da beira lê a margem de verdade nos três vértices', () => {
    for (const s of SEMENTES) {
      let vistos = 0, saltosAntes = 0;
      for (let cz = -4; cz < 5 && vistos < 6; cz++) for (let cx = -4; cx < 5 && vistos < 6; cx++) {
        const c = gerarChunkRelevo(cx, cz, s);
        const mt = margemETetoDoCampo(c);
        if (!mt) continue;
        const viva = vivaDoCampo(c, mt.margem, mt.conta), antes = vivaDoCampo(c, mt.margem);
        if (!viva || !antes) continue;
        vistos++;
        const certo = new Map<number, number>();
        for (const t of triangulosDaFaixa(mt.margem)) for (const i of t) {
          let laje = certo.get(i);
          if (laje === undefined) {
            const v = margemVivaDoRelevo(c.campo.origem[0] + (i % (N + 1)) / 2, c.campo.origem[1] + Math.floor(i / (N + 1)) / 2, s);
            certo.set(i, laje = v.laje);
            const k = i * CANAIS_VIVA;
            expect(viva[k + 5]).toBeCloseTo(v.varzea, 5);
            expect(viva[k + 3]).toBeCloseTo(v.cascalho, 5);
            expect(viva[k + 8]).toBeCloseTo(laje, 5);
            // A altura é a real; antes, o vértice de fora valia "seco" (2 u).
            if (antes[k + 6] - viva[k + 6] > 1) saltosAntes++;
          }
        }
      }
      expect(vistos, `semente ${s}`).toBeGreaterThan(3);
      // A causa existe nesta semente: sem a conta a mais, a altura salta na faixa.
      expect(saltosAntes, `semente ${s}`).toBeGreaterThan(20);
    }
  });

  it('a cor da beira acaba antes do fim da faixa, mesmo com o ruído ao máximo', () => {
    expect(FIM_DA_BEIRA[1] - FIM_DA_BEIRA[0]).toBeGreaterThanOrEqual(0.5);
    expect(FIM_DA_BEIRA[1] + RUIDO_DO_FIM / 2).toBeLessThan(MARGEM_MAX);
    // E começa inteira: até o meio da faixa a beira é a de sempre.
    expect(FIM_DA_BEIRA[0] - RUIDO_DO_FIM / 2).toBeGreaterThan(MARGEM_MAX * 0.45);
  });
});
