import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import floraJson from '../public/data/flora.json';
import type { FloraAsset } from '../src/flora_detalhada';
import { craterasDoChunk, entradaFloraDoChunk, planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { origemDoSelo } from '../src/mundo_chunks';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { DENSIDADE_SUB_BOSQUE_JOGO, buffersDePreparo, chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { relevoDoChunkNaJanela } from '../src/sim/mapa/margem_chunk';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { comporInclinado } from '../src/sim/flora_plano';
import { obstaculosNaAgua } from '../src/sim/agua_fluidez';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

/**
 * FLORA NO WORKER (2026-12-12) — o plano e as instâncias que o Worker manda
 * são os mesmos que a thread principal faria com o asset inteiro.
 *
 * Referência: o job `flora` de `montagem_chunk` (mesmo recorte, mesmo chão do
 * relevo do chunk, mesmas crateras) com o `FloraAsset` completo e
 * `sistema.montar`; as matrizes também são conferidas contra
 * `Matrix4.compose` do three, item a item.
 */

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const BASE = floraJson as unknown as FloraAsset;
const UNIDA = floraDoJogo();

/** Os chunks da janela com mais árvores (floresta), em ordem estável. */
function chunksDeFloresta(quantos: number): Array<[number, number]> {
  const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, [], []);
  return chunksDaJanela(ORIGEM[0], ORIGEM[1])
    .map(([cx, cz]) => ({ c: [cx, cz] as [number, number], n: entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, dados.vegetacao).vegetacao.arvores.length }))
    .sort((a, b) => b.n - a.n || a.c[1] - b.c[1] || a.c[0] - b.c[0])
    .slice(0, quantos)
    .map((e) => e.c);
}

/** O grupo de uma malha: a sombra faz parte dele (a pedra da margem tem as duas). */
const chaveDoGrupo = (malha: string, sombra: boolean): string => `${malha}|${sombra}`;

/** Matrizes e cores esperadas, pelo three, na ordem do `montar` (malha e sombra → item). */
function esperadoPeloThree(plano: PlanoFlora): Map<string, { m: Float32Array; c: Float32Array }> {
  const porMalha = new Map<string, PlanoFlora['itens']>();
  for (const it of plano.itens) {
    const k = chaveDoGrupo(it.malha, it.sombra);
    (porMalha.get(k) ?? porMalha.set(k, []).get(k)!).push(it);
  }
  // FL1: a camada a mais do chão da mata fica no fim do grupo da malha (`floraTipada`).
  for (const [k, l] of porMalha) porMalha.set(k, [...l.filter((it) => !it.fl1), ...l.filter((it) => it.fl1)]);
  const out = new Map<string, { m: Float32Array; c: Float32Array }>();
  const matriz = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const cor = new THREE.Color();
  for (const [malha, lista] of porMalha) {
    const m = new Float32Array(lista.length * 16);
    const c = new Float32Array(lista.length * 3);
    lista.forEach((it, i) => {
      // R6/R6b: a árvore inclinada para a água (a mata ciliar põe árvores
      // nestes chunks) usa a forma fechada, conferida contra a geometria em
      // `margem_beira_mata`; o resto continua contra o `compose` do three.
      if (it.inclina) {
        comporInclinado(m, i, it.x, it.y, it.z, it.giro, it.inclina[0], it.inclina[1], it.inclina[2], ...it.escala);
        cor.setScalar(it.cor).toArray(c, i * 3);
        return;
      }
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.giro);
      matriz.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(...it.escala));
      matriz.toArray(m, i * 16);
      c.set((it.tinta ?? [1, 1, 1]).map((q) => it.cor * q), i * 3);
    });
    out.set(malha, { m, c });
  }
  return out;
}

function conferir(asset: FloraAsset, edicoes: EdicaoRelevo[], chunks: Array<[number, number]>): number {
  const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, chunks, edicoes, resumoDaFlora(asset), { semGrama: true });
  // O plano atravessa o Worker por transferência: os buffers estão na lista.
  const transferidos = new Set(buffersDePreparo(dados));
  expect(dados.floras).toHaveLength(chunks.length);
  const sistema = criarFloraDeTeste(asset);
  let itens = 0;
  for (const f of dados.floras!) {
    expect(transferidos.has(f.flora.matrizes.buffer as ArrayBuffer)).toBe(true);
    expect(transferidos.has(f.flora.cores.buffer as ArrayBuffer)).toBe(true);
    // A thread principal, como no job `flora` de `montagem_chunk`.
    const { regiao, relevo } = relevoDoChunkNaJanela(f.cx, f.cz, dados.mapa, new Map(), edicoes);
    const opcoes = {
      densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
      alturaChao: (x: number, z: number) => alturaChao(relevo.campo, x, z, SEMENTE),
      crateras: craterasDoChunk(f.cx, f.cz, TAMANHO_CHUNK, edicoes),
    };
    const vegetacao = entradaFloraDoChunk(f.cx, f.cz, TAMANHO_CHUNK, dados.vegetacao).vegetacao;
    const plano = planejarFlora(regiao, vegetacao, asset, opcoes);
    itens += plano.itens.length;
    expect(f.obstaculos).toEqual(obstaculosNaAgua(plano.itens, (x, z) => aguaFixaEm(x, z, SEMENTE)));

    const local = sistema.montar(regiao, vegetacao, opcoes);
    const preparada = sistema.montarPreparada(f.flora);
    const { ms: _a, ...udLocal } = local.grupo.userData;
    const { ms: _b, ...udPrep } = preparada.grupo.userData;
    expect(udPrep).toEqual(udLocal);
    expect(preparada.drawCalls).toBe(local.drawCalls);
    expect(preparada.triangulos).toBe(local.triangulos);
    // Os frutos (e os cogumelos da F2) chegam pelo buffer tipado, não pelo plano.
    const { itens: _i, frutos: _f, ...resto } = local.plano;
    expect({ ...preparada.plano, itens: undefined, frutos: undefined }).toEqual({ ...resto, itens: undefined, frutos: undefined });

    const three = esperadoPeloThree(plano);
    expect(preparada.grupo.children.length).toBe(local.grupo.children.length);
    for (let k = 0; k < local.grupo.children.length; k++) {
      const a = local.grupo.children[k] as THREE.InstancedMesh;
      const b = preparada.grupo.children[k] as THREE.InstancedMesh;
      expect(b.name).toBe(a.name);
      expect(b.userData).toEqual(a.userData);
      if (a.userData.tipo === 'fruto' || a.userData.tipo === 'cogumelo') continue;
      if (a.userData.pedras) {
        // PT1b: as pedras da água, uma malha só: a mesma dos dois lados, e transferida.
        for (const [nome, l] of [['position', f.flora.pedras!.posicoes], ['normal', f.flora.pedras!.normais], ['color', f.flora.pedras!.cores], ['aTinta', f.flora.pedras!.tintas]] as const) {
          expect(b.geometry.getAttribute(nome).array).toEqual(a.geometry.getAttribute(nome).array);
          expect(transferidos.has(l.buffer as ArrayBuffer)).toBe(true);
        }
        expect(b.geometry.index!.array).toEqual(a.geometry.index!.array);
        expect(transferidos.has(f.flora.pedras!.indices.buffer as ArrayBuffer)).toBe(true);
        continue;
      }
      expect(b.material).toBe(a.material);
      // L5: tronco e copa têm geometria própria por chunk, com os mesmos atributos.
      expect(b.geometry.getAttribute('position')).toBe(a.geometry.getAttribute('position'));
      if (a.geometry.userData.envolta) {
        expect(b.geometry.getAttribute('aCurva').array).toEqual(a.geometry.getAttribute('aCurva').array);
      } else {
        expect(b.geometry).toBe(a.geometry);
      }
      expect(b.castShadow).toBe(a.castShadow);
      expect(b.count).toBe(a.count);
      expect(b.instanceMatrix.array).toEqual(a.instanceMatrix.array);
      expect(b.instanceColor!.array).toEqual(a.instanceColor!.array);
      const ref = three.get(chaveDoGrupo(a.userData.malha as string, a.castShadow))!;
      expect(Buffer.from((b.instanceMatrix.array as Float32Array).buffer.slice(0))).toEqual(
        Buffer.from(ref.m.buffer),
      );
      expect(b.instanceColor!.array).toEqual(ref.c);
    }
    local.descartar();
    preparada.descartar();
  }
  sistema.descartar();
  return itens;
}

describe('flora no Worker — paridade com a thread principal', () => {
  it('janela com floresta, só o asset congelado (F1 na espécie-base): plano, matrizes, cores, anéis e userData iguais', () => {
    const chunks = chunksDeFloresta(3);
    expect(conferir(BASE, [], chunks)).toBeGreaterThan(100);
  });

  it('asset com a F1 e uma cratera no meio da mata: iguais também', () => {
    const chunks = chunksDeFloresta(3);
    const [cx, cz] = chunks[0];
    const cratera: EdicaoRelevo = { x: cx * TAMANHO_CHUNK + 8, z: cz * TAMANHO_CHUNK + 8, raio: 3, altura: -1.2 };
    expect(conferir(UNIDA, [cratera], chunks)).toBeGreaterThan(100);
  });

  it('`semGrama`: nenhuma grama, e a flora, as margens e a vegetação são as mesmas', () => {
    const preparo = (semGrama: boolean) =>
      prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, chunksDeFloresta(2), [], resumoDaFlora(UNIDA), { semGrama });
    const com = preparo(false), sem = preparo(true);
    expect(com.gramaChunks).toHaveLength(2);
    expect(sem.gramaChunks).toHaveLength(0);
    expect(sem.floras).toEqual(com.floras);
    expect(sem.margens).toEqual(com.margens);
    expect(sem.vegetacao).toEqual(com.vegetacao);
  });

  it('sem o resumo do asset o Worker não manda flora (a cena planeja no quadro)', () => {
    const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, [chunksDaJanela(ORIGEM[0], ORIGEM[1])[12]]);
    expect(dados.floras).toBeUndefined();
  });
});
