import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import type { ItemFlora } from '../src/sim/flora_plano';
import {
  ABRIGA, MANCHA_CONTATO, MANCHA_PADRAO, PASSO_SOMBRA_MOITA, RAIO_PLANTA,
  abrigoDePlantasEm, abrigoMaisPerto, manchaComSol, moitasDaBeira, plantasDeAbrigo, sombraDasMoitas,
} from '../src/sim/mapa/mancha_contato';
import { BEIRA_COLUNAS, CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR, cartoesDaBeira, COPA_DEITADA_V, type PlantaBeira } from '../src/sim/mapa/beira_plantas';
import { instanciarGrama, prepararCamposGrama } from '../src/sim/grama_lote';
import { pontosDaBeira } from '../src/sim/grama_caixas';
import { raioCopaArbusto, texturaBeira } from '../src/grama_textura';
import { ALFA_BEIRA, FOLGA_SOMBRA_ARBUSTO, atlasDaBeira, criarSistemaGrama } from '../src/grama_view';
import { criarNuvens } from '../src/nuvens';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { CAMADA_SO_SOMBRA, LARGURA_SOMBRA_ARBUSTO, malhaSombraMoitas } from '../src/mancha_contato_view';

/**
 * R14 / R14b / R14c: a mancha de contato (só a dos cogumelos, no padrão A
 * fixo), o abrigo das plantas e a sombra do sol da moita da beira (R23: os cartões dela).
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
  it('sem sol: mais fraca, mais difusa e no pé; com sol, puxada para o lado oposto', () => {
    const semSol = manchaComSol(MANCHA_PADRAO, 0);
    expect(semSol.desvio).toBe(0);
    expect(semSol.forca).toBeLessThan(MANCHA_PADRAO.forca);
    expect(semSol.forca).toBeGreaterThan(0.3);
    expect(semSol.alcance).toBeGreaterThan(MANCHA_PADRAO.alcance);
    expect(manchaComSol(MANCHA_PADRAO, 1).desvio).toBeCloseTo(MANCHA_CONTATO.desvio);
  });
  it('as partes das camadas da grama somam a escuridão inteira', () => {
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
    const m = moitasDaBeira([beira(1, 1, 0.8), beira(2, 2, 3.4), beira(3, 3, 1, 'ciperacea')]);
    expect(m.map((p) => p.especie)).toEqual(['moita_beira', 'moita_beira']);
    expect(m[0].raio).toBeCloseTo(RAIO_PLANTA.moita_beira, 6);
    expect(ABRIGA.moita_beira).toBe(true);
  });
});

describe('R23: a sombra da moita são os cartões dela', () => {
  const chao = (x: number, z: number): number => 0.1 * x - 0.05 * z;
  // Muitas posições: o molho (5 a 7 cartões, giro, flor) sai do hash delas.
  const arbustos = Array.from({ length: 24 }, (_, i) => ({ ...beira(2 + (i % 6) * 2.3, 2 + Math.floor(i / 6) * 3.1, 1), giro: i * 0.7, escala: 0.5 + 0.03 * i }));
  const s = sombraDasMoitas(arbustos, chao)!;

  // A grama finca 2 cm abaixo do chão (`plantarEm`); a sombra, nele.
  it('cada vértice está onde a grama desenha o cartão (matriz do lote × forma do shader)', () => {
    const celulas = Array.from({ length: 16 }, () => 'g'.repeat(16));
    const lote = instanciarGrama(prepararCamposGrama(celulas), superficieJson, { beira: cartoesDaBeira(arbustos), alturaChao: (x, z) => chao(x, z) + 0.02 });
    const pts = new Float64Array(64 * 3);
    const daTela: string[] = [], daSombra: string[] = [];
    const chave = (x: number, y: number, z: number): string => [x, y, z].map((v) => (Math.round(v * 500) / 500 + 0).toFixed(3)).join(' ');
    for (let i = 0; i < lote.beira; i++) {
      const m = lote.matrizesBeira.subarray(i * 16, i * 16 + 16);
      const n = pontosDaBeira(lote.tonsBeira[i * 3], lote.tonsBeira[i * 3 + 2], pts);
      for (let k = 0; k < n; k++) {
        const [x, y, z] = pts.subarray(k * 3, k * 3 + 3);
        daTela.push(chave(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]));
      }
    }
    for (let o = 0; o < s.length; o += PASSO_SOMBRA_MOITA) daSombra.push(chave(s[o], s[o + 1], s[o + 2]));
    expect(daSombra.length).toBe(daTela.length);
    // Arredondar na divisa separa um ou outro ponto: a folga é de 2 %.
    const tela = new Set(daTela);
    expect(daSombra.filter((c) => !tela.has(c)).length).toBeLessThan(daSombra.length * 0.02);
  });

  it('o recorte é o do arbusto no atlas: a coluna dele, vazada na margem e cheia no miolo', () => {
    const t = texturaBeira();
    const colunas = new Set<number>();
    for (let q = 0; q < s.length; q += 4 * PASSO_SOMBRA_MOITA) {
      const us = [0, 1, 2, 3].map((k) => s[q + k * PASSO_SOMBRA_MOITA + 3] * BEIRA_COLUNAS);
      colunas.add(Math.min(...us));
      expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(1, 4);
      // De pé, o desenho vai do pé (0) ao topo (1); deitado, pula o pé.
      const ps = [0, 1, 2, 3].map((k) => [s[q + k * PASSO_SOMBRA_MOITA + 1], s[q + k * PASSO_SOMBRA_MOITA + 4]]);
      const deitado = ps.every(([y]) => Math.abs(y - ps[0][0]) < 0.3);
      expect(ps.map(([, v]) => v)).toEqual(deitado ? [expect.closeTo(COPA_DEITADA_V, 5), expect.closeTo(COPA_DEITADA_V, 5), 1, 1] : [0, 0, 1, 1]);
      if (!deitado) expect(Math.min(ps[2][0], ps[3][0])).toBeGreaterThan(Math.max(ps[0][0], ps[1][0]));
    }
    expect([...colunas].map(Math.round).sort()).toEqual([CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR]);
    const L = t.altura;
    const cheio = (col: number, dentro: (rho: number) => boolean): number => {
      let n = 0, c = 0;
      for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
        if (!dentro(raioCopaArbusto(x, y))) continue;
        n++;
        if (t.dados[(y * t.largura + col * L + x) * 4 + 3] / 255 > ALFA_BEIRA) c++;
      }
      return c / n;
    };
    for (const col of [CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR]) {
      expect(cheio(col, (r) => r < 0.4)).toBeGreaterThan(0.85);
      expect(cheio(col, (r) => r > 0.85 && r < 1.1)).toBeLessThan(0.6);
    }
  });

  it('a malha só de sombra recorta pelo mesmo atlas da tela e fica fora da câmera', () => {
    const m = malhaSombraMoitas(s)!;
    const mat = m.material as THREE.MeshBasicMaterial;
    expect(mat.map).toBe(atlasDaBeira());
    expect(mat.alphaTest).toBe(ALFA_BEIRA);
    expect(m.castShadow).toBe(true);
    expect(m.layers.mask).toBe(1 << CAMADA_SO_SOMBRA);
    const indice = [...m.geometry.index!.array];
    expect(indice.length).toBe((s.length / PASSO_SOMBRA_MOITA / 4) * 6);
    // Dois triângulos por cartão, com a mesma diagonal e só os vértices dele.
    expect(indice.every((v, i) => v === Math.floor(i / 6) * 4 + [0, 1, 2, 0, 2, 3][i % 6])).toBe(true);
    expect(sombraDasMoitas([], () => 0)).toBeUndefined();
    expect(malhaSombraMoitas(undefined)).toBeNull();
  });

  it('só o arbusto lê o mapa mais perto do sol (o painel não se lista com a própria folha)', () => {
    const { beira: mat, tufos } = materiaisDaGrama(criarSistemaGrama({}, superficieJson, criarNuvens()));
    const v = compilar(mat).vertexShader;
    const folga = v.indexOf(`vDirectionalShadowCoord[0].z -= beiraArbusto * ${FOLGA_SOMBRA_ARBUSTO.toFixed(2)}`);
    expect(folga).toBeGreaterThan(v.indexOf('float beiraArbusto = step(5.5, beiraCol)'));
    expect(folga).toBeGreaterThan(v.indexOf('#include <shadowmap_vertex>'));
    expect(FOLGA_SOMBRA_ARBUSTO).toBeGreaterThan(0.2);
    expect(compilar(tufos).vertexShader).not.toContain('vDirectionalShadowCoord[0].z -=');
  });
});
