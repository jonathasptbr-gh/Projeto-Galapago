import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import calendarioJson from '../../dados/calendario.json';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { VIRADA_FRACAO_ANO } from '../src/sim/folhagem';
import { fracaoDoAno } from '../src/sim/frutos';
import { Superficie } from '../src/sim/superficie';
import { Tempo, misturaDeEstacao, pesoDaVirada, type CalendarioConfig } from '../src/sim/tempo';
import { alvoDaVirada, rotuloVirada } from '../src/testes_versao';

// AC10: grama e chão viram de estação aos poucos, na MESMA rampa de
// `dias_de_virada` da temperatura e das copas (`sim/folhagem.paletaDoAno`).
const CAL = calendarioJson as unknown as CalendarioConfig;
const DIA = 86400;
const estadoEm = (dias: number) => new Tempo(CAL, { segundos: dias * DIA }).estado();
const pos = (dias: number): number => estadoEm(dias).posicaoEstacao;

describe('AC10 — virada suave da grama e do chão', () => {
  it('a posição é a estação depois da rampa e anda sem degrau na virada', () => {
    const n = estadoEm(0).diasDaEstacao;
    expect(pos(n + 20)).toBe(1);
    expect(pos(2 * n + 20)).toBe(2);
    expect(pos(n)).toBeCloseTo(0, 6);
    expect(pos(n + 3.5)).toBeCloseTo(0.5, 6);
    expect(pos(n + 7)).toBeCloseTo(1, 6);
    // Contínua (passo de 1 h, em todas as quatro viradas, inclusive inverno → primavera do ano seguinte).
    for (let est = 1; est <= 4; est++) {
      let anterior = pos(est * n - 1);
      for (let h = -24; h <= 8 * 24; h++) {
        const p = pos(est * n + h / 24);
        // Inverno → primavera: a posição volta de 3 para −1 (a mesma estação na roda).
        const d = misturaDeEstacao(p, 4), a = misturaDeEstacao(anterior, 4);
        const rodaP = d.de + d.t, rodaA = a.de + a.t;
        const passo = Math.min(Math.abs(rodaP - rodaA), 4 - Math.abs(rodaP - rodaA));
        expect(passo).toBeLessThan(0.02);
        anterior = p;
      }
    }
  });

  it('está na mesma fase da flora (mesmo relógio, mesma curva)', () => {
    const n = estadoEm(0).diasDaEstacao;
    for (let dias = 0; dias < 4 * n; dias += 0.25) {
      const e = estadoEm(dias);
      const f = fracaoDoAno(e);
      const est = Math.min(3, Math.floor(f * 4));
      const pesoFlora = pesoDaVirada(f - est / 4, VIRADA_FRACAO_ANO);
      expect(est).toBe(e.estacao);
      expect(e.posicaoEstacao - (e.estacao - 1)).toBeCloseTo(pesoFlora, 9);
    }
  });

  it('a mistura dá a vizinha certa, também do inverno para a primavera', () => {
    expect(misturaDeEstacao(2, 4)).toEqual({ de: 2, para: 2, t: 0, atual: 2 });
    const m = misturaDeEstacao(1.25, 4);
    expect([m.de, m.para, m.atual]).toEqual([1, 2, 2]);
    expect(m.t).toBeCloseTo(0.25);
    const w = misturaDeEstacao(-0.5, 4);
    expect([w.de, w.para, w.atual]).toEqual([3, 0, 0]);
    expect(w.t).toBeCloseTo(0.5);
    expect(misturaDeEstacao(Number.NaN, 4)).toEqual({ de: 0, para: 0, t: 0, atual: 0 });
  });

  it('o chão mistura a tinta pelo uniform, sem salto', () => {
    const chao = criarChao(new THREE.MeshLambertMaterial({ vertexColors: true }), superficieJson);
    const s = new Superficie({ ...superficieJson, origem: { x0: 0, z0: 0 } } as never, {
      largura: 4, altura: 3, celulas: ['....', '....', '....'],
    });
    const tintas = superficieJson.visual.tinta.estacoes;
    chao.atualizar(s, null, 1.5);
    const meio = (chao.uniforms.uTinta.value as THREE.Vector3).toArray();
    for (let c = 0; c < 3; c++) expect(meio[c]).toBeCloseTo((tintas[1][c] + tintas[2][c]) / 2, 2);
    // Inverno → primavera: −0,5 é meio a meio entre a 3 e a 0.
    chao.atualizar(s, null, -0.5);
    const ano = (chao.uniforms.uTinta.value as THREE.Vector3).toArray();
    for (let c = 0; c < 3; c++) expect(ano[c]).toBeCloseTo((tintas[3][c] + tintas[0][c]) / 2, 2);
  });

  it('o botão VIRADA DA ESTAÇÃO pula ao meio da próxima virada', () => {
    const t = new Tempo(CAL, { segundos: 20 * DIA });
    expect(t.estado().estacao).toBe(0);
    t.pularPara(alvoDaVirada(t.estado().estacao, t.mesesPorAno));
    expect(t.estado().estacao).toBe(1);
    expect(t.estado().posicaoEstacao).toBeCloseTo(0.5, 6);
    // Do inverno, volta à primavera.
    t.pularPara(alvoDaVirada(3, 4));
    expect(t.estado().estacao).toBe(0);
    expect(t.estado().posicaoEstacao).toBeCloseTo(-0.5, 6);
    expect(rotuloVirada('Verão')).toBe('VIRADA DA ESTAÇÃO: MEIO → VERÃO');
  });
});
