import { describe, expect, it } from 'vitest';
import type { ItemFlora } from '../src/sim/flora_plano';
import {
  ABRIGA, MANCHA_CONTATO, MANCHA_PADRAO, RAIO_PLANTA, SOMBRA_MOITA, TRIANGULOS_SOMBRA_MOITA,
  abrigoDePlantasEm, abrigoMaisPerto, escuroDoCampo, escuroNaAltura, manchaComSol, moitasDaBeira,
  pesoDaCamada, plantasDeAbrigo, sombraDasMoitas,
} from '../src/sim/mapa/mancha_contato';
import type { PlantaBeira } from '../src/sim/mapa/beira_plantas';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { LARGURA_SOMBRA_ARBUSTO } from '../src/mancha_contato_view';

/**
 * R14 / R14b / R14c: a mancha de contato (só a dos cogumelos, no padrão A
 * fixo), o abrigo das plantas e a casca da sombra do sol da moita da beira.
 */

const item = (malha: string, x: number, z: number, sombra: boolean, tipo: ItemFlora['tipo'] = 'arbusto'): ItemFlora => ({
  tipo, malha, x, y: 0, z, giro: 0, escala: [1, 1, 1], cor: 1, sombra,
});
const beira = (x: number, z: number, longe: number, tipo: PlantaBeira['tipo'] = 'arbusto'): PlantaBeira => ({
  tipo, x, z, escala: 1, giro: 0, naAgua: false, nivel: Number.NaN, longe,
});

describe('R14c: sem mancha nas plantas e nos bichos; o aprovado fica fixo', () => {
  it('a mancha que resta (cogumelos) é a A, sem botão; a sombra NOVA do arbusto fica', () => {
    expect(MANCHA_PADRAO).toEqual({ forca: 0.6, alcance: 0.9 });
    expect(LARGURA_SOMBRA_ARBUSTO).toBeCloseTo(1.3, 6);
    for (const b of ['testeManchaContato', 'testeSombraArbusto', 'testeEsmaecerSombra', 'testeRastroAgua']) {
      expect(TESTES_LIGA_DESLIGA.find((t) => t.botao === b)).toBeUndefined();
    }
  });
});

describe('R14: a conta da mancha (a do disco do cogumelo)', () => {
  it('na borda a escuridão é a força; some no alcance', () => {
    expect(escuroDoCampo(0, MANCHA_PADRAO.alcance)).toBe(1);
    expect(escuroDoCampo(MANCHA_PADRAO.alcance, MANCHA_PADRAO.alcance)).toBe(0);
    expect(escuroDoCampo(Infinity, 1)).toBe(0);
  });
  it('sem sol: mais fraca, mais difusa e no pé; com sol, puxada para o lado oposto', () => {
    const semSol = manchaComSol(MANCHA_PADRAO, 0);
    expect(semSol.desvio).toBe(0);
    expect(semSol.forca).toBeLessThan(MANCHA_PADRAO.forca);
    expect(semSol.forca).toBeGreaterThan(0.3);
    expect(semSol.alcance).toBeGreaterThan(MANCHA_PADRAO.alcance);
    expect(manchaComSol(MANCHA_PADRAO, 1).desvio).toBeCloseTo(MANCHA_CONTATO.desvio);
  });
  it('a grama escurece a partir da base; a camada de cima é oca debaixo do pé', () => {
    const e = 0.6;
    const [c0, c1, c2] = MANCHA_CONTATO.camadas;
    expect(escuroNaAltura(e, 0)).toBeCloseTo(e, 6);
    expect(escuroNaAltura(e, (c0 + c1) / 2)).toBeGreaterThan(escuroNaAltura(e, (c1 + c2) / 2));
    expect(escuroNaAltura(e, c2 + 0.05)).toBe(0);
    expect(pesoDaCamada(2, -1)).toBe(0);
    expect(MANCHA_CONTATO.pesos.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
});

describe('R14: o abrigo vem da planta', () => {
  it('a moita (mirtilo) e o arbusto abrigam; o morango e a cenoura não', () => {
    const plantas = plantasDeAbrigo([
      item('F2_Mirtilo_0', 0, 0, false),
      item('F2_Amora_0', 10, 0, true),
      item('Sub_bosque_0', 20, 0, true, 'sub_bosque'),
      item('F2_Morango_0', 30, 0, false),
      item('F2_Cenoura_0', 40, 0, false),
    ]);
    expect(plantas.map((p) => p.especie)).toEqual(['mirtilo', 'amora', 'sub_bosque']);
    expect(abrigoDePlantasEm(plantas, 0, 0)).toBe(1);
    expect(abrigoDePlantasEm(plantas, 10.8, 0)).toBe(1);
    expect(abrigoDePlantasEm(plantas, 30, 0)).toBe(0);
    expect(abrigoDePlantasEm(plantas, 0.2, 0)).toBeGreaterThanOrEqual(0.5);
    expect(abrigoMaisPerto(plantas, 8, 1, 30)?.especie).toBe('amora');
    expect(abrigoMaisPerto(plantas, 50, 0, 5)).toBeNull();
  });
});

describe('R14b: a moita da beira — abrigo e só a sombra do sol', () => {
  it('as moitas da beira são o arbusto do R6 e abrigam', () => {
    const m = moitasDaBeira([beira(1, 1, 0.8), beira(2, 2, 3.4), beira(3, 3, 1, 'ciperacea'), beira(40, 1, 1)], 0, 0, 32, 32);
    expect(m.map((p) => p.especie)).toEqual(['moita_beira', 'moita_beira']);
    expect(m[0].raio).toBeCloseTo(RAIO_PLANTA.moita_beira, 6);
    expect(ABRIGA.moita_beira).toBe(true);
  });

  it('a casca da sombra: um domo por moita, mais larga que a moita, na altura dela', () => {
    const m = moitasDaBeira([beira(5, 5, 1), beira(9, 5, 1)], 0, 0, 32, 32);
    const s = sombraDasMoitas(m, () => 2)!;
    expect(s.length).toBe(2 * TRIANGULOS_SOMBRA_MOITA * 9);
    let rMax = 0, yMax = 0;
    for (let i = 0; i < s.length / 2; i += 3) {
      rMax = Math.max(rMax, Math.hypot(s[i] - 5, s[i + 2] - 5));
      yMax = Math.max(yMax, s[i + 1]);
    }
    expect(rMax).toBeGreaterThan(m[0].raio * 1.1);
    expect(yMax).toBeCloseTo(2 + SOMBRA_MOITA.altura, 6);
    expect(sombraDasMoitas([], () => 0)).toBeUndefined();
  });
});
