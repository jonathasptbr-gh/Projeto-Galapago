import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { BASE_DA_F1, ESPECIES_F1, escolherArvoreF1, type EspecieF1 } from '../src/sim/mapa/flora_f1';
import { perfilFloraDaBusca } from '../src/sim/mapa/semente';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { planejarFlora, validarFlora, variantesDaEspecie, type FloraAsset } from '../src/flora_detalhada';
import {
  definirPerfilFlora,
  gerarVegetacaoDaJanela,
  origemDoSelo,
} from '../src/mundo_chunks';
import floraJson from '../public/data/flora.json';
import f1Json from '../public/data/flora_f1.json';

const CONGELADA = floraJson as unknown as FloraAsset;
const F1 = validarFlora(f1Json);
const UNIDA: FloraAsset = { meshes: { ...CONGELADA.meshes, ...F1.meshes } };

const semente = 42;
const mapa = gerarJanela(0, 0, semente);
const seguinte = gerarJanela(16, 0, semente);
const opcoes = { densidade: 0.18, semTufos: true } as const;
const perfil = { ...opcoes, perfilFlora: 'f1' } as const;

function emSobreposicao(x: number, z: number): boolean {
  return x >= 18 && x < 80 && z >= 2 && z < 78;
}

describe('F1 — perfil da vegetação', () => {
  it('sem o perfil preserva a saída anterior e nunca cria uma espécie F1', () => {
    const baseline = gerarVegetacao(mapa, semente, opcoes);
    expect(gerarVegetacao(mapa, semente)).toEqual(gerarVegetacao(mapa, semente, { densidade: 1 }));
    expect(baseline.arvores.every(a => a.especieF1 === undefined)).toBe(true);
    const novas = gerarVegetacao(mapa, semente, perfil);
    expect(novas.arvores.map(a => [a.x, a.z, a.nivel, a.altura, a.raio, a.giro, a.tom]))
      .toEqual(baseline.arvores.map(a => [a.x, a.z, a.nivel, a.altura, a.raio, a.giro, a.tom]));
    expect(novas.pois).toEqual(baseline.pois);
    expect(novas.tufos).toEqual(baseline.tufos);
    for (const a of novas.arvores) if (a.especieF1) expect(a.especie).toBe(BASE_DA_F1[a.especieF1]);
  });

  it('mesma célula na emenda produz árvore e espécie idênticas, inclusive halo', () => {
    const a = gerarVegetacao(mapa, semente, perfil);
    const b = gerarVegetacao(seguinte, semente, perfil);
    const intersecao = (arvores: typeof a.arvores) => arvores.filter(t => emSobreposicao(t.x, t.z));
    expect(intersecao(a.arvores).length).toBeGreaterThan(0);
    expect(intersecao(a.arvores)).toEqual(intersecao(b.arvores));
    expect(gerarVegetacao(mapa, semente, perfil)).toEqual(a);
  });

  it('carvalho domina a floresta, butiá ocupa margem/campo e conífera só a serra', () => {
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
    expect(floresta.has('butia')).toBe(false);
    expect(floresta.has('conifera')).toBe(false);
    expect(contar('margem').has('butia')).toBe(true);
    expect(contar('planicie').has('butia')).toBe(true);
    expect(contar('montanha').get('conifera')).toBeGreaterThan(0);
    expect(escolherArvoreF1('oceano', 10, 20)).toBeNull();
    // Dominante: mais que todas as outras juntas (antigas incluídas) na floresta.
    const total = 120 * 120;
    expect(floresta.get('carvalho')! / total).toBeGreaterThan(0.4);
  });
});

describe('F1 — oficial no jogo', () => {
  const origem = origemDoSelo(semente);

  it('a F1 é o padrão; só `?flora=antiga` volta à flora anterior', () => {
    expect(perfilFloraDaBusca('?semente=42')).toBe('f1');
    expect(perfilFloraDaBusca('')).toBe('f1');
    expect(perfilFloraDaBusca('?flora=f1')).toBe('f1');
    expect(perfilFloraDaBusca('?flora=qualquer')).toBe('f1');
    expect(perfilFloraDaBusca('?semente=42&flora=antiga')).toBeUndefined();
  });

  it('Worker e síncrono geram a mesma vegetação, nos dois perfis', () => {
    try {
      for (const perfil of [undefined, 'f1'] as const) {
        definirPerfilFlora(perfil);
        const preparado = prepararJanela(origem[0], origem[1], semente, [], [], perfil);
        expect(gerarVegetacaoDaJanela(preparado.mapa)).toEqual(preparado.vegetacao);
        const comF1 = preparado.vegetacao.arvores.some((a) => a.especieF1);
        expect(comF1).toBe(perfil === 'f1');
      }
    } finally {
      definirPerfilFlora(undefined);
    }
  });

  it('asset F1: duas variantes pareadas por espécie, sem tocar nomes congelados', () => {
    for (const especie of ESPECIES_F1) expect(variantesDaEspecie(F1, especie)).toEqual([0, 1]);
    for (const nome of Object.keys(F1.meshes)) expect(CONGELADA.meshes[nome]).toBeUndefined();
  });

  it('planeja as malhas novas dentro do orçamento; sem o asset F1, cai na espécie-base (nenhuma árvore some)', () => {
    const mapaJogo = prepararJanela(origem[0], origem[1], semente, [], [], 'f1');
    const veg = mapaJogo.vegetacao;
    const base = prepararJanela(origem[0], origem[1], semente, [], []);
    const planoBase = planejarFlora(base.mapa, base.vegetacao, CONGELADA, { densidadeSubBosque: 0.5 });
    const plano = planejarFlora(mapaJogo.mapa, veg, UNIDA, { densidadeSubBosque: 0.5 });
    expect(plano.arvores).toBe(veg.arvores.length);
    expect(plano.arvores).toBe(planoBase.arvores);
    const novas = plano.itens.filter((i) => i.tipo === 'tronco' && /_(Carvalho|Macieira|Cerejeira|Castanheiro|Butia|Conifera)_/.test(i.malha));
    expect(novas.length).toBe(veg.arvores.filter((a) => a.especieF1).length);
    expect(plano.triangulos).toBeLessThan(800_000);
    // Semente 42 (medido 2026-12-04): 721,6 mil contra 757,9 mil da flora atual.
    expect(plano.triangulos).toBeLessThanOrEqual(planoBase.triangulos);

    const semPrevia = planejarFlora(mapaJogo.mapa, veg, CONGELADA, { densidadeSubBosque: 0.5 });
    expect(semPrevia.arvores).toBe(veg.arvores.length);
    expect(semPrevia.itens.every((i) => CONGELADA.meshes[i.malha])).toBe(true);
  });
});
