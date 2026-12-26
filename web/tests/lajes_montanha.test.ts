import { describe, expect, it } from 'vitest';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { gramaDoChunk, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';
import { janelaComVegetacao } from './apoio/janelas_flora';
import { alturaJogoEm, campoDoJogo } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunksDoSelo } from '../src/sim/mapa/edicao_relevo';
import { buffersDasPedras, chunksDasLajes, lajesDoChunk } from '../src/sim/mapa/chao_pedras';
import { pedrasDoChunk } from './apoio/de_uma_vez';

import { alturaDaLajeEm, entregarLajes, lajeSob, sobreALaje, versaoDasLajes, type Laje } from '../src/sim/mapa/lajes_montanha';
import { bancadasNaArea } from '../src/sim/mapa/bancadas_serra';
import { lugarDeSerra } from './apoio/lugar_de_serra';
import { malhaDasLajes } from '../src/sim/mapa/laje_malha';

const SEMENTES = [42, 7, 3];
const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
/** A régua dos testes: o ponto está dentro do contorno desenhado? (pela soma dos ângulos, sem usar `sobreALaje`) */
const noContorno = (l: Laje, x: number, z: number): boolean => {
  let volta = 0;
  for (let i = 0; i < l.borda.length; i += 2) {
    const j = (i + 2) % l.borda.length, ax = l.borda[i] - x, az = l.borda[i + 1] - z, bx = l.borda[j] - x, bz = l.borda[j + 1] - z;
    volta += Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  }
  return Math.abs(volta) > Math.PI;
};
/** Os blocos de um quadrado de 32 u de serra. */
const daSerra = (s: number): Laje[] => { const [x, z] = lugarDeSerra(s); return bancadasNaArea(x, z, x + 32, z + 32, s); };

describe('os blocos assentados no chão', () => {
  it.each(SEMENTES)('semente %i: quem pisa em qualquer ponto do desenho da laje está sobre ela, e fora dele não', (s) => {
    const lajes = daSerra(s);
    let em = 0;
    for (const l of lajes) for (let k = 0; k < 120; k++) {
      const a = k * 2.399963, r = l.raio * Math.sqrt((k + 0.5) / 120) * 1.05, x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r, dentro = noContorno(l, x, z);
      if (dentro) em++;
      expect(sobreALaje(l, x, z)).toBe(dentro);
      if (sobreALaje(l, x, z, -0.1)) expect(dentro).toBe(true);
      if (dentro) expect(sobreALaje(l, x, z, 0.1)).toBe(true);
    }
    expect(em).toBeGreaterThan(2000);
  });

  it('nenhuma laje que a cratera tira fica num chunk que não se refaz', () => {
    const [x0, z0] = lugarDeSerra(42);
    let alem = 0;
    for (let k = 0; k < 60; k++) {
      const e = { x: x0 + 16 + 24 * Math.cos(k * 2.4) * Math.sqrt(k / 60), z: z0 + 16 + 24 * Math.sin(k * 2.4) * Math.sqrt(k / 60), raio: 3, altura: -1 };
      const doSelo = new Set(chunksDoSelo(e).map(String)), refeitos = new Set([...doSelo, ...chunksDasLajes(e, 42).map(String)]);
      const cx = Math.floor(e.x / TAMANHO_CHUNK), cz = Math.floor(e.z / TAMANHO_CHUNK);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const c: [number, number] = [cx + i, cz + j];
        if (lajesDoChunk(...c, 42).length === lajesDoChunk(...c, 42, [e]).length) continue;
        expect(refeitos.has(String(c)), String(c)).toBe(true);
        if (!doSelo.has(String(c))) alem++;
      }
    }
    expect(alem).toBeGreaterThan(5);
  });

  it('são as mesmas em qualquer chunk e ordem, e a que uma cratera alcança sai', () => {
    const [x0, z0] = lugarDeSerra(42), cx = x0 / TAMANHO_CHUNK, cz = z0 / TAMANHO_CHUNK, daqui = lajesDoChunk(cx, cz, 42), ali = lajesDoChunk(cx + 1, cz, 42);
    const comuns = daqui.filter((l) => l.x + l.raio > (cx + 1) * TAMANHO_CHUNK);
    expect(comuns.length).toBeGreaterThan(0);
    for (const l of comuns) expect(ali).toContainEqual(l);
    const cratera = { x: daqui[0].x, z: daqui[0].z, raio: 3, altura: -1 };
    const depois = lajesDoChunk(cx, cz, 42, [cratera]);
    expect(depois.length).toBeLessThan(daqui.length);
    expect(depois.some((l) => sobreALaje(l, cratera.x, cratera.z))).toBe(false);
  });

  it('o cascalho fica nas frestas: nenhum cartão no meio de uma laje, e o lote leva a malha sem cópia', () => {
    const [x0, z0] = lugarDeSerra(42);
    let cartoes = 0;
    for (const [cx, cz] of [0, 1].flatMap((i) => [0, 1].map((j) => [x0 / TAMANHO_CHUNK + i, z0 / TAMANHO_CHUNK + j]))) {
      const campo = campoDoJogo(cx * TAMANHO_CHUNK - 8, cz * TAMANHO_CHUNK - 8, 32, 32, 42), lajes = lajesDoChunk(cx, cz, 42), lote = pedrasDoChunk(cx, cz, 42, campo, [], undefined, lajes)!;
      for (let i = 0; i < lote.matrizesCartoes.length; i += 16, cartoes++) expect(lajes.some((l) => sobreALaje(l, lote.matrizesCartoes[i + 12], lote.matrizesCartoes[i + 14], -0.11))).toBe(false);
      expect(buffersDasPedras(lote)).toContain(lote.lajes!.posicoes.buffer);
      expect(lote.lajes!.lajes.length).toBeGreaterThan(0);
      expect(lote.lajes!.lajes.every((l) => Math.floor(l.x / TAMANHO_CHUNK) === cx && Math.floor(l.z / TAMANHO_CHUNK) === cz)).toBe(true);
    }
    expect(cartoes).toBeGreaterThan(0);
  });

  it('nenhuma planta, tronco nem tufo de grama nasce no meio de uma laje', () => {
    const s = 7, [sx, sz] = lugarDeSerra(s), ox = sx - 16, oz = sz - 16;
    const { mapa, veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO), lajes = bancadasNaArea(ox, oz, ox + 80, oz + 80, s);
    expect(lajes.length).toBeGreaterThan(60);
    const plantas = planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chaoDe(s) }).itens
      .filter((i) => ['arbusto', 'urze', 'samambaia', 'sub_bosque', 'tronco_caido', 'galho'].includes(i.tipo));
    expect(plantas.length).toBeGreaterThan(20);
    expect(plantas.filter((i) => lajes.some((l) => sobreALaje(l, i.x, i.z))).map((i) => i.malha)).toEqual([]);
    const lote = gramaDoChunk(ox / 16 + 2, oz / 16 + 2, s);
    for (let i = 0; i < lote.cartoes; i++) expect(lajes.some((l) => sobreALaje(l, lote.matrizesCartoes[i * 16 + 12], lote.matrizesCartoes[i * 16 + 14], -0.01))).toBe(false);
  });

  it('nenhuma folha solta nasce por dentro de uma laje', () => {
    const s = 7, [sx, sz] = lugarDeSerra(s), flora = { vegetacao: { arvores: [], pois: [] }, densidadeSub: 0, densidadeArvores: DENSIDADE_ARVORES_JOGO };
    let folhas = 0;
    for (let k = 0; k < 60 && folhas < 40; k++) {
      const a = k * 2.4, d = 4 * k, cx = Math.floor((sx + d * Math.cos(a)) / TAMANHO_CHUNK), cz = Math.floor((sz + d * Math.sin(a)) / TAMANHO_CHUNK), lajes = lajesDoChunk(cx, cz, s);
      if (!lajes.length) continue;
      const lote = gramaDosChunks([[cx, cz]], s, undefined, undefined, undefined, flora)[0].lote.folhas;
      for (let i = 0; lote && i < lote.matrizes.length; i += 16, folhas++) expect(lajes.some((l) => sobreALaje(l, lote.matrizes[i + 12], lote.matrizes[i + 14], -0.02))).toBe(false);
    }
    expect(folhas).toBeGreaterThanOrEqual(40);
  });

  it('a malha é fechada para fora: toda face olha para longe do miolo da laje', () => {
    const lajes = daSerra(7);
    let tri = 0;
    for (const l of lajes) {
      const g = malhaDasLajes([l], 0, 0), P = (i: number): number[] => [...g.posicoes.subarray(i * 3, i * 3 + 3)];
      const f = Math.hypot(1, l.a, l.b), miolo = [l.x + (0.15 * l.a) / f, l.a * l.x + l.b * l.z + l.c - 0.15 / f, l.z + (0.15 * l.b) / f];
      const ehTufo = (k: number): boolean => k >= 0 && g.indices[k] === g.indices[k + 4] && g.indices[k + 1] === g.indices[k + 3] && g.indices[k + 2] === g.indices[k + 5];
      for (let k = 0; k < g.indices.length; k += 3) {
        // O capim da junta tem os dois lados.
        if (ehTufo(k) || ehTufo(k - 3)) continue;
        const [a, b, c] = [P(g.indices[k]), P(g.indices[k + 1]), P(g.indices[k + 2])];
        const u = b.map((q, i) => q - a[i]), v = c.map((q, i) => q - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const area2 = Math.hypot(...n);
        if (area2 < 1e-3) continue;
        const nv = [...g.normais.subarray(g.indices[k] * 4, g.indices[k] * 4 + 3)];
        expect((n[0] * nv[0] + n[1] * nv[1] + n[2] * nv[2]) / area2 / 127).toBeGreaterThan(0.2);
        // Na lasca que falta, a face olha de viés para o miolo: basta a maioria.
        if (n[0] * (a[0] - miolo[0]) + n[1] * (a[1] - miolo[1]) + n[2] * (a[2] - miolo[2]) > 0) tri++;
      }
    }
    expect(tri / lajes.length).toBeGreaterThan(30);
  });

  it('ela anda por cima: o corpo fica no topo, e a troca de laje não salta nem atrasa a subida', () => {
    const [x0, z0] = lugarDeSerra(42), l = bancadasNaArea(x0, z0, x0 + 32, z0 + 32, 42).find((q) => !q.barra)!, cx = Math.floor(l.x / TAMANHO_CHUNK), cz = Math.floor(l.z / TAMANHO_CHUNK);
    expect(alturaDaLajeEm(l.x, l.z)).toBe(-Infinity);
    const versao = versaoDasLajes(), tirar = entregarLajes(cx, cz, [l]), outra = entregarLajes(cx, cz, [l]);
    expect(versaoDasLajes()).toBeGreaterThan(versao);
    expect(alturaDaLajeEm(l.x, l.z)).toBeCloseTo(l.a * l.x + l.b * l.z + l.c, 9);
    // A malha refeita entra antes de a velha sair: a velha não leva a nova.
    tirar();
    expect(lajeSob(l.x, l.z)).toBe(l);
    // E a refeita que é descartada antes da troca devolve a velha.
    const refeita = entregarLajes(cx, cz, []);
    expect(lajeSob(l.x, l.z)).toBeNull();
    refeita();
    expect(lajeSob(l.x, l.z)).toBe(l);
    outra();
    expect(lajeSob(l.x, l.z)).toBeNull();
    const corpo = new AlturaDoCorpo(), ingreme = { ...l, a: 1.5, b: 0 };
    corpo.quadro(1 / 60, 'chao', 0, 0, 0);
    const y = corpo.quadro(1 / 60, ingreme, 0.4, 0.1, 0);
    expect(y).toBeLessThan(0.1);
    let fim = y;
    for (let i = 2; i < 60; i++) fim = corpo.quadro(1 / 60, ingreme, 0.4 + (i - 1) * 0.15, i * 0.1, 0);
    expect(fim).toBeCloseTo(0.4 + 58 * 0.15, 2);
  });
});
