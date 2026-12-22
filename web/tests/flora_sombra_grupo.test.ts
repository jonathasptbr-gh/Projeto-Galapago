/**
 * Lote 6 (FLOR-01): a mesma malha de pedra serve ao seixo miúdo (sem sombra) e
 * à pedra grande (com sombra) da margem. `floraTipada` agrupa por malha E
 * sombra: cada instância projeta (ou não) pela regra do próprio item, e não
 * pela do primeiro item da malha no chunk.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { comRaizes, criarSistemaFlora, type FloraAsset } from '../src/flora_detalhada';
import { craterasDoChunk, entradaFloraDoChunk, floraTipada, planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { relevoDoChunkNaJanela } from '../src/sim/mapa/margem_chunk';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import folhagemJson from '../src/data/folhagem.json';
import camera3dJson from '../src/data/camera3d.json';
import * as THREE from 'three';

const ler = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ASSET = comRaizes({
  meshes: { ...ler('public/data/flora.json').meshes, ...ler('public/data/flora_f1.json').meshes },
}) as FloraAsset;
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
      for (const it of p.itens) (sombrasDaMalha.get(it.malha) ?? sombrasDaMalha.set(it.malha, []).get(it.malha)!).push(it.sombra);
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
      expect(k).toBe(p.itens.length);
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
    // A prova não é vazia: há margem com seixo e pedra grande da mesma malha.
    expect(misturadas).toBeGreaterThan(0);
    // Só a malha que mistura ganha um grupo a mais.
    expect(grupos).toBe(gruposAntes + misturadas);
  });

  it('na cena, a malha que mistura vira duas InstancedMesh, uma projeta e a outra não', () => {
    const p = planos(...JANELAS[0]).find((q) => {
      const r = q.itens.filter((it) => it.tipo === 'rocha');
      return r.some((a) => r.some((b) => a.malha === b.malha && a.sombra !== b.sombra));
    })!;
    const sistema = criarSistemaFlora({
      asset: ASSET,
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
      folhagem: criarFolhagem(folhagemJson),
      oclusao: criarOclusao(camera3dJson),
      chao: {} as ChaoUniforms,
    });
    const cena = sistema.montarPreparada(floraTipada(p));
    const pedras = cena.grupo.children.filter((o) => o.userData.tipo === 'rocha') as THREE.InstancedMesh[];
    const conta = (sombra: boolean): number => pedras.filter((o) => o.castShadow === sombra).reduce((n, o) => n + o.count, 0);
    expect(conta(false)).toBe(p.itens.filter((it) => it.tipo === 'rocha' && !it.sombra).length);
    expect(conta(true)).toBe(p.itens.filter((it) => it.tipo === 'rocha' && it.sombra).length);
    cena.descartar();
    sistema.descartar();
  });
});
