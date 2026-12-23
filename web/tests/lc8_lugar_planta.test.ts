/**
 * LC8: o lugar escolhe a planta do chão (`sim/mapa/lugar_planta`). Provado em
 * várias sementes: ao sol seco não há samambaia nem folha larga, a planta de
 * sol não entra na mata, e a troca não muda a quantidade, a comida nem o abrigo.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import registro from '../../dados/flora_especies.json';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { floraDoJogo } from './apoio/flora';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { ESPECIES_F2 } from '../src/sim/flora_f2';
import { ABRIGA, especieDoItem, plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { certaDali, lugarEm, quantoServe, trocaDoLugar, type LugarDaPlanta } from '../src/sim/mapa/lugar_planta';

/** Com `sem.troca`, o plano sai como antes da regra: a referência da contagem. */
const sem = vi.hoisted(() => ({ troca: false }));
vi.mock('../src/sim/mapa/lugar_planta', async (original) => {
  const m = await original<typeof import('../src/sim/mapa/lugar_planta')>();
  return { ...m, trocaDoLugar: (...a: Parameters<typeof m.trocaDoLugar>) => (sem.troca ? null : m.trocaDoLugar(...a)) };
});

const RESUMO = resumoDaFlora(floraDoJogo());
const JANELAS = [...JANELAS_4_SEMENTES, [2026, 304, 96], [555, -208, 400]] as const;
const campo: LugarDaPlanta = { bioma: 'planicie', sombra: 0, umido: 0.25, alto: 0 };
const mata: LugarDaPlanta = { bioma: 'floresta', sombra: 1, umido: 0.5, alto: 0 };
const brejo: LugarDaPlanta = { bioma: 'pantano', sombra: 0, umido: 1, alto: 0 };
const serra: LugarDaPlanta = { bioma: 'montanha', sombra: 0, umido: 0.3, alto: 1 };

describe('LC8: o lugar que cada planta aceita', () => {
  it('toda planta do chão está na tabela, e serve a algum bioma do nicho dela', () => {
    const tabela = Object.keys(registro.lugares).sort();
    expect(tabela).toEqual(['samambaia', 'sub_bosque', ...ESPECIES_F2.map((e) => e.chave)].sort());
    const lugares = [campo, mata, brejo, serra, { ...campo, bioma: 'margem', umido: 0.8 }];
    for (const e of ESPECIES_F2) for (const b of Object.keys(e.nicho)) {
      expect(quantoServe(e.chave, lugares.find((l) => l.bioma === b)!), `${e.chave} em ${b}`).toBeGreaterThan(0.5);
    }
  });

  it('sombra, umidade e altura: cada uma tira a planta errada', () => {
    for (const p of ['samambaia', 'sub_bosque']) {
      expect(quantoServe(p, campo), p).toBe(0);
      expect(quantoServe(p, mata), p).toBe(1);
      expect(quantoServe(p, brejo), p).toBe(1);
      expect(quantoServe(p, serra), p).toBe(0);
    }
    for (const p of ['cenoura', 'rosa_mosqueta']) {
      expect(quantoServe(p, mata), p).toBe(0);
      expect(quantoServe(p, campo), p).toBe(1);
    }
    expect(quantoServe('morango', brejo)).toBe(0);
    expect(quantoServe('mirtilo', serra)).toBe(1);
    expect(quantoServe('azevinho', serra)).toBe(0);
  });

  it.each(JANELAS.map(([s]) => s))('semente %i: a que entra serve ali e, se a que saiu escondia, esconde também', (s) => {
    for (let i = 0; i < 60; i++) {
      const e = certaDali(i * 13, i * 7 - 900, campo, s, true)!;
      expect(ABRIGA[e.chave]).toBe(true);
      expect(quantoServe(e.chave, campo)).toBeGreaterThanOrEqual(0.5);
      expect(trocaDoLugar('samambaia', 0.8, i * 13, i * 7 - 900, campo, s)!.especie.chave).toBe(e.chave);
      expect(trocaDoLugar('samambaia', 0.8, i * 13, i * 7 - 900, mata, s)).toBeNull();
    }
  });
});

describe('LC8: no mundo', () => {
  afterEach(() => { MONTANHA.ligada = false; });

  it.each(JANELAS)('semente %i (%i, %i): nenhuma planta de sombra ao sol seco nem de sol na mata fechada', (s, x, z) => conferir(s, x, z));

  it.each([42, 7])('semente %i, no pé da montanha ligada: a mesma regra', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), g = (v: number) => Math.round(v / 16) * 16;
    conferir(s, g(m.x + 176), g(m.z), 40);
  });

  function conferir(s: number, x: number, z: number, minimo = 200): void {
    const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
    const plano = () => planejarFlora(mapa, veg, RESUMO, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (a, b) => alturaJogoEm(a, b, s), fatorChaoMata: 2 });
    sem.troca = true;
    const antes = plano();
    sem.troca = false;
    const p = plano();
    let vistas = 0;
    for (const it of p.itens) {
      const especie = especieDoItem(it);
      if (!especie || it.margem) continue;
      const wx = Math.floor(it.x), wz = Math.floor(it.z), bioma = mapa.biomas![wz - mapa.origem[1]][wx - mapa.origem[0]];
      const l = lugarEm(wx + 0.5, wz + 0.5, bioma, s);
      vistas++;
      expect(quantoServe(especie, l), `${especie} em ${bioma}, sombra ${l.sombra.toFixed(2)}`).toBeGreaterThan(0);
    }
    expect(vistas).toBeGreaterThan(minimo);
    // Cada uma que saiu deu lugar a uma, no mesmo ponto; comida e abrigo não caem.
    const pontos = (q: typeof p) => q.itens.map((it) => `${it.x}|${it.z}`).sort();
    expect(pontos(p)).toEqual(pontos(antes));
    expect(plantasDeAbrigo(p.itens).length).toBeGreaterThanOrEqual(plantasDeAbrigo(antes.itens).length);
    const area = (q: typeof p) => plantasDeAbrigo(q.itens).reduce((n, a) => n + a.raio ** 2, 0);
    expect(area(p)).toBeGreaterThan(0.95 * area(antes));
    expect(p.frutos.length).toBeGreaterThan(0.99 * antes.frutos.length);
    const tri = (q: typeof p) => q.itens.reduce((n, it) => n + (RESUMO.meshes[it.malha]?.tri ?? 0), 0);
    expect(tri(p)).toBeLessThanOrEqual(tri(antes) * 1.01);
  }
});
