import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import aguaJson from '../../dados/agua.json';
import superficieJson from '../../dados/superficie.json';
import {
  Agua, ESCOA_LIVRE, ESCOA_MIN, EVAPORA, FATOR_ESCOA_RASO, GRAVIDADE, SECO, fatorEscoa,
} from '../src/sim/agua';
import { CICLO_CHUVA, VAZAO_CHUVA, pulsoChuva } from '../src/sim/chuva_agua';

/** A7d: a gota SEM o solo (a absorção, as poças rasas e o teto estão em agua_a7d.test.ts). */
function chover(g: Agua, intensidade: number, dt: number, passo: number): number {
  return g.chuvaEmFaixa(((passo % CICLO_CHUVA) + CICLO_CHUVA) % CICLO_CHUVA, CICLO_CHUVA, pulsoChuva(intensidade, dt));
}

import { obstaculosNaAgua } from '../src/sim/agua_fluidez';
import {
  FAIXA_AGUA, MARGEM_SOLTURA, RAIO_SOLTURA, SELO_RELEVO, pesoAguaEditavel, raioSoltura, trechoSolto,
} from '../src/sim/mapa/edicao_relevo';
import { chaoDaCelula, criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { criarPocas, geometriaPocas, IDADE_POCAS, INTERVALO_POCAS } from '../src/agua_relevo_view';

describe('A7b — água de grade só onde o relevo mudou', () => {
  it('o trecho solto é o selo + 1,5 célula (era 8 células fixas)', () => {
    const selo = { x: 0, z: 0, ...SELO_RELEVO.cratera };
    expect(raioSoltura(selo)).toBe(SELO_RELEVO.cratera.raio + MARGEM_SOLTURA);
    expect(RAIO_SOLTURA).toBe(4.5);
    expect(trechoSolto([selo], 4.4, 0)).toBe(true);
    expect(trechoSolto([selo], 4.6, 0)).toBe(false);
    // Selo maior solta mais (o aterro largo ainda represa o leito inteiro).
    const largo = { x: 0, z: 0, raio: 5, altura: 1.2 };
    expect(trechoSolto([largo], 6.4, 0)).toBe(true);
    expect(pesoAguaEditavel([selo], RAIO_SOLTURA + FAIXA_AGUA, 0)).toBe(0);
    expect(pesoAguaEditavel([selo], 8, 0)).toBe(0);
  });
});

describe('A7b — chuva lenta, lâmina rasa lenta, água calma', () => {
  it('enche ~3× mais devagar: chuva 0,015 → 0,004 e evaporação 0,006 → 0,0015', () => {
    expect(VAZAO_CHUVA).toBe(0.004);
    expect(aguaJson.campo.evaporacao).toBe(0.0015);
    expect(EVAPORA).toBe(0.0015);
    // Líquido (chuva − evaporação) nos estados do clima: chuva (0,55) e tempestade (0,95).
    for (const p of [0.55, 0.95]) {
      expect((0.015 * p - 0.006) / (VAZAO_CHUVA * p - EVAPORA)).toBeGreaterThan(3);
    }
  });

  it('o pulso de chuva lenta não some no corte da película: o chão plano empoça', () => {
    // Estado `chuva` (0,55): um pulso por célula a cada 0,3 s. Com o corte antigo
    // (0,002) a película sumia entre dois pulsos e a chuva comum nunca empoçava.
    const pulso = 0.55 * VAZAO_CHUVA * (1 / 30) * CICLO_CHUVA;
    expect(pulso - EVAPORA * 0.3).toBeGreaterThan(SECO);
    const g = new Agua(30, 30);
    for (let n = 0; n < 60 * 30; n++) {
      chover(g, 0.55, 1 / 30, n);
      g.passo(1 / 30);
    }
    // 60 s: lâmina líquida ~(0,004·0,55 − 0,0015)·60 ≈ 0,042 u.
    const meio = g.agua[15 * 30 + 15];
    expect(meio).toBeGreaterThan(0.03);
    expect(meio).toBeLessThan(0.055);
  });

  it('a lâmina rasa escorre devagar; a funda, como antes', () => {
    expect(fatorEscoa(ESCOA_MIN * 0.9)).toBe(0);
    expect(fatorEscoa(ESCOA_MIN)).toBeCloseTo(FATOR_ESCOA_RASO, 9);
    expect(fatorEscoa(ESCOA_LIVRE)).toBe(1);
    expect(fatorEscoa(1)).toBe(1);
    // Do repouso, um subpasso: sai dt²·g·fator·Δ (a gravidade da célula rasa é a fração).
    const saiu = (prof: number): number => {
      const g = new Agua(2, 1, { campo: { evaporacao: 0 } });
      g.definirChao({ x: 1, y: 0 }, -0.5);
      g.definirAgua({ x: 0, y: 0 }, prof);
      g.passo(0.01);
      return (prof - g.agua[0]) / (0.01 * 0.01 * GRAVIDADE * (prof + 0.5));
    };
    expect(saiu(0.04)).toBeCloseTo(fatorEscoa(0.04), 4);
    expect(saiu(0.3)).toBeCloseTo(1, 4);
    expect(fatorEscoa(0.04)).toBeLessThan(0.3);
  });
});

describe('A7b — sem anel fixo nos escombros da cratera', () => {
  it('escombro não conta como pedra/tronco na água', () => {
    const toda = () => ({});
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [0.5, 0.4, 0.5] };
    expect(obstaculosNaAgua([pedra], toda)).toHaveLength(1);
    expect(obstaculosNaAgua([{ ...pedra, escombro: true }], toda)).toHaveLength(0);
  });
});

describe('A7b — malha das poças: cache e profundidade visual', () => {
  function cena() {
    const campo = criarCampoNiveis([0, 0], 8, 8, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1, celulas: [] } as unknown as MapaGerado;
    const g = new Agua(8, 8, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    return { mapa, g };
  }

  it('refazer com o cache dá a mesma malha; a profundidade passada é a desenhada', () => {
    const { mapa, g } = cena();
    g.definirAgua({ x: 4, y: 4 }, 0.2);
    const a = geometriaPocas(g, mapa), b = geometriaPocas(g, mapa);
    expect([...b.getAttribute('position').array]).toEqual([...a.getAttribute('position').array]);
    expect([...b.getAttribute('margemAgua').array]).toEqual([...a.getAttribute('margemAgua').array]);
    const vazia = geometriaPocas(g, mapa, new Float32Array(64));
    expect(vazia.getIndex()!.count).toBe(0);
  });

  it('a poça nova aparece aos poucos e a que secou não some num quadro', () => {
    const { mapa, g } = cena();
    const grupo = new THREE.Group();
    // AC19: sem orçamento, cada refazer sai inteiro no quadro (o teste olha a malha logo depois).
    const pocas = criarPocas(grupo, { orcamentoMs: Infinity });
    const malha = grupo.children[0] as THREE.Mesh;
    pocas.atualizar(g, mapa, 0);
    expect(malha.geometry.getIndex()?.count ?? 0).toBe(0);
    g.definirAgua({ x: 4, y: 4 }, 0.2);
    pocas.atualizar(g, mapa, INTERVALO_POCAS);
    const prof = (): number => Math.max(...(malha.geometry.getAttribute('profAgua').array as Float32Array));
    const p1 = prof();
    expect(p1).toBeGreaterThan(0);
    expect(p1).toBeLessThan(0.2 * 0.5);
    for (let k = 0; k < 40; k++) pocas.atualizar(g, mapa, INTERVALO_POCAS);
    expect(prof()).toBeGreaterThan(0.19);
    g.definirAgua({ x: 4, y: 4 }, 0);
    pocas.atualizar(g, mapa, INTERVALO_POCAS);
    expect(prof()).toBeGreaterThan(0.1);
    pocas.dispose();
  });

  it('DO1: o que não se vê não refaz a malha; andar o bastante, a câmera nova ou a idade refazem', () => {
    const { mapa, g } = cena();
    const grupo = new THREE.Group();
    const pocas = criarPocas(grupo, { orcamentoMs: Infinity });
    const malha = grupo.children[0] as THREE.Mesh;
    let regiao = { x0: 0, z0: 0, x1: 8, z1: 8 };
    /** Um intervalo; a malha se refez? */
    const anda = (prof: number, x = 4): boolean => {
      g.definirAgua({ x, y: 4 }, prof);
      const antes = malha.geometry;
      pocas.atualizar(g, mapa, INTERVALO_POCAS, regiao);
      return malha.geometry !== antes;
    };
    g.definirAgua({ x: 4, y: 4 }, 0.1);
    pocas.atualizar(g, mapa, 0, regiao);
    expect(anda(0.101)).toBe(false);
    expect(anda(0.2)).toBe(true);
    for (let k = 0; k < 60; k++) anda(0.2);
    expect(anda(0.2)).toBe(false);
    regiao = { ...regiao, x1: 7 };
    expect(anda(0.2)).toBe(true);
    // Com a mesma água e a malha nova, só a cheia ou só o relevo já refazem.
    g.aplicarCheia(0.01);
    expect(anda(0.2)).toBe(true);
    expect(anda(0.2)).toBe(false);
    mapa.relevo = { ...mapa.relevo, selos: [] } as unknown as MapaGerado['relevo'];
    g.versao++;
    expect(anda(0.2)).toBe(true);
    // Uma célula seca que enche.
    expect([anda(0.03, 2), anda(0.03, 2)]).toContain(true);
    for (let k = 0; k < 60; k++) anda(0.03, 2);
    // Uma mudança miúda só, e a água para: a malha sai na hora (idade vencida), no meio da relaxação, e o resto dela chega na idade seguinte.
    let ultima = 0;
    g.definirAgua({ x: 2, y: 4 }, 0.0305);
    for (let k = 0; k < 20; k++) {
      const antes = malha.geometry;
      pocas.atualizar(g, mapa, INTERVALO_POCAS, regiao);
      ultima += +(malha.geometry !== antes);
    }
    expect(ultima).toBe(2);
    // Mudança miúda e contínua: no máximo a idade.
    let refez = 0;
    for (let k = 0; k < 20; k++) refez += +anda(0.03 + (k % 2) * 0.0008, 2);
    expect(refez).toBeGreaterThanOrEqual(2);
    expect(refez).toBeLessThanOrEqual(Math.ceil((20 * INTERVALO_POCAS) / IDADE_POCAS));
    pocas.dispose();
  });
});

describe('A7b — trilha da criatura na grama', () => {
  it('a pegada abre a cerda por uma rampa curta (uma passada basta); splat e pisada iguais', () => {
    expect(superficieJson.pisada.pegada).toBe(0.4);
    expect(superficieJson.pisada.raio).toBe(0.4);
    expect(superficieJson.visual.grama.abre).toBe(1.0);
    // A forma do shader (rampa da pegada) está no teste da grama (vegetacao.test).
  });
});
