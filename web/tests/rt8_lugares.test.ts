/**
 * RT8: o TELEPORTE acha colina, barranco e ravina de verdade em qualquer
 * semente, e a raiz à mostra e as plantas respeitam a parede de terra.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planejarFlora } from '../src/sim/flora_plano';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { ALTO_MIN, lugarDoRelevo, type FormaDoRelevo } from '../src/sim/mapa/lugares_relevo';
import { arbustosDoChunk } from '../src/sim/mapa/mancha_contato';
import { encostaSemPlanta } from '../src/sim/mapa/montanha';
import { DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela } from '../src/sim/mapa/preparo';
import { raizesDosBarrancos } from '../src/sim/mapa/raizes_barranco';
import { aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [42, 20261130, 7, 1, 2, 3, 99, 1234];

describe('RT8: os lugares do relevo novo', () => {
  beforeEach(() => { RELEVO_NOVO.ligada = true; });
  afterEach(() => { RELEVO_NOVO.ligada = false; });

  for (const semente of SEMENTES) it(`semente ${semente}: três lugares de cada forma, de pé no seco e com a forma à frente`, () => {
    for (const forma of ['colina', 'barranco', 'ravina'] as FormaDoRelevo[]) {
      const vistos: { x: number; z: number }[] = [];
      for (let k = 0; k < 3; k++) {
        const p = lugarDoRelevo(forma, semente, { x: 0, z: 0 }, vistos);
        expect(p, `${forma} ${k}`).not.toBeNull();
        const { x, z, olhar: [ox, oz], alto } = p!;
        expect(vistos.every((v) => Math.hypot(v.x - x, v.z - z) >= 12)).toBe(true);
        expect(aguaFixaEm(x, z, semente)).toBeNull();
        expect(inclinacaoJogoEm(x, z, semente)).toBeLessThan(25);
        expect(alto).toBeGreaterThanOrEqual(ALTO_MIN[forma]);
        const y = alturaJogoEm(x, z, semente), em = (fx: number, fz: number): number => alturaJogoEm(x + fx, z + fz, semente) - y;
        if (forma === 'ravina') expect(Math.min(em(-oz * 5, ox * 5), em(oz * 5, -ox * 5))).toBeGreaterThanOrEqual(ALTO_MIN.ravina);
        else {
          let sobe = 0;
          for (let d = 1; d <= (forma === 'colina' ? 45 : 11); d += 0.5) sobe = Math.max(sobe, em(ox * d, oz * d));
          expect(sobe).toBeGreaterThanOrEqual(ALTO_MIN[forma]);
        }
        vistos.push(p!);
      }
    }
  });

  it('a raiz pende na quina do barranco, na mata mais que no campo, igual nos dois lados da divisa, e some com a opção', () => {
    let mata = 0, campo = 0;
    for (const semente of SEMENTES.slice(0, 4)) {
      const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
      const p = lugarDoRelevo('barranco', semente, { x: 0, z: 0 })!, x0 = Math.floor(p.x) - 12, z0 = Math.floor(p.z) - 12;
      const pega = (a: number, b: number, naMata: boolean) => raizesDosBarrancos(a, z0, b, z0 + 24, semente, chao, () => naMata);
      const todas = pega(x0, x0 + 24, true);
      expect([...pega(x0, x0 + 9, true), ...pega(x0 + 9, x0 + 24, true)].map((r) => `${r.x},${r.z}`).sort()).toEqual(todas.map((r) => `${r.x},${r.z}`).sort());
      for (const r of todas) {
        const dx = Math.sin(r.giro), dz = Math.cos(r.giro);
        expect(chao(r.x, r.z) - chao(r.x + dx * 1.4, r.z + dz * 1.4)).toBeGreaterThan(0.6);
      }
      mata += todas.length;
      campo += pega(x0, x0 + 24, false).length;
      RELEVO_NOVO.ligada = false;
      expect(pega(x0, x0 + 24, true)).toEqual([]);
      RELEVO_NOVO.ligada = true;
    }
    expect(mata).toBeGreaterThan(campo);
    expect(campo).toBeGreaterThan(0);
  });

  it('na janela pronta há raiz à mostra, e nem planta, nem moita, nem grama na parede', () => {
    const asset = floraDoJogo();
    let raizes = 0, plantas = 0, moitas = 0, fios = 0;
    const naParede: string[] = [];
    for (const semente of [42, 7, 3]) for (const forma of ['barranco', 'ravina'] as const) {
      const p = lugarDoRelevo(forma, semente, { x: 0, z: 0 })!, cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
      const dados = prepararJanela((cx - 2) * 16, (cz - 2) * 16, semente, [], []);
      const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
      const plano = planejarFlora(dados.mapa, dados.vegetacao, asset, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: chao });
      for (const it of plano.itens) {
        if (it.tipo === 'raiz') raizes++;
        if (!['samambaia', 'sub_bosque', 'arbusto'].includes(it.tipo) || it.margem) continue;
        plantas++;
        if (encostaSemPlanta(it.x, it.z, semente, chao)) naParede.push(`${it.tipo} ${semente} ${it.x},${it.z}`);
      }
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const m of arbustosDoChunk(cx + i, cz + j, semente)) {
        moitas++;
        if (encostaSemPlanta(m.x, m.z, semente, (x, z) => alturaProcedural(x, z, semente))) naParede.push(`moita ${semente} ${m.x},${m.z}`);
      }
      const [{ lote }] = gramaDosChunks([[cx, cz]], semente);
      for (let k = 0; k < lote.matrizesTufos.length; k += 16) {
        const x = lote.matrizesTufos[k + 12], z = lote.matrizesTufos[k + 14], g = 0.15;
        // Chunk plantado sozinho: na divisa a encosta dele é medida só por dentro.
        if (Math.min(x - cx * 16, cx * 16 + 16 - x, z - cz * 16, cz * 16 + 16 - z) < g) continue;
        fios++;
        if (Math.hypot(chao(x + g, z) - chao(x - g, z), chao(x, z + g) - chao(x, z - g)) / (2 * g) > 1.7) naParede.push(`fio ${semente} ${x},${z}`);
      }
    }
    expect(naParede).toEqual([]);
    for (const n of [plantas, moitas, fios]) expect(n).toBeGreaterThan(100);
    expect(raizes).toBeGreaterThan(20);
  });

  it('planta de chão não nasce na parede, e nasce na encosta mansa', () => {
    const rampa = (g: number) => (x: number): number => x * g;
    expect(encostaSemPlanta(0, 0, 42, rampa(1.2))).toBe(true);
    expect(encostaSemPlanta(0, 0, 42, rampa(0.6))).toBe(false);
    RELEVO_NOVO.ligada = false;
    expect(encostaSemPlanta(0, 0, 42, rampa(1.2))).toBe(false);
  });
});
