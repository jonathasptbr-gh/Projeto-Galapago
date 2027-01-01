import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, comidaAoAlcance, criarCamadasFruto, largarFrutos, queimarFrutos } from '../src/frutos_view';
import { fenologiaDe, pontosDoFruto } from '../src/sim/frutos';

// VF1e (docs/guias/arvores.md#corte-e-queda): a árvore de fruto cortada leva os do galho; o que já está no chão fica, e se come.

const PERTO = { alcance_m: 9, alto_m: 9, baixo_m: 9 }, CORTADA = { copa: 0, arbusto: 1 };
/** As frações do ano em que as maçãs estão no galho, e em que parte delas já caiu. */
const MACA = fenologiaDe('macieira')!, MADURO = MACA.maduro + 0.06, CAINDO = MACA.queda + 0.02;
function macieira(x: number, z: number, especie = 'macieira') {
  const pontos: number[] = [], ancoras = Array.from({ length: 30 }, (_, i) => [Math.cos(i) * 2, 3 + (i % 3) * 0.3, Math.sin(i) * 2]);
  pontosDoFruto({ especie, ancoras, x, z, y: 0, giro: 0.3, escala: [1, 1, 1] }, () => 0, null, pontos);
  const [camada] = criarCamadasFruto(Float32Array.from(pontos), new THREE.MeshBasicMaterial(), null), chunk = new THREE.Group();
  chunk.add(camada.malha);
  const come = () => comidaAoAlcance(x, 0, z, PERTO).map((c) => ({ chave: `${c.semente}|${c.x.toFixed(2)}|${c.z.toFixed(2)}`, noChao: c.onde.y < 1 }));
  /** Lugar, tamanho e cor de cada um no chão. */
  const noChao = (): number[][] => Array.from({ length: camada.malha.count }, (_, i) => [...camada.malha.instanceMatrix.array.slice(16 * i, 16 * i + 16), ...camada.malha.instanceColor!.array.slice(3 * i, 3 * i + 3)]).filter((v) => v[13] < 1);
  return { vistos: () => camada.malha.count, come, noChao, cortar: () => queimarFrutos(new Map([[`${Math.floor(x)},${Math.floor(z)}`, CORTADA]])) };
}

describe('os frutos da árvore cortada', () => {
  it('os que o sopro soltou seguem no chão, visíveis e de comer; os do galho vão com ela, e nenhum cai depois', () => {
    const [x, z] = [30.4, 12.6], m = macieira(x, z);
    atualizarFrutos(MADURO);
    const noGalho = m.vistos();
    for (let n = 0; n < 2; n++) expect(balancarArvores(arvoresDeFrutoPerto(x, z, 1), MADURO, 'vento')).toBeGreaterThan(0);
    const soltos = m.come().filter((c) => c.noChao);
    expect(soltos.length).toBeGreaterThan(1);
    expect(soltos.length).toBeLessThan(noGalho);
    largarFrutos(x, z);
    m.cortar();
    expect(m.vistos()).toBe(soltos.length);
    expect(m.come()).toEqual(soltos);
    // Semanas depois, quando os do galho estariam caindo, não há nada novo no chão.
    atualizarFrutos(CAINDO);
    expect(m.vistos()).toBeLessThanOrEqual(soltos.length);
    queimarFrutos(new Map());
  });

  it('os que o outono já tinha posto no chão também ficam', () => {
    const [x, z] = [90.3, 41.7], m = macieira(x, z);
    atualizarFrutos(CAINDO);
    const noChao = m.come().filter((c) => c.noChao);
    expect(noChao.length).toBeGreaterThan(0);
    largarFrutos(x, z);
    m.cortar();
    expect(m.come()).toEqual(noChao);
    // No ano seguinte, a árvore que não existe mais não dá fruto.
    for (const f of [0.1, 0.5, CAINDO]) atualizarFrutos(f);
    expect(m.vistos()).toBe(0);
    queimarFrutos(new Map());
  });

  it.each([['macieira', 0.2, 0.3], ['conifera', 0.4, 0.8], ['tilia', 0.4, 0.8]] as [string, number, number][])('%s: no corte nenhum do chão some nem muda de tamanho ou cor, o podre também não', (especie, cedo, tarde) => {
    const [x, z] = [210.3, 41.7], m = macieira(x, z, especie), { queda, chaoAte } = fenologiaDe(especie)!;
    for (const parte of [cedo, tarde]) {
      atualizarFrutos(queda + (chaoAte - queda) * parte);
      const antes = m.noChao();
      expect(antes.length).toBeGreaterThan(0);
      largarFrutos(x, z);
      m.cortar();
      expect(m.noChao()).toEqual(antes);
      expect(m.vistos()).toBe(antes.length);
      queimarFrutos(new Map());
    }
  });

  it('a que o fogo já tinha queimado não devolve, cortada, o que ele levou', () => {
    const [x, z] = [270.3, 41.7], m = macieira(x, z);
    atualizarFrutos(CAINDO);
    m.cortar();
    largarFrutos(x, z);
    atualizarFrutos(CAINDO + 0.001);
    expect(m.vistos()).toBe(0);
    queimarFrutos(new Map());
  });

  it('o fogo que leva a copa não faz cair: sem o corte, o que o outono poria no chão some', () => {
    const [x, z] = [150.3, 41.7], m = macieira(x, z);
    atualizarFrutos(CAINDO);
    expect(m.vistos()).toBeGreaterThan(0);
    m.cortar();
    expect(m.vistos()).toBe(0);
    queimarFrutos(new Map());
  });
});
