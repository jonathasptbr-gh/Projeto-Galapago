import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../src/data/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import * as gramaChunk from '../src/sim/mapa/grama_chunk';
import { SELO_RELEVO, aplicarEdicoes, chunksDoSelo, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { prepararJanela } from '../src/sim/mapa/preparo';
import {
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  limparCrateraDaJanela,
  mundoDaJanela,
  origemDoSelo,
  type CenaJanela,
} from '../src/mundo_chunks';
import type { DadosChunks } from '../src/prefetch_worker';

/**
 * M-L6 (RV-M, 2026-12-14): os chunks refeitos por uma cratera têm grama,
 * relevo, margem, lâmina e flora preparados no Worker. Enquanto a resposta
 * não chega, o chunk espera na fila sem montar; com ela, a malha é a MESMA
 * da montagem toda na thread principal. Sem resposta (Worker falhou), monta
 * na thread principal, como antes.
 */

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;

afterEach(() => vi.restoreAllMocks());

class Hash {
  h = 0x811c9dc5 >>> 0;
  private readonly f = new Float64Array(1);
  private readonly b = new Uint8Array(this.f.buffer);
  num(v: number): void {
    this.f[0] = Math.fround(v);
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.b[i], 0x01000193) >>> 0;
  }
  arr(a: ArrayLike<number> | null | undefined): void {
    if (!a) { this.num(-1); return; }
    this.num(a.length);
    for (let i = 0; i < a.length; i++) this.num(a[i]);
  }
  str(s: string): void {
    this.num(s.length);
    for (let i = 0; i < s.length; i++) this.num(s.charCodeAt(i));
  }
}

function hashDosChunks(cena: CenaJanela, lista: Array<[number, number]>): string {
  const h = new Hash();
  for (const [cx, cz] of lista) {
    const g = cena.grupoConteudo.getObjectByName(`chunk:${cx},${cz}`);
    if (!g) throw new Error(`sem chunk ${cx},${cz}`);
    g.traverse((o) => {
      h.str(o.name);
      if (!(o instanceof THREE.Mesh)) return;
      const geo = o.geometry as THREE.BufferGeometry;
      for (const nome of Object.keys(geo.attributes).sort()) {
        h.str(nome);
        h.arr(geo.getAttribute(nome).array as ArrayLike<number>);
      }
      h.arr(geo.index?.array as ArrayLike<number> | undefined);
      if (o instanceof THREE.InstancedMesh) {
        h.num(o.count);
        h.arr(o.instanceMatrix.array);
      }
    });
  }
  return h.h.toString(16);
}

/** Cratera perto do meio da janela (o lago do início da semente 42 fica a leste). */
function selo(origem: [number, number]): EdicaoRelevo {
  return { x: origem[0] + 44.5, z: origem[1] + 41.5, ...SELO_RELEVO.cratera };
}

async function cenaComCratera(
  comWorker: 'nao' | 'responde' | 'falha'
): Promise<{ hash: string; esperouSemMontar: boolean; gramaNoQuadro: number; sujos: Array<[number, number]> }> {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline no teste'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = new THREE.Group();
  vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
    foot: 0,
  });
  const origem = origemDoSelo(SEMENTE);
  const edicoes: EdicaoRelevo[] = [];
  const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  const mundo = mundoDaJanela(mapa, TERRENOS, vegetacao);
  const scene = new THREE.Scene();
  const cena = await construirCenaJanela(scene, mapa, mundo, {
    inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)),
    edicoes: () => edicoes,
    vegetacao,
  });
  const pedidos: Array<{ origem: [number, number]; chunks: Array<[number, number]>; selos: readonly EdicaoRelevo[]; responder: (d: DadosChunks | null) => void }> = [];
  if (comWorker !== 'nao') {
    cena.ligarPreparoDeChunks((o, chunks, selos, responder) => {
      pedidos.push({ origem: o, chunks, selos, responder });
      return true;
    });
  }
  // O tiro, como o `main`: o selo entra na lista, no campo e na vegetação.
  const s = selo(origem);
  edicoes.push(s);
  aplicarEdicoes(cena.conteudoAtual!.mapa.relevo!, edicoes);
  limparCrateraDaJanela(cena.conteudoAtual!.mapa, cena.vegetacao, mundo, s);
  const sujos = chunksDoSelo({ ...s, raio: s.raio + 6 });
  cena.refazerChunks(sujos);
  let esperouSemMontar = false;
  const p = pedidos[0];
  if (p) {
    expect(pedidos).toHaveLength(1);
    // Sem a resposta, os quadros passam sem montar nada.
    for (let i = 0; i < 3; i++) cena.processarRefeitos(Infinity);
    esperouSemMontar = cena.refeitosPendentes === sujos.length;
    if (comWorker === 'responde') {
      // O que o Worker faz (`soChunks`): o preparo desses chunks com os selos.
      const d = prepararJanela(p.origem[0], p.origem[1], SEMENTE, p.chunks, p.selos, undefined, undefined, { gramaPorChunk: true });
      p.responder({ gramaChunks: d.gramaChunks, margens: d.margens, floras: d.floras, chunksMapa: d.chunksMapa });
    } else {
      p.responder(null);
    }
  }
  // Daqui em diante, a grama plantada na thread principal (a do Worker já veio).
  const grama = vi.spyOn(gramaChunk, 'gramaDosChunks');
  while (cena.refeitosPendentes > 0) cena.processarRefeitos(Infinity);
  const hash = hashDosChunks(cena, sujos);
  const gramaNoQuadro = grama.mock.calls.length;
  cena.conteudoAtual?.dispose();
  scene.clear();
  return { hash, esperouSemMontar, gramaNoQuadro, sujos };
}

let referencia: ReturnType<typeof cenaComCratera> | null = null;

describe('M-L6 — chunks refeitos pela cratera preparados no Worker', () => {
  it('sem Worker (referência): monta tudo na thread principal', async () => {
    referencia = cenaComCratera('nao');
    const r = await referencia;
    expect(r.sujos.length).toBeGreaterThan(1);
    expect(r.gramaNoQuadro).toBe(r.sujos.length);
  });

  it('com o Worker: espera sem montar e, com a resposta, dá as mesmas malhas sem plantar a grama no quadro', async () => {
    const r = await (referencia ?? cenaComCratera('nao'));
    const w = await cenaComCratera('responde');
    expect(w.esperouSemMontar).toBe(true);
    expect(w.gramaNoQuadro).toBe(0);
    expect(w.hash).toBe(r.hash);
  });

  it('Worker que falha: monta na thread principal, as mesmas malhas', async () => {
    const r = await (referencia ?? cenaComCratera('nao'));
    const f = await cenaComCratera('falha');
    expect(f.esperouSemMontar).toBe(true);
    expect(f.gramaNoQuadro).toBe(f.sujos.length);
    expect(f.hash).toBe(r.hash);
  });
});
