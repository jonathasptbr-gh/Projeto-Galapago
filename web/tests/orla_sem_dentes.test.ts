import { describe, expect, it } from 'vitest';
import { MARGEM_MAX } from '../src/sim/agua_margem';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { meioDaPraia } from '../src/sim/mapa/praia';
import { CANAIS_VIVA, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import * as THREE from 'three';
import { comBiomasRelevo, FIM_DA_BEIRA, RUIDO_DO_FIM } from '../src/terreno_relevo_view';
import { compilar } from './apoio/shader';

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

describe('a orla não acaba em dentes', () => {
  it.each(SEMENTES)('semente %i: todo triângulo da faixa da beira lê a margem de verdade nos três vértices', (s) => {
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
    expect(vistos).toBeGreaterThan(3);
    // A causa existe nesta semente: sem a conta a mais, a altura salta na faixa.
    expect(saltosAntes).toBeGreaterThan(20);
  });

  it('a cor da beira acaba antes do fim da faixa, mesmo com o ruído ao máximo', () => {
    expect(FIM_DA_BEIRA[1] - FIM_DA_BEIRA[0]).toBeGreaterThanOrEqual(0.5);
    expect(FIM_DA_BEIRA[1] + RUIDO_DO_FIM / 2).toBeLessThan(MARGEM_MAX);
    // E começa inteira: até o meio da faixa a beira é a de sempre.
    expect(FIM_DA_BEIRA[0] - RUIDO_DO_FIM / 2).toBeGreaterThan(MARGEM_MAX * 0.45);
  });

  it('o chão desenhado usa esses fins: o peso cai a zero antes do corte, e a praia vai até a grama', () => {
    const mat = new THREE.MeshLambertMaterial();
    comBiomasRelevo(mat);
    const fonte = compilar(mat).fragmentShader;
    const conta = /\bnaBeira = (step[^;]+);/.exec(fonte)?.[1];
    const contaPraia = /float praiaNaBeira = ([^;]+);/.exec(fonte)?.[1];
    expect(conta).toBeDefined();
    expect(contaPraia).toBeDefined();
    // A praia só perde peso para a lama (`areiaCede`): que sem lama ela é 0, prova `fundo_da_margem.test.ts`.
    expect(fonte).toContain('float ondePraia = naPraia * praiaNaBeira * (1.0 - areiaCede(distTerra, hAgua, vMargemAgua.y, sp.g, mancha, lamaBorda));');
    expect(fonte).toContain('corPraia, ondePraia)');
    // Na montanha, o cascalho de pedra também vai até onde a pedra seca já entrou.
    const antesMontanha = MONTANHA.ligada;
    MONTANHA.ligada = true;
    try {
      const comMontanha = new THREE.MeshLambertMaterial();
      comBiomasRelevo(comMontanha);
      expect(compilar(comMontanha).fragmentShader).toContain('pesoFino.y * noMonte * praiaNaBeira');
    } finally {
      MONTANHA.ligada = antesMontanha;
    }
    const step = (b: number, x: number): number => (x < b ? 0 : 1);
    const smoothstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const peso = new Function('step', 'smoothstep', 'vBeiraAgua', 'distTerra', 'rb2', `return ${conta};`) as (...a: unknown[]) => number;
    // B22: no banco de cascalho a grama só nasce no fim da praia; se a pintura acabar antes, sobra chão verde nu.
    const praia = new Function('step', 'smoothstep', 'vBeiraAgua', 'distBruta', `return ${contaPraia};`) as (...a: unknown[]) => number;
    const praiaEm = (d: number): number => praia(step, smoothstep, 1 - d / MARGEM_MAX, d);
    for (let d = 0; d <= meioDaPraia(1) - 0.1; d += 0.02) expect(praiaEm(d)).toBeGreaterThan(0.95);
    expect(praiaEm(meioDaPraia(1))).toBeGreaterThan(0.5);
    expect(praiaEm(MARGEM_MAX - 0.01)).toBe(0);
    for (const rb2 of [0, 0.5, 1]) {
      let antes = 1;
      for (let d = 0; d < MARGEM_MAX; d += 0.02) {
        const p = peso(step, smoothstep, 1 - d / MARGEM_MAX, d, rb2);
        if (d < 0.9) expect(p).toBe(1);
        if (d > MARGEM_MAX - 0.05) expect(p).toBe(0);
        // Sem degrau: nunca muda muito em 2 cm.
        expect(Math.abs(p - antes)).toBeLessThan(0.08);
        antes = p;
      }
    }
  });
});
