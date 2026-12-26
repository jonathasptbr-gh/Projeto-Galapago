import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import type { DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { GerenciadorJanela, origemDaJanela } from '../src/sim/mapa/gerenciador';
import { inicioDoMundo, semearInicio } from '../src/sim/mapa/inicio';
import { TETO_JANELAS, lembrarInicio, novaOrdem } from '../src/janela_guardada';
import { campoAguaDaJanela, origemDoSelo, superficieDaJanela } from '../src/mundo_chunks';
import { estaticoNoCanto } from '../src/aquecer_troca';
import aguaJson from '../../dados/agua.json';
import { ID_BOOT, ID_MAPA_BOOT, pedirPreparoDoBoot, umPedidoPorVez, type GuardaDoBoot, type MapaDoBoot, type PreparoBoot, type WorkerPreparo } from '../src/preparo_boot';
import { janelaDeTeste, montarCenaNode } from './apoio/cena_node';
import { HashTeste } from './apoio/hash';

/**
 * M-L3 (RV-M, 2026-12-14): o boot pelo Worker. A cena montada com os dados do
 * preparo (grama, relevo, margem e lâmina dos 25 chunks) é a MESMA do boot
 * síncrono, malha a malha — com uma cratera no save, para a regra de
 * validade dos dados do Worker (selos) entrar na conta. E o caminho de
 * reserva: sem Worker, com erro ou sem resposta, o boot segue sem ele.
 */

const SEMENTE = 7;

afterEach(() => vi.restoreAllMocks());

/** Tudo o que a cena desenha nos chunks: nomes, atributos, índices, instâncias. */
function hashDaCena(raiz: THREE.Object3D): { hash: string; malhas: number } {
  const h = new HashTeste();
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
  return { hash: h.valor, malhas };
}

/** Uma cratera em terra perto do meio da janela (onde o lobo nasce). */
function cratera(origem: [number, number]): EdicaoRelevo {
  return { x: origem[0] + 41.5, z: origem[1] + 38.5, ...SELO_RELEVO.cratera };
}

/** O código de verdade do Worker (`prefetch_worker`), com as mensagens copiadas como o navegador faz. */
async function workerDeVerdade(): Promise<WorkerPreparo> {
  const escopo: { onmessage: ((ev: MessageEvent) => void) | null; postMessage(m: unknown): void } = { onmessage: null, postMessage: () => {} };
  vi.stubGlobal('self', escopo);
  vi.resetModules();
  await import('../src/prefetch_worker');
  vi.unstubAllGlobals();
  const w: WorkerPreparo = { onmessage: null, onerror: null, terminate: () => {}, postMessage: (m) => escopo.onmessage?.({ data: structuredClone(m) } as MessageEvent) };
  escopo.postMessage = (m) => {
    const data = structuredClone(m);
    queueMicrotask(() => w.onmessage?.({ data } as MessageEvent));
  };
  return w;
}
let doWorker: MapaDoBoot | null = null;

interface Boot { hash: string; malhas: number; chunks: number; peloWorker: boolean }

async function boot(comWorker: boolean): Promise<Boot> {
  const origem = origemDoSelo(SEMENTE);
  const edicoes = [cratera(origem)];
  // Como o `main`: o mapa do gerente com os selos do save, a vegetação e a `Mundo`.
  const { cena, espioes, soltar } = await montarCenaNode(janelaDeTeste(...origem, SEMENTE, edicoes), {
    edicoes: () => edicoes,
    ...(comWorker
      ? {
          // O que o Worker do boot faz (sem o resumo da flora: o teste é offline).
          preparo: async (): Promise<DadosJanelaPreparados | null> => {
            const w = await workerDeVerdade();
            const p = pedirPreparoDoBoot({ criarWorker: () => w, origem: origemDaJanela(origem[0], origem[1]), semente: SEMENTE, edicoes, resumo: Promise.resolve(null) });
            doWorker = await p.mapa;
            return p.dados;
          },
        }
      // O boot de referência gera a própria vegetação, sem recebê-la pronta.
      : { vegetacao: undefined }),
  });
  const r = hashDaCena(cena.grupoConteudo.getObjectByName('chunks')!);
  const chunks = cena.chunksGuardados;
  const peloWorker = espioes.log.mock.calls.some(([tag, d]) => tag === 'GALAPAGO_BOOT' && (d as { worker?: boolean }).worker === true);
  soltar();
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
    // O mapa que o `main` adota é o que ele geraria.
    const origem = origemDoSelo(SEMENTE), { mapa, vegetacao } = janelaDeTeste(...origem, SEMENTE, [cratera(origem)]);
    expect(doWorker!.vegetacao).toEqual(vegetacao);
    // E a água e a superfície feitas com o que ele mandou são as mesmas.
    const { mapa: dele, vegetacao: vDele, estatico } = doWorker!;
    expect(estatico!.bacias!.length).toBeGreaterThan(0);
    expect(superficieDaJanela(dele, vDele, estatico)).toEqual(superficieDaJanela(mapa, vegetacao));
    // Na cópia deslocada do aquecimento da troca ele também serve: os arrays são os dele, não uma conta nova.
    const ao_lado = { ...dele, origem: [dele.origem[0] + 16, dele.origem[1]] as [number, number] };
    expect(superficieDaJanela(ao_lado, vDele, estaticoNoCanto(estatico, ao_lado.origem))).toHaveProperty('exposicao', estatico!.superficie!.exposicao);
    expect(campoAguaDaJanela(dele, aguaJson, estatico)).toEqual(campoAguaDaJanela(mapa, aguaJson));
    expect(doWorker!.mapa.pesos).toEqual(mapa.pesos);
    expect(doWorker!.mapa.biomas).toEqual(mapa.biomas);
    expect(doWorker!.mapa.inicio).toEqual(mapa.inicio);
    const campo = (m: typeof mapa): unknown => JSON.parse(JSON.stringify(m.relevo));
    expect(campo(doWorker!.mapa)).toEqual(campo(mapa));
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
  responder(id: number, corpo: object): void {
    this.onmessage?.({ data: { id, ms: 1, ...corpo } } as MessageEvent);
  }
}

const pedidoBase = {
  origem: [112, -128] as [number, number],
  semente: 42,
  edicoes: [] as EdicaoRelevo[],
  resumo: Promise.resolve(null),
};
const MAPA = { mapa: { semente: 42, origem: [112, -128], marca: 'mapa' }, vegetacao: { arvores: [] } };
const CHUNKS = { gramaChunks: [1], margens: [], chunksMapa: [] };
/** Deixa correr as promessas já cumpridas. */
const assentar = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

describe('M-L3 — o pedido do boot e o caminho de reserva', () => {
  it('o mapa sai já; os chunks, com o resumo antes deles; e o Worker quente é entregue no fim', async () => {
    const w = new WorkerFalso();
    let chegarResumo!: (r: never) => void;
    const p = pedirPreparoDoBoot({ ...pedidoBase, resumo: new Promise<never>((r) => { chegarResumo = r; }), criarWorker: () => w });
    // Sem esperar o asset da flora.
    expect(w.recebidas).toEqual([{ id: ID_MAPA_BOOT, origemX: 112, origemZ: -128, semente: 42, chunks: [], estatico: true }]);
    w.responder(ID_MAPA_BOOT, { dados: MAPA });
    await expect(p.mapa).resolves.toEqual(MAPA);
    expect(w.recebidas).toHaveLength(1);
    chegarResumo({ malhas: {} } as never);
    await assentar();
    expect(w.recebidas[1]).toHaveProperty('resumoFlora');
    expect(w.recebidas[2]).toMatchObject({ id: ID_BOOT, origemX: 112, janela: false });
    expect((w.recebidas[2] as { chunks: unknown[] }).chunks).toHaveLength(25);
    // Antes da resposta o Worker não sai (ainda é do boot).
    expect(p.entregarWorker()).toBeNull();
    w.responder(99, { chunks: {} });
    w.responder(ID_BOOT, { chunks: CHUNKS });
    await expect(p.dados).resolves.toMatchObject({ ...MAPA, ...CHUNKS });
    expect(w.onmessage).toBeNull();
    expect(p.entregarWorker()).toBe(w);
    expect(p.entregarWorker()).toBeNull();
    expect(w.encerrado).toBe(false);
  });

  /** Uma guarda em memória, com cópia na hora, como o banco. */
  const guardaFalsa = (tem = new Map<string, unknown>()): GuardaDoBoot & { tem: Map<string, unknown> } => ({
    tem, ler: async (parte) => tem.get(parte) ?? null, guardar: (parte, v) => void tem.set(parte, structuredClone(v)),
  });
  const comResumo = (malha: string) => ({ ...pedidoBase, resumo: Promise.resolve({ malhas: { [malha]: 1 } } as never) });

  it('DS21: a segunda visita lê a janela guardada e o Worker só se aquece', async () => {
    const guarda = guardaFalsa(), w = new WorkerFalso();
    const p = pedirPreparoDoBoot({ ...comResumo('a'), guarda, criarWorker: () => w });
    await assentar();
    w.responder(ID_MAPA_BOOT, { dados: MAPA });
    w.responder(ID_BOOT, { chunks: structuredClone(CHUNKS) });
    const primeira = await p.dados;
    // O jogo mexe no que recebeu; a cópia fica como veio.
    primeira!.gramaChunks.length = 0;

    const w2 = new WorkerFalso(), q = pedirPreparoDoBoot({ ...comResumo('a'), guarda, criarWorker: () => w2 });
    await expect(q.mapa).resolves.toEqual(MAPA);
    await expect(q.dados).resolves.toMatchObject({ ...MAPA, ...CHUNKS, ms: { totalMs: 0 } });
    expect(w2.recebidas).toHaveLength(2);
    expect(w2.recebidas[1]).toMatchObject({ id: ID_BOOT, aquecer: true });
    expect(q.entregarWorker()).toBe(w2);

    // Outra flora: o mapa serve, os chunks não.
    const w3 = new WorkerFalso();
    pedirPreparoDoBoot({ ...comResumo('b'), guarda, criarWorker: () => w3 });
    await assentar();
    expect(w3.recebidas[1]).toMatchObject({ id: ID_BOOT, janela: false });
  });

  it('DS21: cópia de outro canto, sem a flora ou que não se lê não vale', async () => {
    const w = new WorkerFalso(), guarda = guardaFalsa(new Map([['mapa', { ...MAPA, mapa: { ...MAPA.mapa, origem: [0, 0] } }]]));
    pedirPreparoDoBoot({ ...pedidoBase, guarda, criarWorker: () => w });
    await assentar();
    expect(w.recebidas[0]).toMatchObject({ id: ID_MAPA_BOOT });
    // Sem o asset da flora a janela sai incompleta: não se guarda.
    w.responder(ID_MAPA_BOOT, { dados: MAPA });
    w.responder(ID_BOOT, { chunks: CHUNKS });
    expect([...guarda.tem.keys()]).toEqual(['mapa']);

    const quebrada: GuardaDoBoot = { ler: () => Promise.reject(new Error('cota')), guardar: () => {} }, w2 = new WorkerFalso();
    pedirPreparoDoBoot({ ...pedidoBase, guarda: quebrada, criarWorker: () => w2 });
    await assentar();
    expect(w2.recebidas[0]).toMatchObject({ id: ID_MAPA_BOOT });
  });

  it('DS21: o mundo adiantado é o mesmo pedido; entrar noutro larga o primeiro', async () => {
    const feitos: WorkerFalso[] = [];
    const pedir = umPedidoPorVez((semente, origem, edicoes): PreparoBoot => pedirPreparoDoBoot({
      ...pedidoBase, semente, origem, edicoes, criarWorker: () => { feitos.push(new WorkerFalso()); return feitos[feitos.length - 1]; },
    }));
    const a = pedir.adiantar(42, [112, -128], []);
    expect(pedir.adiantar(42, [112, -128], [])).toBe(a);
    const b = pedir.entrar(42, [112, -128], [cratera([112, -128])]);
    expect(b).not.toBe(a);
    expect(feitos.map((w) => w.encerrado)).toEqual([true, false]);
    await expect(a.dados).resolves.toBeNull();

    // O previsto já pronto também se encerra; o que falhou não se reaproveita.
    const c = pedir.adiantar(7, [0, 0], []);
    await assentar();
    feitos[2].responder(ID_MAPA_BOOT, { dados: MAPA });
    feitos[2].responder(ID_BOOT, { chunks: CHUNKS });
    await c.dados;
    const d = pedir.adiantar(8, [0, 0], []);
    expect(feitos[2].encerrado).toBe(true);
    expect(c.entregarWorker()).toBeNull();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    feitos[3].onerror?.({ message: 'quebrou' } as ErrorEvent);
    expect(d.falhou).toBe(true);
    const e = pedir.entrar(8, [0, 0], []);
    expect(e).not.toBe(d);
    // Quem entrou leva o pedido: outro igual depois é novo, e o dele segue vivo.
    expect(pedir.adiantar(8, [0, 0], [])).not.toBe(e);
    expect(feitos[4].encerrado).toBe(false);
  });

  it('DS21: o gerente só adota a janela pronta da mesma semente e do mesmo canto', () => {
    const pronta = new GerenciadorJanela(0, 0, 42).mapa;
    expect(new GerenciadorJanela(0, 0, 42, pronta).mapa).toBe(pronta);
    expect(new GerenciadorJanela(16, 0, 42, pronta).mapa.origem).toEqual([16, 0]);
    expect(new GerenciadorJanela(0, 0, 7, pronta).mapa.semente).toBe(7);
  });

  it('DS21: o começo do mundo é lido na mesma versão e buscado de novo na outra; a janela mais velha sai', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });
    try {
      const certo = inicioDoMundo(42);
      lembrarInicio('v1', 42);
      const [chave] = guardado.keys();
      expect(guardado.get(chave)).toBe(`v1 42 ${certo.join(' ')}`);
      guardado.set(chave, 'v1 42 5 6');
      lembrarInicio('v1', 42);
      expect(inicioDoMundo(42)).toEqual([5, 6]);
      semearInicio(42, certo);
      lembrarInicio('v2', 42);
      expect(guardado.get(chave)).toBe(`v2 42 ${certo.join(' ')}`);
      guardado.set(chave, 'v2 42');
      lembrarInicio('v2', 42);
      expect(inicioDoMundo(42)).toEqual(certo);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(TETO_JANELAS).toBe(3);
    expect(novaOrdem(['a', 'b', 'c'], 'd')).toEqual({ fica: ['d', 'a', 'b'], sai: ['c'] });
    expect(novaOrdem(['a', 'b', 'c'], 'c')).toEqual({ fica: ['c', 'a', 'b'], sai: [] });
  });

  it('Worker que falha ou não abre: null, e ele é encerrado', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const w = new WorkerFalso();
    const p = pedirPreparoDoBoot({ ...pedidoBase, criarWorker: () => w });
    w.onerror?.({ message: 'quebrou' } as ErrorEvent);
    await expect(p.dados).resolves.toBeNull();
    // O mapa também se solta: a abertura espera por ele.
    await expect(p.mapa).resolves.toBeNull();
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

  it('DS21: a espera da flora não conta no limite; com a montanha na cópia, o Worker recebe as formas antes de se aquecer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const w = new WorkerFalso();
      let chegar!: (r: null) => void, p = pedirPreparoDoBoot({ ...pedidoBase, resumo: new Promise<null>((r) => { chegar = r; }), criarWorker: () => w, limiteMs: 1000 });
      w.responder(ID_MAPA_BOOT, { dados: MAPA });
      await vi.advanceTimersByTimeAsync(5000);
      expect(w.encerrado).toBe(false);
      chegar(null);
      await vi.advanceTimersByTimeAsync(1001);
      expect(w.encerrado).toBe(true);
      await expect(p.dados).resolves.toBeNull();

      // Chunks já pedidos quando o mapa chega: o limite deles segue valendo, e o mapa fica.
      const w1 = new WorkerFalso();
      p = pedirPreparoDoBoot({ ...pedidoBase, criarWorker: () => w1, limiteMs: 1000 });
      await vi.advanceTimersByTimeAsync(10);
      expect(w1.recebidas).toHaveLength(2);
      w1.responder(ID_MAPA_BOOT, { dados: MAPA });
      await vi.advanceTimersByTimeAsync(1001);
      expect(w1.encerrado).toBe(true);
      await expect(p.mapa).resolves.toEqual(MAPA);
      await expect(p.dados).resolves.toBeNull();

      const formas = { plano: 1 }, resumo = { malhas: {} } as never, w2 = new WorkerFalso();
      p = pedirPreparoDoBoot({ ...pedidoBase, resumo: Promise.resolve(resumo), criarWorker: () => w2,
        guarda: guardaFalsa(new Map<string, unknown>([['mapa', { ...MAPA, mapa: { ...MAPA.mapa, montanha: formas } }], [`chunks ${JSON.stringify(resumo)}`, { chunks: CHUNKS, ms: 9 }]])) });
      await p.dados;
      expect(w2.recebidas).toEqual([{ semente: 42, formas }, { resumoFlora: resumo }, expect.objectContaining({ aquecer: true })]);
      // Uma fileira só: o Worker fica livre logo para a primeira troca.
      expect((w2.recebidas[2] as { chunks: unknown[] }).chunks).toHaveLength(5);

      // Longe da montanha as formas chegam depois da abertura, e a visita seguinte as lê.
      const guarda = guardaFalsa(new Map<string, unknown>([['mapa', MAPA]])), w3 = new WorkerFalso(), w4 = new WorkerFalso();
      pedirPreparoDoBoot({ ...pedidoBase, guarda, criarWorker: () => w3 }).guarda?.guardar('formas', formas as never);
      const q = pedirPreparoDoBoot({ ...pedidoBase, guarda, criarWorker: () => w4 });
      await expect(q.mapa).resolves.toEqual({ ...MAPA, formas });
      expect(w4.recebidas[0]).toEqual({ semente: 42, formas });
      q.largar();

      // B115: perto dela, as guardadas à parte (com as travessias) ganham das que vieram na janela.
      const comTravessias = { ...formas, travessias: [] }, w5 = new WorkerFalso();
      const perto = guardaFalsa(new Map<string, unknown>([['mapa', { ...MAPA, mapa: { ...MAPA.mapa, montanha: formas } }], ['formas', comTravessias]]));
      const r = pedirPreparoDoBoot({ ...pedidoBase, guarda: perto, criarWorker: () => w5 });
      expect((await r.mapa)?.formas).toEqual(comTravessias);
      expect(w5.recebidas[0]).toEqual({ semente: 42, formas: comTravessias });
      r.largar();
    } finally {
      vi.useRealTimers();
    }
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
      resposta?.({ data: { id: ID_BOOT, chunks: CHUNKS } } as MessageEvent);
      expect(p.entregarWorker()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
