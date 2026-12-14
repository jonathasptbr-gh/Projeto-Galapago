import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../src/data/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import { SELO_RELEVO, aplicarEdicoes, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { origemDaJanela } from '../src/sim/mapa/gerenciador';
import {
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
} from '../src/mundo_chunks';
import { ID_BOOT, pedirPreparoDoBoot, type WorkerPreparo } from '../src/preparo_boot';

/**
 * M-L3 (RV-M, 2026-12-14): o boot pelo Worker. A cena montada com os dados do
 * preparo (grama, relevo, margem e lâmina dos 25 chunks) é a MESMA do boot
 * síncrono, malha a malha — com uma cratera no save, para a regra de
 * validade dos dados do Worker (selos) entrar na conta. E o caminho de
 * reserva: sem Worker, com erro ou sem resposta, o boot segue sem ele.
 */

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 7;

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

/** Tudo o que a cena desenha nos chunks: nomes, atributos, índices, instâncias. */
function hashDaCena(raiz: THREE.Object3D): { hash: string; malhas: number } {
  const h = new Hash();
  let malhas = 0;
  raiz.traverse((o) => {
    h.str(o.name);
    if (!(o instanceof THREE.Mesh)) return;
    malhas++;
    const g = o.geometry as THREE.BufferGeometry;
    for (const nome of Object.keys(g.attributes).sort()) {
      h.str(nome);
      h.arr(g.getAttribute(nome).array as ArrayLike<number>);
    }
    h.arr(g.index?.array as ArrayLike<number> | undefined);
    if (o instanceof THREE.InstancedMesh) {
      h.num(o.count);
      h.arr(o.instanceMatrix.array);
      h.arr(o.instanceColor?.array);
    }
  });
  return { hash: h.h.toString(16), malhas };
}

/** Uma cratera em terra perto do meio da janela (onde o lobo nasce). */
function cratera(origem: [number, number]): EdicaoRelevo {
  return { x: origem[0] + 41.5, z: origem[1] + 38.5, ...SELO_RELEVO.cratera };
}

interface Boot { hash: string; malhas: number; chunks: number; peloWorker: boolean }

async function boot(comWorker: boolean): Promise<Boot> {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline no teste'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = new THREE.Group();
  vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
    foot: 0,
  });
  const origem = origemDoSelo(SEMENTE);
  const edicoes = [cratera(origem)];
  // Como o `main`: o mapa do gerente com os selos do save, a vegetação e a `Mundo`.
  const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
  aplicarEdicoes(mapa.relevo!, edicoes);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  const mundo = mundoDaJanela(mapa, TERRENOS, vegetacao);
  const scene = new THREE.Scene();
  const cena = await construirCenaJanela(scene, mapa, mundo, {
    inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)),
    edicoes: () => edicoes,
    ...(comWorker
      ? {
          vegetacao,
          // O que o Worker do boot faz (sem o resumo da flora: o teste é offline).
          preparo: async (): Promise<DadosJanelaPreparados> =>
            prepararJanela(...origemDaJanela(origem[0], origem[1]), SEMENTE, undefined, edicoes),
        }
      : {}),
  });
  const r = hashDaCena(cena.grupoConteudo.getObjectByName('chunks')!);
  const chunks = cena.chunksGuardados;
  const peloWorker = log.mock.calls.some(([tag, d]) => tag === 'GALAPAGO_BOOT' && (d as { worker?: boolean }).worker === true);
  cena.conteudoAtual?.dispose();
  scene.clear();
  return { ...r, chunks, peloWorker };
}

let sincrono: Promise<Boot> | null = null;

describe('M-L3 — boot pelo Worker', () => {
  // Um caso por boot (cada um custa alguns segundos; L16).
  it('boot síncrono (referência)', async () => {
    sincrono = boot(false);
    const s = await sincrono;
    expect(s.chunks).toBe(25);
    expect(s.peloWorker).toBe(false);
    expect(s.malhas).toBeGreaterThan(50);
  });

  it('boot com os dados do Worker: a mesma cena, malha a malha', async () => {
    const s = await (sincrono ?? boot(false));
    const w = await boot(true);
    expect(w.chunks).toBe(25);
    expect(w.peloWorker).toBe(true);
    expect(w.malhas).toBe(s.malhas);
    expect(w.hash).toBe(s.hash);
  });
});

/** Worker falso: responde (ou falha) quando o teste manda. */
class WorkerFalso implements WorkerPreparo {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  recebidas: unknown[] = [];
  encerrado = false;
  postMessage(m: unknown): void {
    this.recebidas.push(m);
  }
  terminate(): void {
    this.encerrado = true;
  }
  responder(dados: unknown, id = ID_BOOT): void {
    this.onmessage?.({ data: { id, dados, ms: 1 } } as MessageEvent);
  }
}

const pedidoBase = {
  origem: [112, -128] as [number, number],
  semente: 42,
  edicoes: [] as EdicaoRelevo[],
  resumo: null,
};

describe('M-L3 — o pedido do boot e o caminho de reserva', () => {
  it('manda o resumo antes do pedido e entrega o Worker quente depois da resposta', async () => {
    const w = new WorkerFalso();
    const p = pedirPreparoDoBoot({ ...pedidoBase, resumo: { malhas: {} } as never, perfilFlora: 'f1', criarWorker: () => w });
    expect(w.recebidas).toHaveLength(2);
    expect(w.recebidas[0]).toHaveProperty('resumoFlora');
    expect(w.recebidas[1]).toMatchObject({ id: ID_BOOT, origemX: 112, origemZ: -128, semente: 42, perfilFlora: 'f1' });
    expect((w.recebidas[1] as { chunks?: unknown }).chunks).toBeUndefined();
    // Antes da resposta o Worker não sai (ainda é do boot).
    expect(p.entregarWorker()).toBeNull();
    const dados = { marca: 1 };
    w.responder({ ignorado: true }, 99);
    w.responder(dados);
    await expect(p.dados).resolves.toBe(dados);
    expect(w.onmessage).toBeNull();
    expect(p.entregarWorker()).toBe(w);
    expect(p.entregarWorker()).toBeNull();
    expect(w.encerrado).toBe(false);
  });

  it('Worker que falha ou não abre: null, e ele é encerrado', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const w = new WorkerFalso();
    const p = pedirPreparoDoBoot({ ...pedidoBase, criarWorker: () => w });
    w.onerror?.({ message: 'quebrou' } as ErrorEvent);
    await expect(p.dados).resolves.toBeNull();
    expect(w.encerrado).toBe(true);
    expect(p.entregarWorker()).toBeNull();

    const q = pedirPreparoDoBoot({
      ...pedidoBase,
      criarWorker: () => {
        throw new Error('sem Worker');
      },
    });
    await expect(q.dados).resolves.toBeNull();
    expect(q.entregarWorker()).toBeNull();
  });

  it('sem resposta no limite: null; a resposta atrasada não muda nada', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const w = new WorkerFalso();
      const p = pedirPreparoDoBoot({ ...pedidoBase, criarWorker: () => w, limiteMs: 1000 });
      const resposta = w.onmessage;
      vi.advanceTimersByTime(1001);
      await expect(p.dados).resolves.toBeNull();
      expect(w.encerrado).toBe(true);
      resposta?.({ data: { id: ID_BOOT, dados: {} } } as MessageEvent);
      expect(p.entregarWorker()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
