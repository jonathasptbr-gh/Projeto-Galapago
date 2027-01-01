import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import type { ItemFlora } from '../src/sim/flora_plano';
import {
  ABRIGA, MANCHA_CONTATO, MANCHA_PADRAO, PASSO_SOMBRA_MOITA, RAIO_PLANTA,
  TUFOS_NA_SOMBRA, abrigoDePlantasEm, manchaComSol, moitasDaBeira, plantasDeAbrigo, sombraDasMoitas,
} from '../src/sim/mapa/mancha_contato';
import { BEIRA_COLUNAS, CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR, cartoesDaBeira, ladoDoTufo, tufosDoCartao, type PlantaBeira } from '../src/sim/mapa/beira_plantas';
import { raioCopaArbusto, texturaBeira } from '../src/grama_textura';
import { ALFA_BEIRA } from '../src/grama_textura';
import { FOLGA_SOMBRA_ARBUSTO, atlasDaBeira, criarSistemaGrama } from '../src/grama_view';
import { criarNuvens } from '../src/nuvens';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';
import { CAMADA_SO_SOMBRA, LARGURA_SOMBRA_ARBUSTO, malhaSombraMoitas } from '../src/mancha_contato_view';

/**
 * R14 / R14b / R14c: a mancha de contato (só a dos cogumelos, no padrão A
 * fixo), o abrigo das plantas e a sombra do sol da moita da beira (os tufos dela).
 */

const item = (malha: string, x: number, z: number, sombra: boolean, tipo: ItemFlora['tipo'] = 'arbusto'): ItemFlora => ({
  tipo, malha, x, y: 0, z, giro: 0, escala: [1, 1, 1], cor: 1, sombra,
});
const beira = (x: number, z: number, longe: number, tipo: PlantaBeira['tipo'] = 'arbusto'): PlantaBeira => ({
  tipo, x, z, escala: 1, giro: 0, naAgua: false, nivel: Number.NaN, longe,
});

describe('sem mancha nas plantas e nos bichos; o aprovado fica fixo', () => {
  it('a mancha que resta (cogumelos) é a A; a sombra NOVA do arbusto fica', () => {
    expect(MANCHA_PADRAO).toEqual({ forca: 0.6, alcance: 0.9 });
    expect(LARGURA_SOMBRA_ARBUSTO).toBeCloseTo(1.3, 6);
  });
});

describe('a conta da mancha (a do disco do cogumelo)', () => {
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

describe('o abrigo vem da planta', () => {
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
  });
});

describe('a moita da beira — abrigo e só a sombra do sol', () => {
  it('as moitas da beira são o arbusto que abriga', () => {
    const m = moitasDaBeira([beira(1, 1, 0.8), beira(2, 2, 3.4), beira(3, 3, 1, 'ciperacea')]);
    expect(m.map((p) => p.especie)).toEqual(['moita_beira', 'moita_beira']);
    expect(m[0].raio).toBeCloseTo(RAIO_PLANTA.moita_beira, 6);
    expect(ABRIGA.moita_beira).toBe(true);
  });
});

describe('a sombra da moita são os tufos dela', () => {
  const chao = (x: number, z: number): number => 0.1 * x - 0.05 * z;
  // Muitas posições: o domo (rumos, alturas, flor) sai do hash delas.
  const arbustos = Array.from({ length: 24 }, (_, i) => ({ ...beira(2 + (i % 6) * 2.3, 2 + Math.floor(i / 6) * 3.1, 1), giro: i * 0.7, escala: 0.5 + 0.03 * i }));
  const s = sombraDasMoitas(arbustos, chao)!;

  /** Os quadros da sombra, por moita: o centro, o lado e a altura de cada um. */
  const quadros = Array.from({ length: s.length / (4 * PASSO_SOMBRA_MOITA) }, (_, q) => {
    const v = [0, 1, 2, 3].map((k) => [...s.slice((q * 4 + k) * PASSO_SOMBRA_MOITA, (q * 4 + k) * PASSO_SOMBRA_MOITA + 3)]);
    return { x: (v[0][0] + v[2][0]) / 2, z: (v[0][2] + v[2][2]) / 2, ys: v.map((p) => p[1]), lado: Math.hypot(v[1][0] - v[0][0], v[1][2] - v[0][2]) };
  });

  it('cada quadro está deitado no centro de um tufo da tela, do tamanho dele: os do pé, os do meio e o mais alto', () => {
    expect(quadros.length).toBe(arbustos.length * TUFOS_NA_SOMBRA);
    arbustos.forEach((p, i) => {
      const daTela = cartoesDaBeira([p]).flatMap((c) => tufosDoCartao(c).map((t) => ({ ...t, lado: ladoDoTufo(c.largura, t.altura) })));
      const dela = quadros.slice(i * TUFOS_NA_SOMBRA, (i + 1) * TUFOS_NA_SOMBRA).map((q) => {
        const t = daTela.find((d) => Math.hypot(d.x - q.x, d.z - q.z) < 1e-4)!;
        expect(t).toBeDefined();
        expect(q.lado).toBeCloseTo(t.lado, 4);
        for (const y of q.ys) expect(y).toBeCloseTo(chao(t.x, t.z) + t.altura, 4);
        return t;
      });
      expect(new Set(dela).size).toBe(TUFOS_NA_SOMBRA);
      expect(Math.max(...dela.map((t) => t.altura))).toBe(Math.max(...daTela.map((t) => t.altura)));
    });
  });

  it('os tufos que ficam de fora não fazem falta: a mancha cobre a de todos, do sol alto ao da tarde', () => {
    for (const [elevacao, piso] of [[70, 0.97], [45, 0.92], [25, 0.8]]) {
      const anda = 1 / Math.tan((elevacao * Math.PI) / 180);
      let cheia = 0, coberta = 0;
      arbustos.forEach((p, i) => {
        const mancha = (t: { x: number; z: number }, altura: number, lado: number) => ({ x: t.x - p.x + Math.cos(i) * anda * altura, z: t.z - p.z + Math.sin(i) * anda * altura, r: lado / 2 });
        const todos = cartoesDaBeira([p]).flatMap((c) => tufosDoCartao(c).map((t) => mancha(t, t.altura, ladoDoTufo(c.largura, t.altura))));
        const dela = quadros.slice(i * TUFOS_NA_SOMBRA, (i + 1) * TUFOS_NA_SOMBRA).map((q) => mancha(q, q.ys[0] - chao(q.x, q.z), q.lado));
        const cai = (l: typeof todos, x: number, z: number): boolean => l.some((m) => Math.hypot(m.x - x, m.z - z) < m.r);
        for (let x = -3; x < 3; x += 0.06) for (let z = -3; z < 3; z += 0.06) if (cai(todos, x, z)) { cheia++; if (cai(dela, x, z)) coberta++; }
      });
      expect(coberta / cheia, `sol a ${elevacao}°`).toBeGreaterThan(piso);
    }
  });

  it('o recorte é o do arbusto no atlas: a coluna dele, vazada na margem e cheia no miolo', () => {
    const t = texturaBeira();
    const colunas = new Set<number>();
    for (let q = 0; q < s.length; q += 4 * PASSO_SOMBRA_MOITA) {
      const us = [0, 1, 2, 3].map((k) => s[q + k * PASSO_SOMBRA_MOITA + 3] * BEIRA_COLUNAS);
      colunas.add(Math.min(...us));
      expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(1, 4);
      expect([0, 1, 2, 3].map((k) => s[q + k * PASSO_SOMBRA_MOITA + 4])).toEqual([0, 0, 1, 1]);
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
      expect(cheio(col, (r) => r > 0.85 && r < 1.1)).toBeLessThan(0.4);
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
    // Dois triângulos por tufo, com a mesma diagonal e só os vértices dele.
    expect(indice.every((v, i) => v === Math.floor(i / 6) * 4 + [0, 1, 2, 0, 2, 3][i % 6])).toBe(true);
    expect(sombraDasMoitas([], () => 0)).toBeUndefined();
    expect(malhaSombraMoitas(undefined)).toBeNull();
  });

  it('só o arbusto lê o mapa mais perto do sol (o tufo não se corta na própria sombra)', () => {
    const { beira: mat, tufos } = materiaisDaGrama(criarSistemaGrama({}, superficieJson, criarNuvens()));
    const v = compilar(mat).vertexShader;
    const folga = v.indexOf(`vDirectionalShadowCoord[0].z -= beiraArbusto * ${FOLGA_SOMBRA_ARBUSTO.toFixed(2)}`);
    expect(folga).toBeGreaterThan(v.indexOf('float beiraArbusto = step(5.5, beiraCol)'));
    expect(folga).toBeGreaterThan(v.indexOf('#include <shadowmap_vertex>'));
    expect(FOLGA_SOMBRA_ARBUSTO).toBeGreaterThan(0.2);
    expect(compilar(tufos).vertexShader).not.toContain('vDirectionalShadowCoord[0].z -=');
  });
});
