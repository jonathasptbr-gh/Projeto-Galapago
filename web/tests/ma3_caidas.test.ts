/**
 * MA3 com o RT5: na montanha, o pau caído rareia com a altura, e a cova e a
 * touceira que a grama abre saem do mesmo sorteio: sem cova sem árvore.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { folhaLargaNoAlto } from '../src/sim/mapa/flora_montanha';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { planejarFlora, recentesDaRegiao } from '../src/sim/flora_plano';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';

const ASSET = floraDoJogo();
/** Densa, para haver caídas bastantes na encosta. */
const DENSIDADE = 6;

afterEach(() => { MONTANHA.ligada = false; });

describe('MA3: as caídas recentes da encosta', () => {
  // Duas janelas por caso: as quatro juntas passam do limite no CI. A soma das duas metades é conferida no fim.
  let covas = 0, rala = 0;
  it.each([42, 7].flatMap((s) => [0.5, 3.7].map((g) => [s, g])))('semente %i, rumo %f: cada cova da grama tem a sua árvore, e as que o alto tira não deixam cova', (s, g) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    if (g === 0.5) covas = rala = 0;
    for (const r of [150, 220]) {
      const mapa = gerarJanela(Math.round((m.x + r * Math.cos(g)) / 16) * 16 - 32, Math.round((m.z + r * Math.sin(g)) / 16) * 16 - 32, s);
      const vegetacao = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO });
      const chao = (x: number, z: number): number => alturaChao(mapa.relevo!, x, z, s);
      const caidas = planejarFlora(mapa, vegetacao, ASSET, { densidadeSubBosque: DENSIDADE, alturaChao: chao }).itens.filter((i) => i.tipo === 'tronco_caido');
      const de = new Set(caidas.map((i) => `${i.x},${i.z}`));
      const lista = recentesDaRegiao(mapa, vegetacao, DENSIDADE, chao, []);
      expect(lista.filter((c) => !de.has(`${c.x},${c.z}`))).toEqual([]);
      covas += lista.length;
      rala += lista.filter((c) => folhaLargaNoAlto(c.x, c.z, s) < 0.9).length;
    }
    if (g === 0.5) return;
    expect(covas).toBeGreaterThan(3);
    expect(rala).toBeGreaterThan(0);
  });
});
