import { describe, expect, it } from 'vitest';
import { AlturaDoQueQueima, PORTE, POR_RAIO, alturaDaArvore, alturaDaPlanta, porteDaChama } from '../src/sim/chama_altura';
import { CampoDaChama } from '../src/sim/chama';
import { alturaDaLamina } from '../src/chama_facetada_view';
import { ESCALA_ARVORE, type EspecieFlora, faixaYDaMalha, parDaEspecie, variantesDaEspecie } from '../src/sim/flora_plano';
import { ABRIGO_DE_PEDRA, type PlantaChao, RAIO_PLANTA, especieDoItem } from '../src/sim/mapa/mancha_contato';
import { alturaDosFios } from '../src/sim/grama_estilo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { type FogoFalso, fogoFalso } from './apoio/chama_palco';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [1, 7, 42], GRAMADO = (): number => 0.35, CAPIM = 1, ARBUSTO = 2, ARVORE = 4, L = 80;
const arvore = (x: number, z: number, mais: Partial<ArvoreMapa> = {}): ArvoreMapa => ({ x, z, especie: 'mata', altura: 1.15, raio: 0.9, ...mais }) as ArvoreMapa;
const arbusto = (x: number, z: number, especie = 'azevinho', raio = 0.6): PlantaChao => ({ x, z, raio, especie }) as PlantaChao;
/** Uma célula acesa, com o que ela tem para queimar. */
function celula(f: FogoFalso, x: number, z: number, camadas: number): number {
  const i = z * L + x;
  f.acender(x, z);
  f.acesas[i] = camadas;
  for (const [k, c] of (['capim', 'arbusto', 'arvore'] as const).entries()) f.carga[c][i] = f.resta[c][i] = camadas & (1 << k) ? 1 : 0;
  return i;
}
const medida = (f: FogoFalso, { arvores = [] as ArvoreMapa[], plantas = [] as PlantaChao[], vezes = 1 } = {}): Float32Array => {
  const a = new AlturaDoQueQueima(GRAMADO), para = new Float32Array(L * L);
  a.lugar(f, arvores, plantas);
  for (let k = 0; k < vezes; k++) a.medir(f, f.quentes(), para);
  return para;
};

describe('a altura do que queima', () => {
  it('a da árvore é a da árvore desenhada, em cada espécie', () => {
    const flora = floraDoJogo();
    for (const e of Object.keys(ESCALA_ARVORE) as EspecieFlora[]) {
      const altas = variantesDaEspecie(flora, e).map((v) => { const p = parDaEspecie(flora, e, v)!; return ESCALA_ARVORE[e] * Math.max(faixaYDaMalha(flora.meshes[p.copa])![1], faixaYDaMalha(flora.meshes[p.tronco])![1]); });
      expect(altas.length, e).toBeGreaterThan(0);
      const media = altas.reduce((a, b) => a + b, 0) / altas.length, dita = alturaDaArvore({ especie: e, altura: 1.15 } as unknown as ArvoreMapa);
      expect(dita / media, `${e}: ${dita} e ${media}`).toBeGreaterThan(0.85);
      expect(dita / media, `${e}: ${dita} e ${media}`).toBeLessThan(1.15);
    }
  });
  it('a do arbusto é a da planta desenhada, em cada espécie', () => {
    const { meshes } = floraDoJogo(), altas = new Map<string, number[]>();
    for (const [malha, m] of Object.entries(meshes)) {
      const tipo = /^Samambaias/.test(malha) ? 'samambaia' : /^Sub_?[Bb]osque/.test(malha) ? 'sub_bosque' : 'arbusto', especie = especieDoItem({ tipo, malha }), y = faixaYDaMalha(m);
      if (especie && especie in POR_RAIO && y) altas.set(especie, [...altas.get(especie) ?? [], y[1]]);
    }
    for (const [e, v] of altas) {
      const media = v.reduce((a, b) => a + b, 0) / v.length, dita = alturaDaPlanta({ raio: RAIO_PLANTA[e], especie: e });
      expect(dita / media, `${e}: ${dita} e ${media}`).toBeGreaterThan(0.8);
      expect(dita / media, `${e}: ${dita} e ${media}`).toBeLessThan(1.25);
    }
    // A moita da beira é de cartões, sem malha.
    expect([...altas.keys(), 'moita_beira'].sort()).toEqual(Object.keys(POR_RAIO).sort());
  });
  it.each(SEMENTES)('a do capim é a dos fios desenhados: um palmo no gramado, e bem mais nas manchas altas (semente %i)', (s) => {
    const medias: number[] = [];
    for (const [cx, cz] of [[0, 0], [1, 0], [3, -2], [-4, 2]]) medias.push(...alturaDosFios(gramaDosChunks([[cx, cz]], s)[0].lote, cx * 16, cz * 16, 16).filter((h) => h > 0));
    medias.sort((a, b) => a - b);
    expect(medias.length).toBeGreaterThan(300);
    expect(medias[medias.length >> 1]).toBeGreaterThan(0.18);
    expect(medias[medias.length >> 1]).toBeLessThan(0.52);
    expect(medias.at(-1)!).toBeGreaterThan(1.5 * medias[medias.length >> 1]);
  });
  it('o capim de cada célula é o do ponto dela no mundo, lido uma vez só; sem fio, o do gramado', () => {
    const f = fogoFalso(L, L, [-100, 40]), lidos: string[] = [], a = new AlturaDoQueQueima((x, z) => { lidos.push(`${x},${z}`); return x < -50 ? 0.9 : 0; }), para = new Float32Array(L * L), i = celula(f, 10, 5, CAPIM), j = celula(f, 70, 5, CAPIM);
    a.lugar(f, [], []);
    for (let k = 0; k < 5; k++) a.medir(f, [i, j], para);
    expect([para[i], para[j]].map((v) => +v.toFixed(3))).toEqual([0.9, 0.35]);
    expect(lidos.filter((l) => l === '-89.5,45.5')).toHaveLength(1);
  });
  it('o fio que chega depois, com o chunk, passa a valer, e a grama que o chunk troca também', () => {
    const f = fogoFalso(), i = celula(f, 40, 40, CAPIM), para = new Float32Array(L * L);
    let fio = 0;
    const a = new AlturaDoQueQueima(() => fio), em = (): number => { a.medir(f, [i], para); return +para[i].toFixed(3); };
    a.lugar(f, [], []);
    expect(em()).toBe(0.35);
    fio = 0.84;
    expect(em()).toBe(0.84);
    fio = 0.5;
    a.lugar(f, [], []);
    expect(em()).toBe(0.5);
  });
  it('com as mesmas listas e a mesma janela não relê nada; a janela que anda num eixo só relê', () => {
    const f = fogoFalso(), i = celula(f, 40, 40, CAPIM), para = new Float32Array(L * L), arvores: ArvoreMapa[] = [], plantas: PlantaChao[] = [];
    let lidas = 0;
    const a = new AlturaDoQueQueima(() => { lidas++; return 0.4; }), passo = (): number => { a.lugar(f, arvores, plantas); a.medir(f, [i], para); return lidas; };
    expect([passo(), passo(), passo()]).toEqual([1, 1, 1]);
    f.origem = [0, 8];
    expect(passo()).toBe(2);
    f.origem = [8, 8];
    expect(passo()).toBe(3);
  });
  it('o abrigo de pedra não é planta que queima', () => {
    const f = fogoFalso(), i = celula(f, 40, 40, ARBUSTO);
    expect(medida(f, { plantas: [arbusto(40.5, 40.5, ABRIGO_DE_PEDRA, 2)] })[i]).toBe(medida(f)[i]);
  });
  it('a célula sem cerda tem a altura dos cartões dela', () => {
    const fio = (x: number, alto: number): Float32Array => { const m = new Float32Array(16); m[5] = alto; m[12] = x; m[14] = 2.5; return m; };
    const h = alturaDosFios({ matrizesTufos: fio(1.5, 0.4), matrizesCartoes: Float32Array.from([...fio(1.5, 0.1), ...fio(3.5, 0.2)]) }, 0, 0, 16);
    expect([1, 3, 5].map((x) => +h[2 * 16 + x].toFixed(3))).toEqual([0.4, 0.2, 0]);
  });
  it('gramado, arbusto, árvore: cada um bem acima do outro, e só a árvore chega ao máximo', () => {
    const f = fogoFalso(), i = [celula(f, 10, 10, CAPIM), celula(f, 30, 30, CAPIM | ARBUSTO), celula(f, 60, 60, CAPIM | ARVORE)];
    const h = medida(f, { arvores: [arvore(60.5, 60.5)], plantas: [arbusto(30.5, 30.5)], vezes: 9 }), [g, b, a] = i.map((k) => h[k]);
    expect(b).toBeCloseTo(alturaDaPlanta(arbusto(0, 0)));
    expect(a).toBeCloseTo(alturaDaArvore(arvore(0, 0)));
    expect(alturaDaLamina(b)).toBeGreaterThan(1.7 * alturaDaLamina(g));
    expect(alturaDaLamina(a)).toBeGreaterThan(1.5 * alturaDaLamina(b));
    expect(porteDaChama(a)).toBe(PORTE.teto);
    expect(porteDaChama(b)).toBeLessThan(0.85 * PORTE.teto);
  });
  it('só conta a camada que pegou, e a que acaba deixa a altura na da que ainda arde', () => {
    const f = fogoFalso(), i = celula(f, 40, 40, CAPIM | ARBUSTO | ARVORE), de = { arvores: [arvore(40.5, 40.5)], plantas: [arbusto(40.5, 40.5)], vezes: 2 }, em = (): number => medida(f, de)[i];
    const inteira = em();
    f.acesas[i] = CAPIM | ARBUSTO;
    const semArvore = em();
    expect(semArvore).toBeCloseTo(alturaDaPlanta(arbusto(0, 0)));
    f.acesas[i] = CAPIM | ARBUSTO | ARVORE;
    f.resta.arvore[i] = 0.2;
    expect(em()).toBeLessThan(inteira);
    f.resta.arvore[i] = 0;
    expect(em()).toBe(semArvore);
    f.resta.arbusto[i] = 0;
    expect(em()).toBeLessThan(0.7 * semArvore);
  });
  it('só o chão (Natural): o capim como sempre, o mato miúdo baixo, e nada da árvore nem do arbusto, que ardem no corpo deles', () => {
    const f = fogoFalso(), i = [CAPIM, CAPIM | ARBUSTO, CAPIM | ARVORE, ARVORE].map((c, k) => celula(f, 10 + 15 * k, 40, c)), a = new AlturaDoQueQueima(GRAMADO), para = new Float32Array(L * L);
    a.lugar(f, [arvore(40.5, 40.5), arvore(55.5, 40.5)], [arbusto(25.5, 40.5, 'azevinho', 1.2)]);
    a.medir(f, f.quentes(), para, true);
    expect(i.map((k) => +para[k].toFixed(2))).toEqual([0.35, 0.35, 0.35, 0]);
    f.resta.capim[i[1]] = 0;
    f.acesas[i[1]] = ARBUSTO;
    a.medir(f, f.quentes(), para, true);
    expect(para[i[1]]).toBeCloseTo(0.33);
  });
  it('a moita arde com o capim, o arbusto só quando ele pega', () => {
    const f = fogoFalso(), i = celula(f, 20, 20, CAPIM), j = celula(f, 50, 50, CAPIM), h = medida(f, { plantas: [arbusto(20.5, 20.5, 'moita_beira', 0.7), arbusto(50.5, 50.5)], vezes: 2 });
    expect(h[i]).toBeCloseTo(alturaDaPlanta({ raio: 0.7, especie: 'moita_beira' }));
    expect(h[j]).toBeLessThan(alturaDaPlanta(arbusto(0, 0)));
  });
  it('debaixo da copa a chama sobe com a árvore, mais baixa para a beira; o que não arde ali fica de fora', () => {
    const f = fogoFalso();
    for (let x = 36; x < 45; x++) if (x !== 39) celula(f, x, 40, x === 40 ? CAPIM | ARVORE : CAPIM);
    const h = medida(f, { arvores: [arvore(40.5, 40.5, { raio: 1.4, largura: 1.3 })], vezes: 2 }), em = (x: number): number => h[40 * L + x];
    expect(em(41)).toBeGreaterThan(2);
    expect(em(41)).toBeLessThan(em(40));
    expect(em(42)).toBeLessThan(em(41));
    expect(em(44)).toBeLessThan(1);
    expect(em(39)).toBe(0);
  });
  it('vale até a beira da janela, em qualquer lugar do mundo, e a planta que sai da lista sai da altura', () => {
    const f = fogoFalso(L, L, [-30, 20]), para = new Float32Array(L * L), a = new AlturaDoQueQueima(GRAMADO), copas = [[0, 0], [L - 1, L - 1], [0, 40]].map(([x, z]) => celula(f, x, z, ARVORE)), ao_lado = [celula(f, 0, 1, CAPIM), celula(f, 1, 0, CAPIM), celula(f, L - 1, L - 2, CAPIM)], pes = [celula(f, 20, 0, ARBUSTO), celula(f, 0, 20, ARBUSTO), celula(f, 20, L - 1, ARBUSTO), celula(f, L - 1, 60, ARBUSTO)], vizinha = celula(f, 0, 61, CAPIM);
    const grandes = [[-30, 20], [49, 99], [-30, 60]].map(([x, z]) => arvore(x + 0.5, z + 0.5, { altura: 2.3, raio: 2 })), moitas = [[-10, 20], [-30, 40], [-10, 99], [49, 80]].map(([x, z]) => arbusto(x + 0.5, z + 0.5));
    moitas.push(arbusto(49.9, 80.5, 'moita_beira', 1));
    // As de fora da janela não caem na linha de cima nem na de baixo.
    a.lugar(f, [...grandes, arvore(-30.5, 61.5, { altura: 0.2 }), arvore(50.5, 59.5, { altura: 0.2 })], moitas);
    a.medir(f, f.quentes(), para);
    for (const i of copas) expect(para[i]).toBeCloseTo(alturaDaArvore(grandes[0]), 4);
    for (const i of ao_lado) expect(para[i]).toBeGreaterThan(0.5 * alturaDaArvore(grandes[0]));
    for (const i of pes) expect(para[i]).toBeCloseTo(alturaDaPlanta(moitas[0]), 4);
    expect(para[vizinha], 'a moita da outra ponta não dá a volta').toBeCloseTo(0.35, 4);
    a.lugar(f, [], []);
    a.medir(f, f.quentes(), para);
    for (const i of copas) expect(para[i]).toBeLessThan(0.9 * alturaDaArvore(grandes[0]));
    for (const i of pes) expect(para[i]).toBeLessThan(0.9 * alturaDaPlanta(moitas[0]));
  });
  it('a janela que anda lê as plantas dela, no mesmo lugar do mundo', () => {
    const a = new AlturaDoQueQueima(GRAMADO), lista = [arvore(40.5, 40.5)];
    for (const [origem, x] of [[[0, 0], 40], [[16, -16], 24], [[-16, 8], 56]] as const) {
      const f = fogoFalso(L, L, [...origem]), i = celula(f, x, 40 - origem[1], ARVORE), para = new Float32Array(L * L);
      a.lugar(f, lista, []);
      a.medir(f, [i], para);
      expect(para[i]).toBeCloseTo(alturaDaArvore(lista[0]));
    }
  });
});

describe('a altura da chama no tempo', () => {
  /** A altura a cada passo de 1/20 s, com `muda` no meio do caminho, como o Artístico a lê: a planta inteira. */
  const filme = (muda: (f: FogoFalso, i: number) => void): number[][] => {
    const f = fogoFalso(), i = celula(f, 40, 40, CAPIM | ARVORE), a = new AlturaDoQueQueima(GRAMADO), c = new CampoDaChama(L, L, [0, 0]), alturas: number[][] = [[], []];
    a.lugar(f, [arvore(40.5, 40.5)], []);
    for (const parte of alturas) {
      for (let k = 0; k < 120; k++) { c.passo(f, a, 1 / 20, false); parte.push(c.planta[i]); }
      muda(f, i);
    }
    return alturas;
  };
  it('a que nasce cresce, e acabada a árvore ela desce até o capim sem salto', () => {
    const [nasce, acaba] = filme((f, i) => { f.resta.arvore[i] = 0; f.acesas[i] = CAPIM; }), cheia = nasce.at(-1)!;
    expect(nasce[0]).toBeLessThan(0.15 * cheia);
    expect(cheia).toBeGreaterThan(0.9 * alturaDaArvore(arvore(0, 0)));
    for (const filme of [nasce, [cheia, ...acaba]]) for (let k = 1; k < filme.length; k++) expect(Math.abs(filme[k] - filme[k - 1])).toBeLessThan(0.1 * cheia);
    for (let k = 1; k < acaba.length; k++) expect(acaba[k]).toBeLessThanOrEqual(acaba[k - 1]);
    expect(acaba.at(-1)!).toBeLessThan(0.6);
    expect(acaba.at(-1)!).toBeGreaterThan(0.1);
  });
  it('a janela que troca leva a altura junto', () => {
    const f = fogoFalso(), a = new AlturaDoQueQueima(GRAMADO), c = new CampoDaChama(L, L, [0, 0]), novo = new CampoDaChama(L, L, [16, 0]), g = fogoFalso(L, L, [16, 0]);
    celula(f, 40, 40, ARVORE);
    celula(g, 24, 40, ARVORE);
    a.lugar(f, [arvore(40.5, 40.5)], []);
    for (let k = 0; k < 80; k++) c.passo(f, a, 1 / 20, false);
    novo.herdar(c);
    a.lugar(g, [arvore(40.5, 40.5)], []);
    novo.passo(g, a, 1 / 20, false);
    expect(c.planta[40 * L + 40]).toBeGreaterThan(5);
    expect(novo.planta[40 * L + 24]).toBeCloseTo(c.planta[40 * L + 40], 1);
  });
});
