import { afterEach, describe, expect, it } from 'vitest';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { baciasDescritasNaArea, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { gerarJanela } from '../src/sim/mapa/janela';
import { LINHA_ARVORE_MONTANHA, MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { indiceNivel } from '../src/sim/niveis';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { naParedeDaQueda } from './apoio/quedas';

/** M0: a água, a emenda dos chunks e as árvores da primeira montanha; a forma dela está em `primeira_montanha`. */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

/** O maior degrau para cima do nível, rio abaixo, nos rios que passam no maciço. */
function maiorSubidaDosRios(s: number): { rios: number; sobe: number } {
  const m = primeiraMontanha(s);
  const R = RAIO_MACICO;
  const rios = baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo).flatMap((b) => b.rios);
  let sobe = 0;
  for (const r of rios) for (let i = 1; i < r.niveis.length; i++) sobe = Math.max(sobe, r.niveis[i] - r.niveis[i - 1]);
  return { rios: rios.length, sobe };
}

const VOLTA = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const;

/**
 * A maior altura (u) da água sobre o chão seco vizinho (0,5 u) numa volta da
 * encosta. No rio que desce a 45° o chão a jusante já é mais baixo que a água
 * de cima: vale a água mais baixa das que o tocam. `quarto` (0 ou 1 em cada
 * eixo) varre só um quarto do quadrado.
 */
function aguaNoAr(s: number, raio = 150, quarto?: readonly [number, number]): { molhados: number; alto: number } {
  const m = primeiraMontanha(s);
  let molhados = 0, alto = 0;
  for (let z = Math.round(m.z) - raio; z < m.z + raio; z += 1.5) for (let x = Math.round(m.x) - raio; x < m.x + raio; x += 1.5) {
    if (quarto && (Number(x >= m.x) !== quarto[0] || Number(z >= m.z) !== quarto[1])) continue;
    const { agua, borda } = aguaComBordaEm(x, z, s);
    if (!agua) continue;
    molhados++;
    if (borda < -1) continue;
    for (const [dx, dz] of VOLTA) {
      const px = x + dx, pz = z + dz;
      if (aguaComBordaEm(px, pz, s).agua) continue;
      const nivel = Math.min(...VOLTA.map(([a, b]) => aguaComBordaEm(px + a, pz + b, s).agua?.nivel ?? Infinity));
      const noAr = nivel - alturaProcedural(px, pz, s);
      // Na parede de uma cachoeira o chão vizinho pode ser o do poço.
      if (noAr > alto && !naParedeDaQueda(px, pz, s)) alto = noAr;
    }
  }
  return { molhados, alto };
}

afterEach(() => {
  MONTANHA.ligada = false;
  esquecerBacias();
});

describe('água e árvores da primeira montanha', () => {
  it.each(SEMENTES)('semente %i: nenhum rio da montanha sobe nem fica no ar', (s) => {
    MONTANHA.ligada = true;
    const { rios, sobe } = maiorSubidaDosRios(s);
    expect(rios).toBeGreaterThan(3);
    expect(sobe).toBeLessThan(1e-9);
    const { molhados, alto } = aguaNoAr(s);
    expect(molhados).toBeGreaterThan(20);
    // Meio passo da treliça a 45°, mais o lábio da margem.
    expect(alto).toBeLessThan(0.7);
  });

  // A 22 tinha uma lagoa solta a ~350 u do cume, no fim do sopé.
  it.each([22, 42].flatMap((s) => [[s, 0, 0], [s, 1, 0], [s, 0, 1], [s, 1, 1]] as const))('semente %i, quarto %i %i: nem no sopé inteiro a água fica no ar', (s, a, b) => {
    MONTANHA.ligada = true;
    expect(aguaNoAr(s, RAIO_MACICO, [a, b]).alto).toBeLessThan(0.7);
  });

  it.each(SEMENTES)('semente %i: os chunks da encosta, do sopé e do contorno emendam em altura, normal e material', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    let difere = 0;
    for (const [longe, lx, lz] of [[30, 1, 0], [250, 0, 1], [RAIO_MACICO, 1, 0]]) {
    const cx = Math.floor((m.x + longe * lx) / TAMANHO_CHUNK), cz = Math.floor((m.z + longe * lz) / TAMANHO_CHUNK);
    const a = gerarChunkRelevo(cx, cz, s), b = gerarChunkRelevo(cx + lx, cz + lz, s);
    const lado = Math.sqrt(a.pesos.length / 4), f = lado - 1;
    for (let i = 0; i < lado; i++) {
      const [ax, az, bx, bz] = lx ? [f, i, 0, i] : [i, f, i, 0];
      const p = az * lado + ax, q = bz * lado + bx;
      if (a.campo.base[indiceNivel(a.campo, ax, az)] !== b.campo.base[indiceNivel(b.campo, bx, bz)]) difere++;
      for (let k = 0; k < 4; k++) if (a.pesos[p * 4 + k] !== b.pesos[q * 4 + k]) difere++;
      for (let k = 0; k < 3; k++) if (a.normais[p * 3 + k] !== b.normais[q * 3 + k]) difere++;
    }
    }
    expect(difere).toBe(0);
  });

  it.each([42, 20261130, 99, 7, 1234])('semente %i: o alto é serra', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    // Patamar e caminho de grama são planície; o resto do alto, montanha.
    const alto = Array.from({ length: 200 }, (_, k) => biomaDaCelula(Math.floor(m.x + 5 * Math.sqrt(k) * Math.cos(k * 2.4)), Math.floor(m.z + 5 * Math.sqrt(k) * Math.sin(k * 2.4)), s));
    expect(alto.filter((b) => b === 'montanha').length).toBeGreaterThan(150);
  });

  // O cume e quatro lugares do sopé, onde a encosta cruza a linha das árvores.
  const LUGARES = [[[0, 0], [230, 0]], [[0, 230], [-230, 0]], [[0, -230]]];
  it.each([42, 20261130, 99, 7, 1234].flatMap((s) => LUGARES.map((l, parte) => [s, parte, l] as const)))('semente %i, parte %i: nenhuma árvore passa da linha das árvores', (s, _, lugares) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    const canto = (v: number): number => Math.round((v - 40) / 16) * 16;
    let arvores = 0, altas = 0;
    for (const [dx, dz] of lugares) {
      for (const a of gerarVegetacao(gerarJanela(canto(m.x + dx), canto(m.z + dz), s)).arvores) {
        arvores++;
        if (alturaJogoEm(a.x, a.z, s) > LINHA_ARVORE_MONTANHA + 1.5) altas++;
      }
    }
    expect(arvores).toBeGreaterThan(0);
    expect(altas).toBe(0);
  });
});
