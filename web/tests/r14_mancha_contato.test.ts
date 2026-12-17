import { describe, expect, it } from 'vitest';
import type { ItemFlora } from '../src/sim/flora_plano';
import {
  FLOATS_MANCHA, MANCHA_CONTATO, PRESETS_MANCHA, abrigoDePlantasEm, abrigoMaisPerto, campoDaMancha, escuroDaMancha,
  escuroNaAltura, manchaComSol, manchaDasPlantas, manchaDoPlano, plantasComMancha, plantasDeAbrigo, type PlantaChao,
} from '../src/sim/mapa/mancha_contato';
import { proximaMancha, rotuloMancha, manchaInicial } from '../src/testes_versao';

/**
 * R14: a mancha de contato das plantas baixas sem sombra do sol e o abrigo
 * das plantas (`sim/mapa/mancha_contato`).
 */

const item = (malha: string, x: number, z: number, sombra: boolean, tipo: ItemFlora['tipo'] = 'arbusto'): ItemFlora => ({
  tipo, malha, x, y: 0, z, giro: 0, escala: [1, 1, 1], cor: 1, sombra,
});
const A = PRESETS_MANCHA.find((p) => p.nome === 'A')!;
const B = PRESETS_MANCHA.find((p) => p.nome === 'B')!;
const C = PRESETS_MANCHA.find((p) => p.nome === 'C')!;
const OFF = PRESETS_MANCHA.find((p) => p.nome === 'OFF')!;
const mirtilo = (x: number, z: number): PlantaChao => plantasComMancha([item('F2_Mirtilo_0', x, z, false)])[0];

describe('R14: quem ganha mancha', () => {
  it('as plantas baixas sem sombra ganham; os arbustos com `sombra: true` não', () => {
    const itens = [
      item('F2_Mirtilo_0', 0, 0, false),
      item('F2_Morango_0', 3, 0, false),
      item('F2_Cenoura_0', 6, 0, false),
      item('F2_Amora_0', 9, 0, true),
      item('F2_Framboesa_0', 12, 0, true),
      item('F2_Rosa_mosqueta_0', 15, 0, true),
      item('F2_Azevinho_0', 18, 0, true),
      item('Sub_bosque_0', 21, 0, true, 'sub_bosque'),
      item('Samambaias_0', 24, 0, true, 'samambaia'),
    ];
    expect(plantasComMancha(itens).map((p) => p.especie).sort()).toEqual(['cenoura', 'mirtilo', 'morango']);
    // Mesmo uma espécie baixa, se o item projeta sombra do sol, fica só com ela.
    expect(plantasComMancha([item('F2_Mirtilo_0', 0, 0, true)])).toEqual([]);
    // Os arbustos sozinhos não fazem malha nenhuma.
    expect(manchaDoPlano(itens.slice(3), () => 0)).toBeUndefined();
  });
});

describe('R14: o aglomerado é uma mancha só', () => {
  it('duas plantas a 1 u: o meio entre elas escurece (contínua); a 2 u, não', () => {
    const perto = [mirtilo(0, 0), mirtilo(1, 0)];
    const meio = escuroDaMancha(perto, 0.5, 0, A, 0);
    const sozinha = escuroDaMancha([mirtilo(0, 0)], 0.5, 0, A, 0);
    expect(meio).toBeGreaterThan(0.1);
    expect(meio).toBeGreaterThan(sozinha * 2);
    // Ao longo do segmento entre as duas, nenhum ponto claro (vale contínuo).
    for (let t = 0; t <= 1.0001; t += 0.1) expect(escuroDaMancha(perto, t, 0, A, 0)).toBeGreaterThan(0.1);
    const longe = [mirtilo(0, 0), mirtilo(2, 0)];
    expect(escuroDaMancha(longe, 1, 0, A, 0)).toBeLessThan(0.02);
  });

  it('a malha da moita é uma faixa contínua de células (sem buraco entre as plantas)', () => {
    const dados = manchaDasPlantas([mirtilo(0, 0), mirtilo(1, 0), mirtilo(0.5, 0.9)], () => 2)!;
    expect(dados.length % (FLOATS_MANCHA * 3)).toBe(0);
    // O ponto do meio da moita está coberto por vértices escuros.
    let maisPerto = Infinity, uMeio = Infinity;
    for (let i = 0; i < dados.length; i += FLOATS_MANCHA) {
      const d = Math.hypot(dados[i] - 0.5, dados[i + 2] - 0.3);
      if (d < maisPerto) { maisPerto = d; uMeio = dados[i + 3]; }
      expect(dados[i + 1]).toBe(2); // o chão do worker
    }
    expect(maisPerto).toBeLessThan(MANCHA_CONTATO.passo);
    expect(uMeio).toBeLessThan(A.alcance * 0.5);
  });
});

describe('R14: o sol puxa a mancha; sem sol ela volta ao pé', () => {
  const p = [mirtilo(0, 0)];
  const r = p[0].raio;
  it('com sol a escuridão vai para o lado oposto ao sol', () => {
    // A sombra cai para +x.
    const aFavor = escuroDaMancha(p, r * 1.3, 0, A, 1, 1, 0);
    const contra = escuroDaMancha(p, -r * 1.3, 0, A, 1, 1, 0);
    expect(aFavor).toBeGreaterThan(contra + 0.05);
    expect(manchaComSol(A, 1).desvio).toBeCloseTo(MANCHA_CONTATO.desvio);
  });
  it('sem sol: centrada no pé, mais fraca e mais difusa, e nunca some', () => {
    const aFavor = escuroDaMancha(p, r * 1.3, 0, A, 0, 1, 0);
    const contra = escuroDaMancha(p, -r * 1.3, 0, A, 0, 1, 0);
    expect(aFavor).toBeCloseTo(contra, 6);
    const semSol = manchaComSol(A, 0);
    expect(semSol.desvio).toBe(0);
    expect(semSol.forca).toBeLessThan(A.forca);
    expect(semSol.forca).toBeGreaterThan(0.3);
    expect(semSol.alcance).toBeGreaterThan(A.alcance);
    expect(escuroDaMancha(p, r, 0, A, 0)).toBeGreaterThan(0.3);
  });
});

describe('R14: força e alcance seguem os presets', () => {
  const p = [mirtilo(0, 0)];
  const r = p[0].raio;
  it('na borda a escuridão é a força; some no alcance (em raios além da borda)', () => {
    for (const pr of [A, B, C]) {
      expect(escuroDaMancha(p, r, 0, pr, 1)).toBeCloseTo(pr.forca, 6);
      expect(escuroDaMancha(p, r * (1 + pr.alcance), 0, pr, 1)).toBeCloseTo(0, 6);
    }
    expect(A).toMatchObject({ forca: 0.6, alcance: 0.9 });
    expect(escuroDaMancha(p, r * 1.4, 0, B, 1)).toBeGreaterThan(escuroDaMancha(p, r * 1.4, 0, A, 1));
    expect(escuroDaMancha(p, r * 1.95, 0, C, 1)).toBeGreaterThan(0);
    expect(escuroDaMancha(p, r * 1.95, 0, A, 1)).toBe(0);
    expect(escuroDaMancha(p, r, 0, OFF, 1)).toBe(0);
  });
  it('o botão roda A → B → C → OFF → A, com a URL vencendo o guardado', () => {
    expect(['A', 'B', 'C', 'OFF'].map(proximaMancha)).toEqual(['B', 'C', 'OFF', 'A']);
    expect(rotuloMancha('A')).toBe('MANCHA DE CONTATO: A (0,6 · 0,9 RAIO)');
    expect(rotuloMancha('OFF')).toBe('MANCHA DE CONTATO: OFF');
    expect(manchaInicial('?manchaContato=c', 'B')).toBe('C');
    expect(manchaInicial('', 'off')).toBe('OFF');
    expect(manchaInicial('', null)).toBe('A');
  });
});

describe('R14: a grama dentro da mancha escurece a partir da base', () => {
  it('a base leva a mancha inteira, o meio menos, a ponta nada', () => {
    const e = 0.6;
    const [c0, c1, c2] = MANCHA_CONTATO.camadas;
    expect(escuroNaAltura(e, 0)).toBeCloseTo(e, 6);
    const meio = escuroNaAltura(e, (c0 + c1) / 2);
    const alto = escuroNaAltura(e, (c1 + c2) / 2);
    expect(meio).toBeGreaterThan(alto);
    expect(alto).toBeGreaterThan(0);
    expect(escuroNaAltura(e, c2 + 0.05)).toBe(0);
    // A camada de cima fica no meio da lâmina (grama 0,2–0,5 u).
    expect(c2).toBeGreaterThanOrEqual(0.25);
  });
  it('uma lâmina enraizada na mancha escurece pela base (a planta de 0 ao alto)', () => {
    const p = [mirtilo(0, 0)];
    const chao = escuroDaMancha(p, p[0].raio * 1.2, 0, A, 1);
    expect(chao).toBeGreaterThan(0.2);
    expect(escuroNaAltura(chao, 0.02)).toBeGreaterThan(escuroNaAltura(chao, 0.2));
  });
});

describe('R14: o abrigo vem da planta', () => {
  it('a moita (mirtilo) e o arbusto abrigam; o morango e a cenoura não', () => {
    const itens = [
      item('F2_Mirtilo_0', 0, 0, false),
      item('F2_Amora_0', 10, 0, true),
      item('Sub_bosque_0', 20, 0, true, 'sub_bosque'),
      item('F2_Morango_0', 30, 0, false),
      item('F2_Cenoura_0', 40, 0, false),
    ];
    const plantas = plantasDeAbrigo(itens);
    expect(plantas.map((p) => p.especie)).toEqual(['mirtilo', 'amora', 'sub_bosque']);
    expect(abrigoDePlantasEm(plantas, 0, 0)).toBe(1);
    expect(abrigoDePlantasEm(plantas, 10.8, 0)).toBe(1);
    expect(abrigoDePlantasEm(plantas, 30, 0)).toBe(0);
    expect(abrigoDePlantasEm(plantas, 5, 0)).toBe(0);
    // A consulta do esconder (≥ 0,5) vale dentro da planta.
    expect(abrigoDePlantasEm(plantas, 0.2, 0)).toBeGreaterThanOrEqual(0.5);
    expect(abrigoMaisPerto(plantas, 8, 1, 30)?.especie).toBe('amora');
    expect(abrigoMaisPerto(plantas, 50, 0, 5)).toBeNull();
  });
  it('o campo da mancha é o da planta mais perto quando só há uma', () => {
    const p = mirtilo(0, 0);
    expect(campoDaMancha([p], p.raio * 2, 0).u).toBeCloseTo(1, 6);
  });
});
