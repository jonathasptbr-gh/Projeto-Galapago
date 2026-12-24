/**
 * Lote 6 (FLOR-01): a mesma malha pode servir a um item sem sombra e a outro
 * com sombra. `floraTipada` agrupa por malha E
 * sombra: cada instância projeta (ou não) pela regra do próprio item, e não
 * pela do primeiro item da malha no chunk.
 */
import { describe, expect, it } from 'vitest';
import { craterasDoChunk, entradaFloraDoChunk, floraTipada, planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { MIUDA_UNICA } from '../src/sim/pedra_unica';
import { seFunde } from '../src/sim/pedras_fundidas';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { relevoDoChunkNaJanela } from '../src/sim/mapa/margem_chunk';
import type * as THREE from 'three';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

const ASSET = floraDoJogo();
const RESUMO = resumoDaFlora(ASSET);

/** Os planos dos chunks da janela, como o Worker e a cena os fazem. */
function planosDaJanela(semente: number, x: number, z: number): PlanoFlora[] {
  const d = prepararJanela(x, z, semente, [], []);
  return chunksDaJanela(x, z).map(([cx, cz]) => {
    const { regiao, relevo } = relevoDoChunkNaJanela(cx, cz, d.mapa, new Map(), []);
    return planejarFlora(regiao, entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, d.vegetacao).vegetacao, RESUMO, {
      densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
      alturaChao: (px, pz) => alturaChao(relevo.campo, px, pz, semente),
      crateras: craterasDoChunk(cx, cz, TAMANHO_CHUNK, []),
    });
  });
}

const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 96, 144], [7, 48, 48], [99, 160, -96]];
const cache = new Map<string, PlanoFlora[]>();
const planos = (s: number, x: number, z: number): PlanoFlora[] => {
  const k = `${s},${x},${z}`;
  if (!cache.has(k)) cache.set(k, planosDaJanela(s, x, z));
  return cache.get(k)!;
};

describe('floraTipada: a sombra de cada item é a da regra dele', () => {
  it.each(JANELAS)('semente %i (%i, %i): cada instância está num grupo com a sombra do item', (s, x, z) => {
    let misturadas = 0;
    let gruposAntes = 0, grupos = 0, sombraAntes = 0, sombra = 0, margem = 0;
    const lista = planos(s, x, z);
    for (const p of lista) {
      const t = floraTipada(p);
      const sombrasDaMalha = new Map<string, boolean[]>();
      // PT1b e RC1: as pedras soltas e da água vão numa malha só, com sombra; sem, só o seixo miúdo.
      const daAgua = p.itens.filter((it) => seFunde(it.malha)), itensDoGrupo = p.itens.filter((it) => !seFunde(it.malha));
      expect(t.pedras?.quantas ?? 0).toBe(daAgua.length);
      expect(daAgua.every((it) => it.sombra || it.escala[0] < MIUDA_UNICA)).toBe(true);
      for (const it of itensDoGrupo) (sombrasDaMalha.get(it.malha) ?? sombrasDaMalha.set(it.malha, []).get(it.malha)!).push(it.sombra);
      let k = 0;
      for (const g of t.grupos) {
        expect(g.inicio).toBe(k);
        k += g.quantidade;
        const itens = p.itens.filter((it) => it.malha === g.malha && it.sombra === g.sombra);
        expect(itens.length, `${g.malha} sombra=${g.sombra}`).toBe(g.quantidade);
        // As posições do grupo são as dos itens com a sombra dele.
        const doGrupo = Array.from({ length: g.quantidade }, (_, i) => `${t.matrizes[(g.inicio + i) * 16 + 12]}|${t.matrizes[(g.inicio + i) * 16 + 14]}`).sort();
        expect(doGrupo).toEqual(itens.map((it) => `${Math.fround(it.x)}|${Math.fround(it.z)}`).sort());
      }
      expect(k).toBe(itensDoGrupo.length);
      let mista = false;
      for (const l of sombrasDaMalha.values()) {
        if (new Set(l).size > 1) { misturadas++; mista = true; }
        gruposAntes++;
        if (l[0]) sombraAntes++;
      }
      if (mista) margem++;
      grupos += t.grupos.length;
      sombra += t.grupos.filter((g) => g.sombra).length;
    }
    process.stdout.write(`FLOR-01 custo ${s}/${x},${z} (${lista.length} chunks, ${margem} com malha mista): tela ${gruposAntes} → ${grupos}, sombra ${sombraAntes} → ${sombra}\n`);
    // Só a malha que mistura ganha um grupo a mais.
    expect(grupos).toBe(gruposAntes + misturadas);
  });

  it('na cena, a malha que mistura vira duas InstancedMesh, uma projeta e a outra não', () => {
    const base = planos(...JANELAS[0])[0], laje = (x: number, sombra: boolean) => ({ tipo: 'rocha' as const, malha: 'Lajes_0', x, y: 0, z: 0, giro: 0, escala: [1, 1, 1] as [number, number, number], cor: 1, sombra });
    const p: PlanoFlora = { ...base, itens: [laje(0, true), laje(3, false), laje(6, true)] };
    const sistema = criarFloraDeTeste(ASSET);
    const cena = sistema.montarPreparada(floraTipada(p));
    const pedras = cena.grupo.children.filter((o) => o.userData.tipo === 'rocha') as THREE.InstancedMesh[];
    const conta = (sombra: boolean): number => pedras.filter((o) => o.castShadow === sombra).reduce((n, o) => n + ((o.userData.pedras as number | undefined) ?? o.count), 0);
    expect(conta(false)).toBe(p.itens.filter((it) => it.tipo === 'rocha' && !it.sombra).length);
    expect(conta(true)).toBe(p.itens.filter((it) => it.tipo === 'rocha' && it.sombra).length);
    cena.descartar();
    sistema.descartar();
  });
});
