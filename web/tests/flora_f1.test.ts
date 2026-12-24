import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { BASE_DA_F1, ESPECIES_F1, escolherArvoreF1, type EspecieF1 } from '../src/sim/mapa/flora_f1';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { validarFlora, type FloraAsset } from '../src/flora_detalhada';
import { troncoDaCaida } from '../src/sim/arvore_deitada';
import { planejarFlora, variantesDaEspecie } from '../src/sim/flora_plano';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { malhasDePedra } from '../src/sim/pedra_malha';
import floraJson from '../public/data/flora.json';
import f1Json from '../public/data/flora_f1.json';

const CONGELADA = { ...floraJson, meshes: { ...malhasDePedra(), ...floraJson.meshes } } as unknown as FloraAsset;
const F1 = validarFlora(f1Json);
const UNIDA: FloraAsset = { meshes: { ...CONGELADA.meshes, ...F1.meshes } };

const semente = 42;
const mapa = gerarJanela(0, 0, semente);
const seguinte = gerarJanela(16, 0, semente);
const opcoes = { densidade: 0.18 } as const;

function emSobreposicao(x: number, z: number): boolean {
  return x >= 18 && x < 80 && z >= 2 && z < 78;
}

describe('F1 — espécies da vegetação', () => {
  it('a árvore F1 guarda a espécie-base dela como reserva; a densidade padrão é 1', () => {
    expect(gerarVegetacao(mapa, semente)).toEqual(gerarVegetacao(mapa, semente, { densidade: 1 }));
    const novas = gerarVegetacao(mapa, semente, opcoes);
    expect(novas.arvores.some((a) => a.especieF1)).toBe(true);
    for (const a of novas.arvores) if (a.especieF1) expect(a.especie).toBe(BASE_DA_F1[a.especieF1]);
  });

  it('mesma célula na emenda produz árvore e espécie idênticas, inclusive halo', () => {
    const a = gerarVegetacao(mapa, semente, opcoes);
    const b = gerarVegetacao(seguinte, semente, opcoes);
    const intersecao = (arvores: typeof a.arvores) => arvores.filter(t => emSobreposicao(t.x, t.z));
    expect(intersecao(a.arvores).length).toBeGreaterThan(0);
    expect(intersecao(a.arvores)).toEqual(intersecao(b.arvores));
    expect(gerarVegetacao(mapa, semente, opcoes)).toEqual(a);
  });

  it('carvalho domina a floresta, pereira ocupa margem/campo e conífera só a serra', () => {
    const contar = (bioma: string): Map<EspecieF1, number> => {
      const contagens = new Map<EspecieF1, number>();
      for (let z = 0; z < 120; z++) for (let x = 0; x < 120; x++) {
        const especie = escolherArvoreF1(bioma, x, z);
        if (especie) contagens.set(especie, (contagens.get(especie) ?? 0) + 1);
      }
      return contagens;
    };
    const floresta = contar('floresta');
    expect(floresta.get('carvalho')).toBeGreaterThan(0);
    expect(floresta.get('carvalho')).toBeGreaterThan(floresta.get('castanheiro') ?? 0);
    expect(floresta.get('carvalho')).toBeGreaterThan(floresta.get('macieira') ?? 0);
    expect(floresta.has('pereira')).toBe(false);
    expect(floresta.has('conifera')).toBe(false);
    expect(contar('margem').has('pereira')).toBe(true);
    expect(contar('planicie').has('pereira')).toBe(true);
    expect(contar('montanha').get('conifera')).toBeGreaterThan(0);
    expect(escolherArvoreF1('oceano', 10, 20)).toBeNull();
    // Dominante: mais que todas as outras juntas (antigas incluídas) na floresta.
    const total = 120 * 120;
    expect(floresta.get('carvalho')! / total).toBeGreaterThan(0.4);
  });
});

describe('F1 — oficial no jogo', () => {
  const origem = origemDoSelo(semente);

  it('Worker e síncrono geram a mesma vegetação, com a F1', () => {
    const preparado = prepararJanela(origem[0], origem[1], semente, [], []);
    expect(gerarVegetacaoDaJanela(preparado.mapa)).toEqual(preparado.vegetacao);
    expect(preparado.vegetacao.arvores.some((a) => a.especieF1)).toBe(true);
  });

  it('asset F1: duas variantes pareadas por espécie, sem tocar nomes congelados', () => {
    for (const especie of ESPECIES_F1) expect(variantesDaEspecie(F1, especie)).toEqual([0, 1]);
    for (const nome of Object.keys(F1.meshes)) expect(CONGELADA.meshes[nome]).toBeUndefined();
  });

  it('planeja as malhas novas dentro do orçamento; sem o asset F1, cai na espécie-base (nenhuma árvore some)', () => {
    const mapaJogo = prepararJanela(origem[0], origem[1], semente, [], []);
    const veg = mapaJogo.vegetacao;
    // FL1: o orçamento é o do chão de antes (1×); o 2× e o 3× em `fl1_chao_mata`.
    const plano = planejarFlora(mapaJogo.mapa, veg, UNIDA, { densidadeSubBosque: 0.5, fatorChaoMata: 1 });
    expect(plano.arvores).toBe(veg.arvores.length);
    const novas = plano.itens.filter((i) => i.tipo === 'tronco' && /_(Carvalho|Macieira|Cerejeira|Castanheiro|Pereira|Conifera)_/.test(i.malha));
    expect(novas.length).toBe(veg.arvores.filter((a) => a.especieF1).length);
    // Semente 42 (medido 2026-12-04): 721,6 mil.
    expect(plano.triangulos).toBeLessThan(800_000);

    const semPrevia = planejarFlora(mapaJogo.mapa, veg, CONGELADA, { densidadeSubBosque: 0.5 });
    expect(semPrevia.arvores).toBe(veg.arvores.length);
    expect(semPrevia.itens.every((i) => CONGELADA.meshes[troncoDaCaida(i.malha) ?? i.malha])).toBe(true);
  });
});
