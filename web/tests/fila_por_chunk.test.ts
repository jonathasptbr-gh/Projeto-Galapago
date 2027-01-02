import { describe, expect, it } from 'vitest';
import {
  CoordenadorFila,
  ANEL_GUARDA,
  ESPERA_BORDA_MS,
  ESPERA_CHUNK_MS,
  ESPERA_SALTO_MS,
  LOTE_CHUNKS,
  ORCAMENTO_SALTO_MS,
  MARGEM_NECESSARIA,
  MARGEM_PLANTIO,
  WORKER_ATRASADO_MS,
  FOLGA_ENTRE_TROCAS, QUADROS_ENTRE_TROCAS,
  QUADROS_PARADO,
  chunksDeOrigem,
  novoCoordenador,
  tempoAteRetanguloEm,
  type Caixa,
  type CenaFila,
  type ConteudoFila,
} from '../src/coordenador_fila';
import {
  PREFETCH_DISCORDANCIA_QUADROS,
  PREFETCH_ORCAMENTO_MS,
  PREFETCH_VIGIA_MS,
  PREFETCH_VIGIA_FOLGA_MS,
  PREFETCH_VIGIA_QUADROS,
  PX_CELULA,
  type JanelaTrocada,
  type OuvintePreparo,
  type PortaPreparo,
} from '../src/streaming_comum';
import type { MedicaoJanela } from '../src/mundo_chunks';
import type { DadosDoChunk, FonteChunk } from '../src/sim/mapa/dados_chunk';
import type { DadosChunks, PedidoPreparo } from '../src/prefetch_worker';
import type { Agua } from '../src/sim/agua';
import { ALTURA_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { GerenciadorJanela, preverSequencia } from '../src/sim/mapa/gerenciador';
import type { MapaGerado } from '../src/sim/mapa/janela';
import {
  ParesGuardados,
  TETO_PARES_WORKER,
  chaveDoPar,
  prepararJanela,
  type DadosJanelaPreparados,
} from '../src/sim/mapa/preparo';
import type { VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import type { Mundo } from '../src/sim/mundo';
import { ORCAMENTO } from '../src/sim/ritmo_quadros';
import type { Superficie } from '../src/sim/superficie';
import type { LoteGrama } from '../src/sim/grama_lote';
import { selosAlcancamChunk, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';

/**
 * L4 (2026-12-15) — O COORDENADOR DA FILA POR CHUNK: pedido antecipado (W1 e
 * W2), dados por chunk que sobrevivem à mudança de alvo, prioridade pela
 * pegada da câmera, troca com chunks fora da tela montando, último recurso de
 * um chunk por quadro, síncrono sem os dados da janela, vigia/B21, falha do
 * Worker, cratera e troca fatiada. Gerente REAL; relógio, Worker e cena falsos.
 */

const SEMENTE = 42;
const MARGEM_TESTE = 16;

const k = (cx: number, cz: number): string => `${cx},${cz}`;

function medicaoFalsa(): MedicaoJanela {
  return { terrenoMs: 0, relevoMs: 0, floraMs: 0, gramaMs: 0, marMs: 0, totalMs: 0, triangulosTerreno: 0, triangulosGrama: 0 };
}

function mapaFalso(origemX: number, origemZ: number): MapaGerado {
  return { origem: [origemX, origemZ], semente: SEMENTE, largura: LARGURA_JANELA, altura: ALTURA_JANELA } as unknown as MapaGerado;
}

class ConteudoFalso implements ConteudoFila {
  readonly medicao = medicaoFalsa();
  readonly progresso = 0;
  private feitos = 0;
  constructor(readonly mapa: MapaGerado) {}
  get janelaPronta(): boolean {
    return this.feitos >= 1;
  }
  passoJanela(): boolean {
    this.feitos++;
    return this.janelaPronta;
  }
  passo(): boolean {
    return true;
  }
}

interface ChunkFalso {
  temDados: boolean;
  feitos: number;
  /** Quantos selos os dados do Worker viram. */
  base?: number;
}

class CenaFalsa implements CenaFila<ConteudoFalso> {
  ultimaMedicao: MedicaoJanela | null = null;
  readonly vegetacao = { arvores: [] } as unknown as VegetacaoMapa;
  readonly chunks = new Map<string, ChunkFalso>();
  jobsPorChunk = 2;
  custoJob = 1;
  readonly preparados: ConteudoFalso[] = [];
  readonly aplicados: ConteudoFalso[] = [];
  readonly descartados: ConteudoFalso[] = [];
  readonly sincronos: MapaGerado[] = [];
  readonly montadosJa: string[] = [];
  readonly jobsPorQuadro: number[] = [];
  readonly ordensPasso: Array<Array<readonly [number, number]>> = [];
  protegidos: ReadonlySet<string> = new Set();
  /** Chunks na fila de refeitos de uma cratera. */
  readonly refeitos = new Set<string>();
  /** Os selos que a cena vê (os mesmos do coordenador). */
  edicoes: EdicaoRelevo[] = [];
  readonly soltos: string[] = [];
  /** Nenhum job roda (os chunks ficam com dados e sem começar). */
  jobsPausados = false;

  constructor(private readonly ordem: string[], private readonly relogio: { t: number }) {}

  refeitoPendente(cx: number, cz: number): boolean {
    return this.refeitos.has(k(cx, cz));
  }

  soltarDadosVelhos(cx: number, cz: number): boolean {
    const c = this.chunks.get(k(cx, cz));
    if (!c || c.feitos > 0 || !c.temDados) return false;
    if (!selosAlcancamChunk(this.edicoes, c.base ?? 0, cx, cz)) return false;
    c.temDados = false;
    c.base = undefined;
    this.soltos.push(k(cx, cz));
    return true;
  }

  montarTodos(origem: readonly [number, number]): void {
    for (const [cx, cz] of chunksDeOrigem(origem[0], origem[1])) this.chunks.set(k(cx, cz), { temDados: true, feitos: this.jobsPorChunk });
  }

  preparar(mapa: MapaGerado): ConteudoFalso {
    this.ordem.push('preparar');
    const c = new ConteudoFalso(mapa);
    this.preparados.push(c);
    return c;
  }

  aplicar(prep: ConteudoFalso): void {
    this.ordem.push('aplicar');
    this.aplicados.push(prep);
  }

  descartarConteudo(prep: ConteudoFalso): void {
    this.ordem.push('descartar');
    this.descartados.push(prep);
  }

  atualizar(mapa: MapaGerado): void {
    this.ordem.push('cena_sync');
    this.sincronos.push(mapa);
    this.montarTodos(mapa.origem);
  }

  garantirChunk(cx: number, cz: number, _fonte: FonteChunk, dados?: DadosDoChunk): boolean {
    const c = this.chunks.get(k(cx, cz));
    if (!c) {
      this.chunks.set(k(cx, cz), { temDados: !!dados, feitos: 0, base: dados?.baseSelos });
      return !!dados;
    }
    if (!dados || c.feitos > 0) return false;
    c.temDados = true;
    c.base = dados.baseSelos;
    return true;
  }

  chunkMontado(cx: number, cz: number): boolean {
    return (this.chunks.get(k(cx, cz))?.feitos ?? 0) >= this.jobsPorChunk;
  }

  chunkTemDados(cx: number, cz: number): boolean {
    const c = this.chunks.get(k(cx, cz));
    return !!c && (c.temDados || c.feitos > 0);
  }

  /** Chunks que esperam o Worker da montanha. */
  readonly esperam = new Set<string>();
  plantioEspera(cx: number, cz: number): boolean {
    return this.esperam.has(k(cx, cz));
  }

  passoChunks(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>, obrigatorio = true): number {
    this.ordensPasso.push([...ordem]);
    if (this.jobsPausados) return 0;
    const t0 = this.relogio.t;
    let jobs = 0;
    for (const [cx, cz] of ordem) {
      const c = this.chunks.get(k(cx, cz));
      if (!c || c.feitos >= this.jobsPorChunk || !(c.temDados || c.feitos > 0 || this.plantando.get(k(cx, cz)) === 0)) continue;
      while (c.feitos < this.jobsPorChunk) {
        // Como a cena de verdade: o job só começa se a estimativa dele cabe, menos o primeiro obrigatório.
        if ((jobs > 0 || !obrigatorio) && this.relogio.t - t0 + this.custoJob > orcamentoMs) {
          this.jobsPorQuadro.push(jobs);
          return jobs;
        }
        c.feitos++;
        this.relogio.t += this.custoJob;
        jobs++;
      }
    }
    this.jobsPorQuadro.push(jobs);
    return jobs;
  }

  /** B115: o plantio de cada chunk em `pedacosDoPlantio` pedaços; quais já se plantaram aqui, e quanto falta. */
  pedacosDoPlantio = 4;
  readonly plantando = new Map<string, number>();
  plantarAntes(cx: number, cz: number, _fonte: FonteChunk, orcamentoMs: number): boolean {
    const ch = k(cx, cz), falta = this.plantando.get(ch) ?? this.pedacosDoPlantio;
    if (!this.chunks.has(ch)) this.chunks.set(ch, { temDados: false, feitos: 0 });
    if (falta > 0) this.relogio.t += Math.min(orcamentoMs, this.custoJob);
    this.plantando.set(ch, Math.max(0, falta - 1));
    return falta <= 1;
  }

  montarChunkJa(cx: number, cz: number): void {
    this.montadosJa.push(k(cx, cz));
    const c = this.chunks.get(k(cx, cz));
    if (c) c.feitos = this.jobsPorChunk;
    else this.chunks.set(k(cx, cz), { temDados: false, feitos: this.jobsPorChunk });
  }

  guardarMapa(): void {
    // nada: a memória do mapa é da cena de verdade
  }

  protegerChunks(chaves: ReadonlySet<string>): void {
    this.protegidos = chaves;
  }
}

class PortaFalsa implements PortaPreparo {
  readonly pedidos: PedidoPreparo[] = [];
  encerrada = false;
  constructor(readonly ouvinte: OuvintePreparo) {}
  enviar(pedido: PedidoPreparo): void {
    this.pedidos.push(pedido);
  }
  encerrar(): void {
    this.encerrada = true;
  }
  /** Responde como o Worker: dados da janela só com `janela` (padrão true), e os chunks pedidos. */
  responder(p: PedidoPreparo, ms = 10): void {
    const gramaChunks = (p.chunks ?? []).map(([cx, cz]) => ({ cx, cz, lote: {} as LoteGrama }));
    if (p.soChunks || p.janela === false) {
      this.ouvinte.resposta({ id: p.id, chunks: { gramaChunks }, ms } as never);
      return;
    }
    const dados = {
      mapa: mapaFalso(p.origemX, p.origemZ),
      vegetacao: { arvores: [], origem: [p.origemX, p.origemZ] },
      gramaChunks,
      ms: {},
    } as unknown as DadosJanelaPreparados;
    this.ouvinte.resposta({ id: p.id, dados, ms });
  }
}

interface Opcoes {
  pos: [number, number];
  /** Meio-lado (células) da pegada em volta do corpo; ausente = sem pegada. */
  pegada?: number;
  /** RV1: deixa o aquecimento do socorro sem resposta (padrão: respondido e tirado da lista no boot). */
  semAquecer?: boolean;
}

function montar(opcoes: Opcoes) {
  const relogio = { t: 1000 };
  const ordem: string[] = [];
  const logs: Array<{ tag: string; dados: unknown }> = [];
  const shifts: Record<string, unknown>[] = [];
  const trocas: JanelaTrocada[] = [];
  const medidas: string[] = [];
  const pos = { x: opcoes.pos[0] * PX_CELULA, y: opcoes.pos[1] * PX_CELULA };
  const anterior = { x: pos.x, y: pos.y };
  const gerente = new GerenciadorJanela(0, 0, SEMENTE);
  const cena = new CenaFalsa(ordem, relogio);
  cena.montarTodos(gerente.origem);
  const portas: PortaFalsa[] = [];
  const emVolta = (r: number): Caixa => {
    const x = gerente.origem[0] + pos.x / PX_CELULA;
    const z = gerente.origem[1] + pos.y / PX_CELULA;
    return { x0: x - r, z0: z - r, x1: x + r, z1: z + r };
  };
  const estado = { falta: null as ((o: readonly [number, number]) => boolean) | null, caixaTela: null as Caixa | null, pegada: opcoes.pegada as number | undefined, caixa: null as Caixa | null };
  const coord = new CoordenadorFila<ConteudoFalso>({
    agora: () => relogio.t,
    gerente,
    cena,
    criarPorta: (ouvinte) => {
      const p = new PortaFalsa(ouvinte);
      portas.push(p);
      return p;
    },
    construir: {
      vegetacao: (mapa) => ({ arvores: [], origem: mapa.origem }) as unknown as VegetacaoMapa,
      mundo: (mapa) => {
        ordem.push('mundo');
        return { mapa } as unknown as Mundo;
      },
      superficie: (mapa) => ({ mapa }) as unknown as Superficie,
      agua: (mapa) => ({ mapa }) as unknown as Agua,
      extras: (mapa) => ({ extrasDe: mapa.origem }),
    },
    corpo: () => pos,
    corpoAnterior: () => anterior,
    edicoes: () => cena.edicoes,
    contarAlvos: () => 3,
    medir: (etapa) => medidas.push(etapa),
    margem: () => MARGEM_TESTE,
    pegada: () => {
      if (estado.caixa) return estado.caixa;
      return estado.pegada === undefined ? null : emVolta(estado.pegada);
    },
    tela: () => estado.caixaTela,
    falta: (o) => estado.falta?.(o) ?? false,
    efeitos: {
      rebasear: (dx, dz) => {
        ordem.push('rebase');
        pos.x -= dx * PX_CELULA;
        pos.y -= dz * PX_CELULA;
        anterior.x -= dx * PX_CELULA;
        anterior.y -= dz * PX_CELULA;
      },
      trocarJanela: (j) => {
        ordem.push('trocar');
        trocas.push(j);
      },
      refazerAlvos: () => ordem.push('alvos'),
      definirCopas: () => ordem.push('copas'),
      atualizarUrl: () => ordem.push('url'),
      registrarShift: (d) => {
        ordem.push('registro');
        shifts.push(d);
      },
    },
    log: {
      info: (tag, dados) => {
        logs.push({ tag, dados });
        if (tag === 'GALAPAGO_JANELA') ordem.push('log_janela');
      },
      aviso: (tag, dados) => logs.push({ tag, dados }),
    },
  });
  coord.iniciarPrefetch();
  // RV1: o aquecimento do socorro responde atrás da tela de carga (antes do 1º quadro).
  if (!opcoes.semAquecer && portas[1]) {
    const aq = portas[1].pedidos.splice(0);
    for (const p of aq) portas[1].responder(p);
  }
  const quadro = (dxPx = 0, dzPx = 0): void => {
    pos.x += dxPx;
    pos.y += dzPx;
    coord.atualizarJanela();
    coord.atualizarPrefetch();
    anterior.x = pos.x;
    anterior.y = pos.y;
  };
  // A porta da fila é a primeira; a segunda é a do socorro (AC18).
  const porta = (): PortaFalsa => portas[0];
  const socorro = (): PortaFalsa | undefined => portas[1];
  /** Responde o último pedido em aberto (o Worker é serial). */
  const responderUltimo = (): PedidoPreparo => {
    const p = porta().pedidos[porta().pedidos.length - 1];
    porta().responder(p);
    return p;
  };
  const doTag = (tag: string) => logs.filter((l) => l.tag === tag);
  return { coord, gerente, cena, relogio, ordem, logs, shifts, trocas, medidas, pos, estado, quadro, porta, socorro, portas, responderUltimo, doTag };
}

/** Os chunks novos da janela (16, 0) vistos da (0, 0): a coluna cx = 5. */
const COLUNA_LESTE = [0, 1, 2, 3, 4].map((cz) => k(5, cz));
const chavesDe = (p: PedidoPreparo): string[] => (p.chunks ?? []).map(([cx, cz]) => k(cx, cz));

describe('fila por chunk — regras puras', () => {
  it('preverSequencia: andando para leste, as trocas saem de 16 em 16 células', () => {
    const seq = preverSequencia(0, 0, 50, 40, { x: 0.5, z: 0 }, 16, 2);
    expect(seq.map((s) => s.origem)).toEqual([[16, 0], [32, 0]]);
    expect(seq[0].dx).toBe(TAMANHO_CHUNK);
    // 14 células até o disparo (64) a 0,5 por quadro; a seguinte, 16 depois.
    expect(seq[0].tempo).toBeCloseTo(28, 3);
    expect(seq[1].tempo).toBeCloseTo(60, 3);
  });

  it('preverSequencia: na diagonal o eixo que chega primeiro troca primeiro', () => {
    const seq = preverSequencia(0, 0, 60, 50, { x: 1, z: 1 }, 16, 3);
    // x dispara em 4 (64), z em 14 (64); depois x outra vez (16 após o 1º).
    expect(seq.map((s) => [s.dx, s.dz])).toEqual([[16, 0], [0, 16], [16, 0]]);
    expect(seq[2].origem).toEqual([32, 16]);
  });

  it('preverSequencia: parado, nenhuma troca', () => {
    expect(preverSequencia(0, 0, 40, 40, { x: 0, z: 0 }, 16, 2)).toEqual([]);
  });

  it('tempoAteRetanguloEm: quando a pegada andando alcança a caixa', () => {
    // O chunk (80, 32)–(96, 48).
    const ate = (r: Caixa, vx: number, vz: number): number => tempoAteRetanguloEm(80, 32, 96, 48, r, vx, vz);
    expect(ate({ x0: 40, z0: 34, x1: 70, z1: 46 }, 2, 0)).toBeCloseTo(5, 6);
    expect(ate({ x0: 85, z0: 34, x1: 90, z1: 46 }, 0, 0)).toBe(0);
    expect(ate({ x0: 40, z0: 0, x1: 70, z1: 10 }, 2, 0)).toBe(Infinity);
    expect(ate({ x0: 40, z0: 34, x1: 70, z1: 46 }, -1, 0)).toBe(Infinity);
  });

  it('preparo com o par guardado (mesma janela e selos) dá os mesmos chunks sem gerar o mapa', () => {
    const base = prepararJanela(16, 0, SEMENTE, [[5, 1]]);
    const outro = prepararJanela(16, 0, SEMENTE, [[5, 2], [5, 3]]);
    const comPar = prepararJanela(16, 0, SEMENTE, [[5, 2], [5, 3]], [], undefined, {
      par: { mapa: base.mapa, vegetacao: base.vegetacao },
    });
    expect(comPar.mapa).toBe(base.mapa);
    expect(comPar.gramaChunks).toEqual(outro.gramaChunks);
    expect(comPar.margens).toEqual(outro.margens);
    // Par de outra origem não serve: gera de novo.
    const longe = prepararJanela(32, 0, SEMENTE, [[6, 1]], [], undefined, { par: { mapa: base.mapa, vegetacao: base.vegetacao } });
    expect(longe.mapa).not.toBe(base.mapa);
    expect(longe.mapa.origem).toEqual([32, 0]);
  });

  it('novoCoordenador cria o coordenador da fila', () => {
    const m = montar({ pos: [40, 40] });
    const deps = (m.coord as unknown as { deps: never }).deps;
    expect(novoCoordenador(deps)).toBeInstanceOf(CoordenadorFila);
  });
});

describe('fila por chunk — Worker', () => {
  it('os chunks de um pedido são contíguos (4-vizinhos)', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    for (let i = 0; i < 4; i++) {
      const p = m.responderUltimo();
      const cs = p.chunks ?? [];
      for (let a = 1; a < cs.length; a++) {
        const vizinho = cs.slice(0, a).some((b) => Math.abs(b[0] - cs[a][0]) + Math.abs(b[1] - cs[a][1]) === 1);
        expect(vizinho).toBe(true);
      }
    }
  });

  it('prioridade pela pegada: o chunk que entra primeiro na tela vai no primeiro pedido', () => {
    const m = montar({ pos: [50, 40] });
    m.estado.caixa = { x0: 40, z0: 34, x1: 70, z1: 46 }; // só cruza a linha cz = 2 andando para leste
    m.quadro(8, 0);
    expect(chavesDe(m.porta().pedidos[0])[0]).toBe(k(5, 2));
    // Sem pegada, a distância ao corpo (empate → ordem da janela).
    const s = montar({ pos: [50, 40] });
    s.quadro(8, 0);
    expect(chavesDe(s.porta().pedidos[0])[0]).toBe(k(5, 0));
  });

  it('pede a próxima região assim que a resposta chega: dados de W1, os de W2 sozinhos, depois os chunks de W1, e os de W2', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0); // leste: W1 = (16, 0), W2 = (32, 0)
    const p1 = m.porta().pedidos[0];
    expect(m.porta().pedidos).toHaveLength(1);
    expect([p1.origemX, p1.origemZ, p1.janela, p1.estatico]).toEqual([16, 0, true, true]);
    expect(p1.chunks).toHaveLength(LOTE_CHUNKS);
    // Resposta → o próximo pedido sai NA HORA (sem quadro, sem troca).
    m.responderUltimo();
    expect(m.porta().pedidos).toHaveLength(2);
    const p2 = m.porta().pedidos[1];
    expect([p2.origemX, p2.origemZ, p2.janela, p2.estatico]).toEqual([32, 0, true, true]);
    expect(p2.chunks).toEqual([]);
    m.responderUltimo();
    // Os chunks que faltam de W1 (a coluna cx = 5) vêm antes dos de W2 (cx = 6),
    // que entram na tela depois andando para leste.
    const p3 = m.porta().pedidos[2];
    expect(p3.janela).toBe(false);
    expect(chavesDe(p3).every((c) => c.startsWith('5,'))).toBe(true);
    expect(m.coord.deslocamentos).toBe(0);
  });

  it('com pegada: os chunks que a troca para W1 exige vêm antes dos dados de W2', () => {
    const m = montar({ pos: [50, 40] });
    // A pegada já cruza a coluna nova de W1 (cx = 5, x 80–96) com a margem de 8.
    m.estado.caixa = { x0: 40, z0: 20, x1: 76, z1: 60 };
    m.quadro(8, 0); // leste: W1 = (16, 0), W2 = (32, 0)
    const p1 = m.porta().pedidos[0];
    expect([p1.origemX, p1.janela]).toEqual([16, true]);
    m.responderUltimo();
    const p2 = m.porta().pedidos[1];
    expect([p2.origemX, p2.janela]).toEqual([16, false]);
    expect(chavesDe(p2).every((c) => c.startsWith('5,'))).toBe(true);
    // Sem mais chunk exigido de W1 pela pegada, os dados de W2 sozinhos.
    for (let i = 0; i < 4; i++) {
      const ult = m.porta().pedidos[m.porta().pedidos.length - 1];
      if (ult.origemX === 32 && ult.janela) break;
      m.responderUltimo();
    }
    const w2 = m.porta().pedidos.find((p) => p.origemX === 32 && p.janela);
    expect(w2?.chunks).toEqual([]);
  });

  it('mudar o alvo não joga fora dados de chunk nem chunk montado', () => {
    const m = montar({ pos: [50, 50] });
    m.quadro(8, 0); // leste
    // Dados de W1 com 3 chunks, os dados de W2 sozinhos, e os 2 chunks que
    // faltam de W1 em lotes contíguos pela urgência: 1 + 1 (o (5,0) não é
    // vizinho do (5,4)).
    for (let i = 0; i < 4; i++) m.responderUltimo();
    for (let i = 0; i < 20; i++) m.quadro(0, 0);
    const comDados = COLUNA_LESTE.filter((c) => m.cena.chunkTemDados(...(c.split(',').map(Number) as [number, number])));
    expect(comDados).toHaveLength(5);
    // Vira para o sul: W1 = (0, 16); a janela (16, 0) sai, os chunks ficam.
    m.quadro(0, 8);
    expect(m.coord.origensEmPreparo.some(([x, z]) => x === 16 && z === 0)).toBe(false);
    expect(COLUNA_LESTE.every((c) => m.cena.chunks.get(c)?.temDados)).toBe(true);
    // Volta para leste: só os dados da janela são pedidos de novo, sem chunk.
    const n = m.porta().pedidos.length;
    m.quadro(8, 0);
    const daVolta = () => m.porta().pedidos.slice(n).find((p) => p.origemX === 16 && p.origemZ === 0);
    for (let i = 0; i < 10 && !daVolta(); i++) {
      m.responderUltimo();
      m.quadro(8, 0);
    }
    const volta = daVolta();
    expect(volta?.janela).toBe(true);
    expect(volta?.chunks).toEqual([]);
    expect(COLUNA_LESTE.every((c) => m.cena.chunks.get(c)?.temDados)).toBe(true);
  });

  it('o alvo muda com o pedido em voo: os dados de chunk da resposta ficam guardados', () => {
    const m = montar({ pos: [50, 50] });
    m.quadro(8, 0); // leste: pede (16, 0) com 3 chunks
    const p1 = m.porta().pedidos[0];
    m.quadro(0, 8); // sul: a janela (16, 0) sai
    expect(m.coord.origensEmPreparo.some(([x, z]) => x === 16 && z === 0)).toBe(false);
    m.porta().responder(p1);
    expect(m.coord.chunksGuardados).toBe(3);
    // De volta a leste: a janela é pedida de novo, os 3 chunks não.
    m.quadro(8, 0);
    const pedidos = () => m.porta().pedidos.slice(1).filter((p) => p.origemX === 16 && p.origemZ === 0);
    for (let i = 0; i < 10 && !pedidos().some((p) => p.janela); i++) {
      m.responderUltimo();
      m.quadro(8, 0);
    }
    const repetidos = pedidos().flatMap(chavesDe).filter((c) => chavesDe(p1).includes(c));
    expect(repetidos).toEqual([]);
    m.responderUltimo(); // os dados da janela (16, 0): a `Mundo` dela vira a fonte dos chunks
    for (let i = 0; i < 5; i++) m.quadro(0, 0);
    expect(chavesDe(p1).every((c) => m.cena.chunks.get(c)?.temDados)).toBe(true);
  });

  it('vigia de 15 s: avisa, não envia outro até o Worker responder, e a resposta atrasada serve', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    const p1 = m.porta().pedidos[0];
    m.relogio.t += PREFETCH_VIGIA_MS + 1;
    m.quadro(0, 0);
    m.relogio.t += PREFETCH_VIGIA_FOLGA_MS;
    for (let i = 1; i < PREFETCH_VIGIA_QUADROS; i++) m.quadro(0, 0);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toHaveLength(0);
    m.quadro(0, 0);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toHaveLength(1);
    for (let i = 0; i < 5; i++) m.quadro(0, 0);
    expect(m.porta().pedidos).toHaveLength(1);
    m.porta().responder(p1);
    // A janela recebeu os dados do pedido velho e o seguinte saiu.
    expect(m.coord.prefetch?.mapa?.origem).toEqual([16, 0]);
    expect(m.porta().pedidos).toHaveLength(2);
  });

  it('a página parada por mais que o prazo não acusa o Worker: a resposta chega nos quadros seguintes', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    const p1 = m.porta().pedidos[0];
    m.relogio.t += 6 * PREFETCH_VIGIA_MS;
    for (let i = 0; i < 20; i++) m.quadro(0, 0);
    m.porta().responder(p1);
    for (let i = 0; i < 5; i++) m.quadro(0, 0);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toHaveLength(0);
    expect(m.coord.prefetch?.mapa?.origem).toEqual([16, 0]);
  });

  it('falha do Worker: encerra, responde null às crateras e cai no síncrono na borda', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    const respostas: unknown[] = [];
    expect(m.coord.pedirChunks([0, 0], [[1, 1]], [], (d) => respostas.push(d))).toBe(true);
    m.porta().ouvinte.erro('quebrou');
    expect(m.coord.workerFalhou).toBe(true);
    expect(m.porta().encerrada).toBe(true);
    expect(respostas).toEqual([null]);
    expect(m.coord.pedirChunks([0, 0], [[1, 1]], [], () => {})).toBe(false);
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    expect(m.cena.sincronos).toHaveLength(1);
    expect(m.gerente.origem).toEqual([16, 0]);
  });

  it('cratera (pedirChunks) sai na hora com pedido de janela em voo e não duplica o da janela', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    const recebidos: unknown[] = [];
    m.coord.pedirChunks([0, 0], [[2, 2]], [], (d) => recebidos.push(d));
    expect(m.porta().pedidos).toHaveLength(2);
    const cratera = m.porta().pedidos[1];
    expect(cratera.id).toBeLessThan(0);
    expect(cratera.soChunks).toBe(true);
    m.porta().responder(cratera);
    expect(recebidos).toHaveLength(1);
    // O pedido de janela ainda está em voo: nada novo.
    expect(m.porta().pedidos).toHaveLength(2);
    m.porta().responder(m.porta().pedidos[0]);
    expect(m.porta().pedidos).toHaveLength(3);
  });
});

describe('fila por chunk — troca', () => {
  /** Corpo a leste com a janela (16, 0) com os dados e os 3 primeiros chunks. */
  function prepararLeste(pegada?: number) {
    const m = montar({ pos: [58, 40], pegada });
    m.quadro(2, 0);
    m.responderUltimo(); // janela + 3 chunks (o 2º pedido fica sem resposta)
    for (let i = 0; i < 30; i++) m.quadro(0, 0);
    return m;
  }

  it('troca com os chunks fora da tela ainda montando (os necessários estão)', () => {
    const m = prepararLeste(6);
    expect(m.coord.prefetch?.fase).toBe('pronto');
    m.quadro(6 * PX_CELULA, 0); // cruza o disparo (64)
    expect(m.gerente.origem).toEqual([16, 0]);
    expect(m.cena.aplicados).toHaveLength(1);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.shifts.at(-1)).toMatchObject({ prefetch: true, adiado: false });
    expect(m.shifts.at(-1)?.faltando).toBeGreaterThan(0);
  });

  it('sem pegada a troca espera os 25 chunks (como antes): adia', () => {
    const m = prepararLeste();
    expect(m.coord.prefetch?.fase).toBe('cena');
    m.quadro(6 * PX_CELULA, 0);
    expect(m.gerente.origem).toEqual([0, 0]);
    expect(m.coord.pendente).toEqual([16, 0]);
    expect(m.coord.adiamentos).toBe(1);
  });

  it('chunk da pegada sem dados espera o Worker; com eles, monta no orçamento; nada é calculado no quadro', () => {
    const m = prepararLeste(6);
    m.cena.custoJob = 2;
    m.quadro(6 * PX_CELULA, 0);
    m.estado.pegada = 40; // a câmera passa a ver a janela inteira
    m.cena.jobsPorQuadro.length = 0;
    for (let i = 0; i < 400 && chunksDeOrigem(16, 0).some(([cx, cz]) => !m.cena.chunkMontado(cx, cz)); i++) {
      const t = m.relogio.t;
      m.quadro(0, 0);
      // Um job que começa no fim do orçamento passa dele no máximo pelo próprio custo, na passada urgente e na de sempre.
      expect(m.relogio.t - t).toBeLessThanOrEqual(2 * (PREFETCH_ORCAMENTO_MS + 2));
      if (i % 3 === 2) m.responderUltimo();
    }
    expect(chunksDeOrigem(16, 0).every(([cx, cz]) => m.cena.chunkMontado(cx, cz))).toBe(true);
    expect(m.cena.montadosJa).toEqual([]);
  });

  it.each([['com o Worker calado', false], ['sem Worker', true]])('%s, o chunk da pegada se planta aqui em pedaços, no orçamento, e nenhum é montado de uma vez', (_, semWorker) => {
    const m = prepararLeste(6);
    m.quadro(6 * PX_CELULA, 0);
    expect(m.gerente.origem).toEqual([16, 0]);
    const falta = () => chunksDeOrigem(16, 0).filter(([cx, cz]) => !m.cena.chunkMontado(cx, cz));
    const semDados = falta().filter(([cx, cz]) => !m.cena.chunkTemDados(cx, cz)).map(([cx, cz]) => k(cx, cz));
    expect(semDados.length).toBeGreaterThanOrEqual(2);
    if (semWorker) m.porta().ouvinte.erro('quebrou');
    m.estado.pegada = 40; // a câmera passa a ver a janela inteira
    m.cena.custoJob = 3;
    let quadros = 0;
    for (; quadros < 200 && falta().length > 0; quadros++) {
      const t = m.relogio.t;
      m.quadro(0, 0);
      // O último job começa dentro do orçamento e passa dele no máximo pelo próprio custo.
      expect(m.relogio.t - t).toBeLessThanOrEqual(ORCAMENTO_SALTO_MS + 3);
    }
    expect(falta()).toEqual([]);
    // Até dois pedaços por quadro: o do plantio e a sobra.
    expect(2 * quadros).toBeGreaterThanOrEqual(semDados.length * m.cena.pedacosDoPlantio);
    expect([...m.cena.plantando.keys()]).toEqual(expect.arrayContaining(semDados));
    expect(m.cena.montadosJa).toEqual([]);
  });

  it('o chunk refeito por uma cratera, sem dados na pegada, espera o refeito até ESPERA_CHUNK_MS e só então é montado no quadro', () => {
    const m = montar({ pos: [40, 40], pegada: 20 });
    m.quadro(0, 0);
    m.cena.chunks.delete('3,2');
    m.cena.refeitos.add('3,2');
    m.quadro(0, 0);
    m.relogio.t += ESPERA_CHUNK_MS - 100;
    m.quadro(0, 0);
    expect(m.cena.montadosJa).toEqual([]);
    m.relogio.t += 200;
    m.quadro(0, 0);
    expect(m.cena.montadosJa).toEqual(['3,2']);
    expect(m.cena.plantando.size).toBe(0);
  });

  it('os dados do Worker que chegam com o plantio no meio são usados', () => {
    const m = prepararLeste(6);
    m.quadro(6 * PX_CELULA, 0);
    m.estado.pegada = 40;
    m.cena.pedacosDoPlantio = 1000;
    for (let i = 0; i < 5; i++) m.quadro(0, 0);
    const [chave, falta] = [...m.cena.plantando][0];
    expect(falta).toBeGreaterThan(900);
    for (let i = 0; i < 60; i++) { m.quadro(0, 0); m.responderUltimo(); }
    const [cx, cz] = chave.split(',').map(Number);
    expect(m.cena.chunkMontado(cx, cz)).toBe(true);
    expect(m.cena.montadosJa).toEqual([]);
  });

  it('com o pedido há mais de WORKER_ATRASADO_MS no Worker, o que a câmera alcança logo se planta com a sobra do quadro; antes disso, não', () => {
    // A pegada acaba 4 células antes da coluna de leste, dentro da margem; andando, alcança (4,2) e (4,3), e (4,1) não.
    const m = montar({ pos: [50, 40], pegada: 26 });
    for (const cz of [1, 2, 3]) m.cena.chunks.delete(k(4, cz));
    m.estado.caixa = { x0: 30, z0: 38, x1: 60, z1: 60 };
    const andar = 0.05 * PX_CELULA;
    m.quadro(andar, 0);
    m.quadro(andar, 0);
    expect(m.porta().pedidos.length).toBeGreaterThan(0);
    m.relogio.t += WORKER_ATRASADO_MS - 100;
    m.quadro(andar, 0);
    expect(m.cena.plantando.size).toBe(0);
    m.relogio.t += 200;
    m.quadro(andar, 0);
    // Um por vez, o que a câmera alcança primeiro.
    expect([...m.cena.plantando.keys()]).toEqual(['4,2']);
    for (let i = 0; i < 40; i++) m.quadro(0, 0);
    for (const cz of [1, 2, 3]) expect(m.cena.chunkMontado(4, cz)).toBe(true);
    expect(m.cena.montadosJa).toEqual([]);
  });

  /** Espia o plantio: o orçamento de cada chamada, com o relógio gasto por inteiro, como o `andar` de verdade, até `total` ms por chunk. */
  function plantioDeVerdade(m: ReturnType<typeof montar>, total: number) {
    const orcamentos: number[] = [], falta = new Map<string, number>();
    m.cena.plantarAntes = (cx, cz, _fonte, ms) => {
      const ch = k(cx, cz);
      if (!m.cena.chunks.has(ch)) m.cena.chunks.set(ch, { temDados: false, feitos: 0 });
      if ((falta.get(ch) ?? total) <= 0) return true;
      orcamentos.push(ms);
      const resta = (falta.get(ch) ?? total) - Math.max(ms, 1);
      m.relogio.t += Math.max(ms, 1);
      falta.set(ch, resta);
      m.cena.plantando.set(ch, Math.max(0, Math.ceil(resta)));
      return resta <= 0;
    };
    return { orcamentos, falta };
  }

  it('um plantio longo não segura o chunk com os dados, e nunca roda sem tempo', () => {
    const m = prepararLeste(6);
    m.quadro(6 * PX_CELULA, 0);
    expect(m.gerente.origem).toEqual([16, 0]);
    const { orcamentos } = plantioDeVerdade(m, 600);
    // A coluna de oeste tem os dados e está mais longe que a de leste, sem eles; as duas na pegada.
    const comDados: Array<[number, number]> = [[1, 0], [1, 1], [1, 2]];
    expect([0, 4].some((cz) => !m.cena.chunkTemDados(5, cz))).toBe(true);
    for (const [cx, cz] of comDados) m.cena.chunks.set(k(cx, cz), { temDados: true, feitos: 0 });
    m.cena.custoJob = 3;
    m.estado.pegada = 40;
    for (let i = 0; i < 20; i++) m.quadro(0, 0);
    for (const [cx, cz] of comDados) expect(m.cena.chunkMontado(cx, cz)).toBe(true);
    // Ainda no meio do primeiro.
    expect(m.cena.plantando.size).toBe(1);
    expect([...m.cena.plantando.values()][0]).toBeGreaterThan(300);
    expect(orcamentos.length).toBeGreaterThan(10);
    expect(Math.min(...orcamentos)).toBeGreaterThan(0);
    // E a montagem que gasta o quadro inteiro não segura o plantio: a parte dele vem antes.
    m.cena.chunks.set('1,0', { temDados: true, feitos: 0 });
    m.cena.passoChunks = (ms) => { m.relogio.t += Math.max(ms, 0); return 1; };
    orcamentos.length = 0;
    m.quadro(0, 0);
    expect(orcamentos).toEqual([ORCAMENTO_SALTO_MS - PREFETCH_ORCAMENTO_MS]);
    expect(m.cena.montadosJa).toEqual([]);
  });

  it('o plantio adiantado leva a sobra do quadro longe da pegada e o orçamento do salto a MARGEM_NECESSARIA dela; e deixa o refeito de lado', () => {
    const m = montar({ pos: [50, 40], pegada: 26 });
    m.cena.chunks.delete('4,2');
    m.cena.chunks.delete('4,3');
    m.cena.refeitos.add('4,2');
    const { orcamentos, falta } = plantioDeVerdade(m, 1000);
    m.estado.caixa = { x0: 30, z0: 38, x1: 64 - MARGEM_NECESSARIA - 1, z1: 60 };
    m.quadro(0, 0);
    m.quadro(0, 0);
    m.relogio.t += WORKER_ATRASADO_MS + 1;
    m.quadro(0, 0);
    expect(orcamentos).toEqual([PREFETCH_ORCAMENTO_MS]);
    m.estado.caixa.x1 += 2;
    m.quadro(0, 0);
    expect(orcamentos.reduce((a, b) => a + b, 0)).toBe(PREFETCH_ORCAMENTO_MS + ORCAMENTO_SALTO_MS);
    m.estado.caixa.x1 = 64 - MARGEM_PLANTIO - 1;
    m.quadro(0, 0);
    expect(orcamentos.reduce((a, b) => a + b, 0)).toBe(PREFETCH_ORCAMENTO_MS + ORCAMENTO_SALTO_MS);
    expect([...falta.keys()]).toEqual(['4,3']);
  });

  it('o Worker que atrasou continua atrasado no pedido seguinte, até responder a um no prazo', () => {
    const m = montar({ pos: [50, 40], pegada: 26 });
    for (const cz of [1, 2, 3]) m.cena.chunks.delete(k(4, cz));
    m.estado.caixa = { x0: 30, z0: 20, x1: 60, z1: 60 };
    const { orcamentos } = plantioDeVerdade(m, 1e6);
    m.cena.guardarMapa = () => {};
    m.quadro(0, 0);
    m.quadro(0, 0);
    expect(orcamentos).toEqual([]);
    m.relogio.t += WORKER_ATRASADO_MS + 1;
    // A resposta atrasada, sem o que falta: o pedido que sai em seguida já nasce atrasado.
    const responder = () => m.porta().ouvinte.resposta({ id: m.porta().pedidos.at(-1)!.id, ms: 1 } as never);
    responder();
    const antes = m.porta().pedidos.length;
    m.quadro(0, 0);
    m.quadro(0, 0);
    expect(m.porta().pedidos.length).toBeGreaterThanOrEqual(antes);
    expect(orcamentos.length).toBeGreaterThan(0);
    responder();
    m.quadro(0, 0);
    const n = orcamentos.length;
    m.quadro(0, 0);
    expect(orcamentos.length).toBe(n);
  });

  it('com a troca pendente, os chunks da janela nova se plantam sem olhar o relógio, e o quadro da troca não para o plantio', () => {
    const m = prepararLeste(40);
    const { orcamentos, falta } = plantioDeVerdade(m, 1e6);
    m.quadro(6 * PX_CELULA, 0);
    expect(m.coord.pendente).toEqual([16, 0]);
    m.quadro(0, 0);
    expect(falta.size).toBe(1);
    expect(Number([...falta.keys()][0].split(',')[0])).toBe(5);
    // Na borda, a troca sai à força depois de ESPERA_BORDA_MS.
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    for (let i = 0; i < 300 && m.gerente.origem[0] === 0; i++) {
      m.relogio.t += 16;
      const n = orcamentos.length;
      m.quadro(0, 0);
      expect(orcamentos.length).toBeGreaterThan(n);
    }
    expect(m.gerente.origem).toEqual([16, 0]);
  });

  it.each([['com o Worker atrasado', false], ['sem Worker', true]])('%s, o chunk plantado cedo se monta mesmo com um job maior que o orçamento, e a coluna inteira fica pronta antes da pegada', (_, semWorker) => {
    const m = montar({ pos: [50, 40], pegada: 26 });
    for (const cz of [1, 2, 3]) m.cena.chunks.delete(k(4, cz));
    m.estado.caixa = { x0: 30, z0: 20, x1: 50, z1: 60 };
    m.cena.custoJob = PREFETCH_ORCAMENTO_MS + 1;
    m.quadro(0, 0);
    m.quadro(0, 0);
    if (semWorker) m.porta().ouvinte.erro('quebrou');
    m.relogio.t += WORKER_ATRASADO_MS + 1;
    for (let i = 0; i < 60; i++) m.quadro(0, 0);
    for (const cz of [1, 2, 3]) expect(m.cena.chunkMontado(4, cz)).toBe(true);
    expect(m.cena.montadosJa).toEqual([]);
  });

  it('o quadro em que o plantio adiantado acaba não leva também um job inteiro; ele vai no seguinte', () => {
    const m = montar({ pos: [50, 40], pegada: 26 });
    m.cena.chunks.delete('4,2');
    m.estado.caixa = { x0: 30, z0: 20, x1: 50, z1: 60 };
    plantioDeVerdade(m, 2 * PREFETCH_ORCAMENTO_MS);
    m.cena.custoJob = PREFETCH_ORCAMENTO_MS + 3;
    m.quadro(0, 0);
    m.quadro(0, 0);
    m.relogio.t += WORKER_ATRASADO_MS + 1;
    const ms = [0, 1, 2, 3].map(() => { const t = m.relogio.t; m.quadro(0, 0); return m.relogio.t - t; });
    expect(ms).toEqual([PREFETCH_ORCAMENTO_MS, PREFETCH_ORCAMENTO_MS, m.cena.custoJob, m.cena.custoJob]);
    expect(m.cena.chunkMontado(4, 2)).toBe(true);
  });

  it('no quadro da troca, o plantio de quem está longe da pegada espera o seguinte, e nada se monta', () => {
    const m = prepararLeste(6), passos: number[] = [], passo = m.cena.passoChunks.bind(m.cena);
    m.cena.passoChunks = (ms, ordem, ob) => { passos.push(ms); return passo(ms, ordem, ob); };
    const { orcamentos } = plantioDeVerdade(m, 1e6);
    // Já com o Worker atrasado: a coluna 5 (em 80) fica além da MARGEM_NECESSARIA e aquém da MARGEM_PLANTIO.
    m.relogio.t += WORKER_ATRASADO_MS + 1;
    m.estado.caixa = { x0: 50, z0: 0, x1: 80 - MARGEM_NECESSARIA - 2, z1: 80 };
    passos.length = 0;
    m.quadro(6 * PX_CELULA, 0);
    expect(m.gerente.origem).toEqual([16, 0]);
    expect([passos.length, orcamentos.length]).toEqual([0, 0]);
    m.quadro(0, 0);
    expect(orcamentos.length).toBeGreaterThan(0);
  });

  it('o chunk que espera o Worker da montanha não segura os outros, nem na margem nem na pegada; na tela, não espera', () => {
    for (const x1 of [50, 70]) {
      const m = montar({ pos: [50, 40], pegada: 26 });
      for (const cz of [1, 2, 3]) m.cena.chunks.delete(k(4, cz));
      m.cena.esperam.add('4,2');
      m.estado.caixa = { x0: 30, z0: 20, x1, z1: 60 };
      m.quadro(0, 0);
      m.quadro(0, 0);
      m.relogio.t += WORKER_ATRASADO_MS + 1;
      for (let i = 0; i < 60; i++) m.quadro(0, 0);
      expect([1, 2, 3].map((cz) => m.cena.chunkMontado(4, cz))).toEqual([true, false, true]);
      expect(m.cena.montadosJa).toEqual([]);
      m.estado.caixaTela = m.estado.caixa = { x0: 30, z0: 20, x1: 70, z1: 60 };
      m.quadro(0, 0);
      expect(m.cena.montadosJa).toEqual(['4,2']);
    }
  });

  it('sem Worker, o plantio perto da pegada ganha o orçamento do salto; só com a troca pendente, leva a sobra; e o fim dele também se mede', () => {
    const m = montar({ pos: [50, 40], pegada: 26 });
    m.cena.chunks.delete('4,2');
    m.estado.caixa = { x0: 30, z0: 20, x1: 60, z1: 60 };
    const { orcamentos } = plantioDeVerdade(m, 12);
    m.quadro(0, 0);
    m.quadro(0, 0);
    m.porta().ouvinte.erro('quebrou');
    m.quadro(0, 0);
    expect(orcamentos.reduce((a, b) => a + b, 0)).toBe(ORCAMENTO_SALTO_MS);
    m.medidas.length = 0;
    m.cena.jobsPausados = true;
    m.cena.passoChunks = () => 0;
    const n = orcamentos.length;
    const passos = (): number => m.medidas.filter((e) => e === 'prep_passo').length;
    m.quadro(0, 0);
    expect(orcamentos.length).toBe(n + 1);
    expect(m.cena.plantando.get('4,2')).toBe(0);
    // O passo do urgente e o último pedaço do plantio.
    expect(passos()).toBeGreaterThanOrEqual(2);

    const p = prepararLeste(6);
    p.estado.pegada = 40;
    p.quadro(6 * PX_CELULA, 0);
    expect(p.coord.pendente).toEqual([16, 0]);
    p.estado.caixa = { x0: 40, z0: 0, x1: 76, z1: 80 };
    const daPendente = plantioDeVerdade(p, 1e6);
    p.quadro(0, 0);
    expect(p.coord.pendente).toEqual([16, 0]);
    expect(daPendente.orcamentos.length).toBeGreaterThan(0);
    expect(daPendente.orcamentos.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(PREFETCH_ORCAMENTO_MS);
  });

  it('na espera da borda, a montagem ganha o orçamento do salto', () => {
    const m = montar({ pos: [40, 40], pegada: 20 });
    const orcamentos: number[] = [], passo = m.cena.passoChunks.bind(m.cena);
    m.cena.passoChunks = (ms, ordem) => { orcamentos.push(ms); return passo(ms, ordem); };
    for (let i = 0; i < 5; i++) m.quadro(0.05, 0);
    m.responderUltimo();
    m.cena.jobsPausados = true;
    m.quadro(0, 0);
    expect(Math.max(...orcamentos)).toBeLessThanOrEqual(PREFETCH_ORCAMENTO_MS);
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    orcamentos.length = 0;
    m.quadro(0, 0);
    m.quadro(0, 0);
    expect(Math.max(...orcamentos)).toBeGreaterThan(PREFETCH_ORCAMENTO_MS);
  });

  it('o que já aparece na tela não espera: monta no quadro, com ou sem dados, antes de um da folga mais perto dela', () => {
    const m = montar({ pos: [40, 40], pegada: 6 });
    m.quadro(0, 0);
    // Faltam três: (1,2) perto dela e só na folga; (4,1) e (4,2) na tela, um com os dados e o outro sem.
    m.cena.chunks.delete('1,2');
    m.cena.chunks.delete('4,2');
    m.cena.chunks.set('4,1', { temDados: true, feitos: 0 });
    m.estado.caixa = { x0: 0, z0: 0, x1: 80, z1: 80 };
    m.estado.caixaTela = { x0: 34, z0: 0, x1: 80, z1: 80 };
    m.quadro(0, 0);
    m.quadro(0, 0);
    expect([...m.cena.montadosJa].sort()).toEqual(['4,1', '4,2']);
    expect(m.cena.chunkMontado(1, 2)).toBe(false);
  });

  it('o prazo de um salto começa nele: nem uma espera velha na borda nem outro salto o gastam', () => {
    const m = montar({ pos: [40, 40], pegada: 20 });
    m.quadro(0, 0);
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0); // espera na borda
    m.quadro(40 * PX_CELULA - m.pos.x, 0); // voltou ao miolo
    // O Worker responde a tudo (o vigia dele, de 15 s, é outra história), menos à janela do salto.
    const passar = (ms: number): void => {
      for (let t = 0; t < ms; t += 1000) {
        m.responderUltimo();
        for (const p of m.socorro()?.pedidos.splice(0) ?? []) m.socorro()!.responder(p);
        m.relogio.t += 1000;
        m.quadro(0, 0);
      }
    };
    passar(ESPERA_SALTO_MS * 2);
    m.cena.jobsPausados = true; // a janela chega, os chunks dela não ficam prontos
    m.quadro(400 * PX_CELULA, 0);
    expect(m.coord.salto).toBe(true);
    passar(ESPERA_SALTO_MS * 0.7);
    m.quadro(0, 400 * PX_CELULA); // outro, no meio do primeiro
    passar(ESPERA_SALTO_MS * 0.7);
    expect(m.coord.salto).toBe(true);
    expect(m.cena.sincronos).toHaveLength(0);
  });

  it('borda da Mundo com os dados da janela: troca forçada (não o síncrono inteiro)', () => {
    const m = prepararLeste();
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([16, 0]);
    expect(m.shifts.at(-1)).toMatchObject({ prefetch: true, forcada: true });
  });

  describe('R47: a janela lê o plano de uma montanha que outro Worker ainda faz', () => {
    const pedidas = (m: ReturnType<typeof montar>): string[] => m.portas.flatMap((p) => p.pedidos).map((p) => `${p.origemX},${p.origemZ}`);

    it('andando: a janela não se pede nem se faz no quadro, e ela espera na borda o tempo que for; o plano chega e a troca sai preparada', () => {
      const m = montar({ pos: [58, 40] });
      m.estado.falta = ([x]) => x > 0;
      m.quadro(2, 0);
      m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
      for (let i = 0; i < 40; i++) { m.relogio.t += 1000; m.quadro(0, 0); }
      expect(pedidas(m)).toEqual([]);
      expect(m.cena.sincronos).toHaveLength(0);
      expect(m.gerente.origem).toEqual([0, 0]);
      m.estado.falta = null;
      for (let i = 0; i < 40 && m.gerente.origem[0] === 0; i++) {
        for (const p of m.portas) for (const q of [...p.pedidos]) p.responder(q);
        m.relogio.t += 16;
        m.quadro(0, 0);
      }
      expect(m.gerente.origem).toEqual([16, 0]);
      expect(m.cena.sincronos).toHaveLength(0);
    });

    it('num salto: a tela de espera fica até o plano chegar, e o prazo do salto só conta daí', () => {
      const m = montar({ pos: [40, 40], pegada: 20 });
      m.quadro(0, 0);
      m.estado.falta = ([x]) => x > 200;
      m.quadro(400 * PX_CELULA, 0);
      for (let t = 0; t < ESPERA_SALTO_MS * 3; t += 1000) { m.relogio.t += 1000; m.quadro(0, 0); expect(m.coord.salto).toBe(true); }
      expect(pedidas(m).filter((o) => Number(o.split(',')[0]) > 200)).toEqual([]);
      expect(m.cena.sincronos).toHaveLength(0);
      m.estado.falta = null;
      m.relogio.t += ESPERA_SALTO_MS * 0.9;
      m.quadro(0, 0);
      expect(m.coord.salto).toBe(true);
      expect(pedidas(m).some((o) => Number(o.split(',')[0]) > 200)).toBe(true);
    });

    it('a seguinte à seguinte espera, e a seguinte segue', () => {
      const m = montar({ pos: [50, 40] });
      m.estado.falta = ([x]) => x > 16;
      m.quadro(8, 0);
      for (let i = 0; i < 12; i++) { m.responderUltimo(); m.quadro(0, 0); }
      expect(new Set(pedidas(m))).toEqual(new Set(['16,0']));
    });
  });

  it('borda da Mundo com o pedido da janela em voo: espera ali (sem síncrono) até ESPERA_BORDA_MS', () => {
    const m = montar({ pos: [58, 40] });
    m.quadro(2, 0); // o pedido da janela sai e não volta
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([0, 0]);
    expect(m.coord.pendente).toEqual([16, 0]);
    expect(m.doTag('GALAPAGO_ESPERA_BORDA')).toHaveLength(1);
    // O pedido em voo na fila é o da própria janela: o socorro não repete.
    expect(m.socorro()?.pedidos ?? []).toHaveLength(0);
    m.relogio.t += ESPERA_BORDA_MS / 2;
    m.quadro(0, 0);
    expect(m.cena.sincronos).toHaveLength(0);
    // Passou do teto: o último recurso de antes.
    m.relogio.t += ESPERA_BORDA_MS;
    m.quadro(0, 0);
    expect(m.cena.sincronos).toHaveLength(1);
    expect(m.gerente.origem).toEqual([16, 0]);
    // RV1: o registro diz quanto esperou e que mesmo assim caiu no síncrono.
    const s = m.shifts.at(-1)!;
    expect(s).toMatchObject({ prefetch: false, adiado: false, sincAposEspera: true });
    expect(s.espera as number).toBeGreaterThan(ESPERA_BORDA_MS);
    expect(s.espera as number).toBeLessThanOrEqual(ESPERA_BORDA_MS * 1.5 + 1);
  });

  it('no salto (o corpo posto fora da Mundo) a troca espera a janela e os chunks que a câmera vê, sem nada síncrono', () => {
    const m = montar({ pos: [40, 40], pegada: 20 });
    m.quadro(0, 0);
    expect(m.coord.salto).toBe(false);
    m.pos.x += 200 * PX_CELULA;
    m.pos.y -= 130 * PX_CELULA;
    expect(m.coord.salto).toBe(true);
    let quadros = 0;
    for (; m.coord.salto && quadros < 400; quadros++) {
      m.relogio.t += 16;
      m.quadro(0, 0);
      if (quadros % 5 !== 4) continue;
      m.responderUltimo();
      for (const p of m.socorro()!.pedidos.splice(0)) m.socorro()!.responder(p);
    }
    expect(m.coord.salto).toBe(false);
    expect(m.trocas).toHaveLength(1); // direto, por longe que seja
    // Na troca, tudo o que a câmera vê já está montado, e com os dados do Worker.
    const [ox, oz] = m.gerente.origem;
    const x = ox + m.pos.x / PX_CELULA, z = oz + m.pos.y / PX_CELULA, perto = (a: number, c: number): boolean => c * 16 < a + 20 && c * 16 + 16 > a - 20;
    for (const [cx, cz] of chunksDeOrigem(ox, oz)) {
      if (perto(x, cx) && perto(z, cz)) expect(m.cena.chunkMontado(cx, cz)).toBe(true);
    }
    expect(m.cena.montadosJa).toEqual([]);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.shifts.at(-1)).toMatchObject({ prefetch: true, adiado: false });
    expect(m.shifts.at(-1)).not.toHaveProperty('forcada');
  });

  it('o salto sem Worker, ou passado ESPERA_SALTO_MS, não prende o jogo: sai pelo caminho da borda', () => {
    const m = montar({ pos: [40, 40], pegada: 20 });
    m.pos.x += 200 * PX_CELULA;
    m.quadro(0, 0);
    expect(m.coord.salto).toBe(true);
    m.relogio.t += ESPERA_SALTO_MS + 1;
    expect(m.coord.salto).toBe(false);
    m.quadro(0, 0);
    expect(m.cena.sincronos).toHaveLength(1);
    const n = montar({ pos: [40, 40], pegada: 20 });
    n.porta().ouvinte.erro('quebrou');
    n.pos.x += 200 * PX_CELULA;
    expect(n.coord.salto).toBe(false);
    n.quadro(0, 0);
    expect(n.cena.sincronos).toHaveLength(1);
  });

  it('o teto da espera na borda cabe no socorro frio (~0,6–0,7 s no Node, ~2–3× no celular) e não passa de 2 s', () => {
    // Teto + o síncrono (~1,8 s) é o pior caso: com 4 s eram ~5,8 s parado.
    expect(ESPERA_BORDA_MS).toBeGreaterThanOrEqual(1500);
    expect(ESPERA_BORDA_MS).toBeLessThanOrEqual(2000);
  });

  it('a troca sem espera na borda (Worker caído) não marca espera nem síncrono depois dela', () => {
    const m = montar({ pos: [58, 40] });
    m.quadro(2, 0);
    m.porta().ouvinte.erro('quebrou');
    m.socorro()?.ouvinte.erro('quebrou');
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    expect(m.cena.sincronos).toHaveLength(1);
    expect(m.ordem).toContain('cena_sync');
    expect(m.gerente.origem).toEqual([16, 0]);
    expect(m.shifts.at(-1)).not.toHaveProperty('espera');
    expect(m.shifts.at(-1)).not.toHaveProperty('sincAposEspera');
  });

  it('troca pendente com a fila ocupada em chunks: o socorro pede os dados da janela e a troca sai sem síncrono', () => {
    const m = montar({ pos: [40, 40] });
    m.quadro(8, 0); // andando para leste: W1 = (16, 0)
    m.responderUltimo(); // dados de W1 + chunks
    m.responderUltimo(); // dados de W2 sozinhos; o pedido seguinte (chunks) fica em voo
    expect(m.porta().pedidos.at(-1)?.janela).toBe(false);
    // Vira para o sul perto do disparo de baixo: a troca pendente é outra janela.
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA); // cruza o disparo sul (64): pendente (0, 16)
    expect(m.coord.pendente).toEqual([0, 16]);
    const s = m.socorro()!;
    expect(s.pedidos).toHaveLength(1);
    const ps = s.pedidos[0];
    expect([ps.origemX, ps.origemZ, ps.janela, ps.estatico, ps.chunks]).toEqual([0, 16, true, true, []]);
    expect(m.doTag('GALAPAGO_SOCORRO').filter((l) => !('aquecido' in (l.dados as object)))).toHaveLength(1);
    // A fila não pede os dados da mesma janela (já pedidos pelo socorro).
    expect(m.porta().pedidos.filter((p) => p.janela && p.origemX === 0 && p.origemZ === 16)).toHaveLength(0);
    s.responder(ps);
    // Até a borda de baixo, quadro a quadro: a fase `dados` e a janela andam no orçamento.
    for (let i = 0; i < 40 && m.gerente.origem[1] === 0; i++) m.quadro(0, PX_CELULA / 2);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([0, 16]);
  });

  it('a pendente vira outra janela com o socorro em voo: ele larga o pedido e pede a nova; a resposta tardia não se perde', () => {
    const m = montar({ pos: [40, 40] });
    m.quadro(8, 0); // andando para leste: W1 = (16, 0)
    m.responderUltimo(); // dados de W1 + chunks; o pedido seguinte (dados de W2) fica em voo
    // Vira para o sul: pendente (0, 16), o socorro pede os dados dela.
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA);
    expect(m.coord.pendente).toEqual([0, 16]);
    const s = m.socorro()!;
    expect(s.pedidos).toHaveLength(1);
    const sul = s.pedidos[0];
    // Antes da resposta, vira para oeste: a pendente passa a ser (−16, 0).
    m.pos.x = 17 * PX_CELULA;
    m.pos.y = 40 * PX_CELULA;
    m.quadro(-2 * PX_CELULA, 0);
    m.quadro(0, 0);
    expect(m.coord.pendente).toEqual([-16, 0]);
    // O socorro largou o pedido do sul e já pediu o oeste (não ficou só a fila serial).
    expect(s.pedidos).toHaveLength(2);
    const oeste = s.pedidos[1];
    expect([oeste.origemX, oeste.origemZ, oeste.janela, oeste.chunks]).toEqual([-16, 0, true, []]);
    expect(m.doTag('GALAPAGO_SOCORRO').some((l) => (l.dados as { largou?: number[] }).largou?.join() === '0,16')).toBe(true);
    // A fila não repete o pedido do oeste.
    expect(m.porta().pedidos.filter((p) => p.janela && p.origemX === -16 && p.origemZ === 0)).toHaveLength(0);
    // A resposta tardia do sul (o Worker é serial: vem antes) não é tomada pela do oeste…
    s.responder(sul);
    m.quadro(0, 0);
    expect(s.pedidos).toHaveLength(2);
    // …e vai à janela do sul (ou às órfãs). A do oeste chega e a troca sai sem síncrono.
    expect(m.porta().pedidos.filter((p) => p.janela && p.origemX === 0 && p.origemZ === 16)).toHaveLength(0);
    s.responder(oeste);
    for (let i = 0; i < 40 && m.gerente.origem[0] === 0; i++) m.quadro(-PX_CELULA / 2, 0);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([-16, 0]);
  });

  it('o aquecimento do socorro no boot é descartado sem efeito no estado (mesmo chegando com um pedido real em voo)', () => {
    const m = montar({ pos: [40, 40], semAquecer: true });
    const s = m.socorro()!;
    // No boot: um pedido só, da janela atual, marcado `aquecer` (o Worker responde só o tempo).
    expect(s.pedidos).toHaveLength(1);
    const aq = s.pedidos[0];
    expect([aq.origemX, aq.origemZ, aq.aquecer, aq.janela, aq.estatico, aq.chunks]).toEqual([0, 0, true, true, true, []]);
    // A fila não recebeu nada por causa dele.
    expect(m.porta().pedidos).toHaveLength(0);
    const interno = m.coord as unknown as {
      orfas: Map<string, unknown>;
      socorroLargados: Map<number, unknown>;
      emVooSocorro: { id: number; origem: number[] } | null;
      aquecendoSocorro: number | null;
      _emVoo: number;
    };
    // Uma troca pendente com a fila ocupada: o pedido real do socorro sai atrás do aquecimento.
    m.quadro(8, 0);
    m.responderUltimo();
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA);
    expect(s.pedidos).toHaveLength(2);
    const real = s.pedidos[1];
    expect([real.origemX, real.origemZ, real.aquecer]).toEqual([0, 16, undefined]);
    const janelasAntes = m.coord.janelasEmPreparo().map((j) => j.mapa.origem);
    const emVoo = interno._emVoo;
    // A resposta do aquecimento chega (pior caso: com dados, como a porta falsa responde).
    s.responder(aq);
    expect(interno.aquecendoSocorro).toBeNull();
    expect(interno.orfas.size).toBe(0);
    expect(interno.socorroLargados.size).toBe(0);
    expect(interno.emVooSocorro?.id).toBe(real.id);
    expect(interno._emVoo).toBe(emVoo);
    expect(m.coord.janelasEmPreparo().map((j) => j.mapa.origem)).toEqual(janelasAntes);
    expect(m.doTag('GALAPAGO_SOCORRO').some((l) => 'aquecido' in (l.dados as object))).toBe(true);
    // O pedido real segue valendo: a troca sai pelo socorro, sem síncrono.
    s.responder(real);
    for (let i = 0; i < 40 && m.gerente.origem[1] === 0; i++) m.quadro(0, PX_CELULA / 2);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([0, 16]);
  });

  it('a pendente volta à janela largada ainda em voo: o socorro retoma o pedido, sem repetir', () => {
    const m = montar({ pos: [40, 40] });
    m.quadro(8, 0);
    m.responderUltimo();
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA); // pendente (0, 16)
    m.pos.x = 17 * PX_CELULA;
    m.pos.y = 40 * PX_CELULA;
    m.quadro(-2 * PX_CELULA, 0);
    m.quadro(0, 0); // pendente (−16, 0): o sul largado
    const s = m.socorro()!;
    expect(s.pedidos).toHaveLength(2);
    // De volta ao sul antes de qualquer resposta.
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA);
    m.quadro(0, 0);
    expect(m.coord.pendente).toEqual([0, 16]);
    expect(s.pedidos).toHaveLength(2);
    // As respostas chegam em ordem; a do sul leva a troca sem o síncrono.
    s.responder(s.pedidos[0]);
    s.responder(s.pedidos[1]);
    for (let i = 0; i < 40 && m.gerente.origem[1] === 0; i++) m.quadro(0, PX_CELULA / 2);
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([0, 16]);
  });

  it('o socorro cai com um pedido largado em voo: a janela dele volta a poder ser pedida', () => {
    const m = montar({ pos: [40, 40] });
    m.quadro(8, 0);
    m.responderUltimo();
    m.pos.x = 50 * PX_CELULA;
    m.pos.y = 63 * PX_CELULA;
    m.quadro(0, 2 * PX_CELULA); // pendente (0, 16): socorro pede
    m.pos.x = 17 * PX_CELULA;
    m.pos.y = 40 * PX_CELULA;
    m.quadro(-2 * PX_CELULA, 0);
    m.quadro(0, 0); // pendente (−16, 0): o sul fica largado
    expect(m.socorro()!.pedidos).toHaveLength(2);
    // O socorro trava: o vigia (15 s) o tira e solta o voo atual e o largado.
    m.relogio.t += 16_000;
    for (let i = 0; i <= PREFETCH_VIGIA_QUADROS; i++) m.quadro(0, 0);
    expect(m.socorro()!.encerrada).toBe(false);
    m.relogio.t += PREFETCH_VIGIA_FOLGA_MS;
    m.quadro(0, 0);
    expect(m.doTag('GALAPAGO_SOCORRO').some((l) => (l.dados as { erro?: string }).erro === 'pedido sem resposta em 15 s')).toBe(true);
    expect(m.socorro()!.encerrada).toBe(true);
    // As janelas não ficam presas como "pedidas" sem pedido: a fila (respondendo
    // o que tem em aberto) pede o oeste e a troca sai sem o síncrono.
    const respondidos = new Set<number>();
    for (let i = 0; i < 60 && m.gerente.origem[0] === 0; i++) {
      for (const p of m.porta().pedidos) {
        if (respondidos.has(p.id)) continue;
        respondidos.add(p.id);
        m.porta().responder(p);
      }
      m.quadro(-PX_CELULA / 4, 0);
    }
    expect(m.porta().pedidos.some((p) => p.janela !== false && !p.soChunks && p.origemX === -16 && p.origemZ === 0)).toBe(true);
    expect(m.gerente.origem).toEqual([-16, 0]);
    expect(m.cena.sincronos).toHaveLength(0);
  });

  it('dados de janela que chegam com ela fora dos alvos ficam guardados e voltam sem pedido novo', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0); // W1 = (16, 0): o pedido dos dados sai
    const p1 = m.porta().pedidos[0];
    expect([p1.origemX, p1.origemZ, p1.janela]).toEqual([16, 0, true]);
    // Para longe da borda leste por mais de 60 quadros: a janela sai dos alvos.
    m.pos.x = 40 * PX_CELULA;
    m.pos.y = 40 * PX_CELULA;
    for (let i = 0; i < 80; i++) m.quadro(0, 0);
    expect(m.coord.janelasEmPreparo()).toHaveLength(0);
    m.porta().responder(p1); // a resposta chega sem a janela
    const antesDoRetorno = m.porta().pedidos.length;
    m.pos.x = 50 * PX_CELULA;
    m.quadro(8, 0); // de volta: W1 = (16, 0) com os dados guardados
    expect(m.coord.janelasEmPreparo().map((j) => j.mapa.origem)).toContainEqual([16, 0]);
    expect(m.porta().pedidos.slice(antesDoRetorno).filter((p) => p.janela && p.origemX === 16)).toHaveLength(0);
  });

  it('troca fatiada: copas, URL e o log grande nos quadros seguintes, um por quadro', () => {
    const m = prepararLeste(6);
    m.ordem.length = 0;
    m.quadro(6 * PX_CELULA, 0);
    const naTroca = m.ordem.filter((o) => o !== 'mundo' && o !== 'preparar' && o !== 'descartar');
    expect(naTroca).toEqual(['rebase', 'trocar', 'alvos', 'aplicar', 'registro']);
    m.ordem.length = 0;
    m.quadro(0, 0);
    expect(m.ordem).toContain('copas');
    expect(m.ordem).not.toContain('url');
    m.ordem.length = 0;
    m.quadro(0, 0);
    expect(m.ordem).toContain('url');
    m.ordem.length = 0;
    m.quadro(0, 0);
    expect(m.ordem).toContain('log_janela');
    expect(m.coord.fatiasPendentes).toBe(0);
  });

  it.each([60, 30])('no quadro da troca nenhuma obra da janela seguinte; ela recomeça no próximo (em %i quadros)', (limite) => {
    ORCAMENTO.vezes = 60 / limite;
    const m = prepararLeste(6);
    m.responderUltimo();
    m.cena.ordensPasso.length = m.ordem.length = 0;
    const obra = (): number => m.cena.ordensPasso.length + m.ordem.filter((o) => o === 'mundo' || o === 'preparar').length;
    m.quadro(6 * PX_CELULA, 0);
    expect(m.gerente.origem).toEqual([16, 0]);
    expect(obra()).toBe(0);
    m.quadro(0, 0);
    expect(obra()).toBeGreaterThan(0);
    ORCAMENTO.vezes = 1;
  });

  it('o chunk urgente (na folga da pegada, com os dados) sobe mesmo no quadro da troca', () => {
    const m = prepararLeste();
    m.cena.chunks.set('3,2', { temDados: true, feitos: 0 });
    m.estado.caixa = { x0: 50, z0: 34, x1: 60, z1: 44 };
    m.cena.jobsPausados = true;
    m.quadro((LARGURA_JANELA - 1) * PX_CELULA - m.pos.x, 0);
    expect(m.gerente.origem).toEqual([0, 0]);
    m.relogio.t += ESPERA_BORDA_MS + 1;
    m.cena.jobsPausados = false;
    m.cena.ordensPasso.length = 0;
    m.quadro(0, 0);
    expect(m.shifts.at(-1)).toMatchObject({ forcada: true });
    expect(m.cena.ordensPasso[0]).toEqual([[3, 2]]);
    expect(m.cena.chunkMontado(3, 2)).toBe(true);
  });

  it('a segunda troca antes de as copas da primeira saírem: as da primeira rodam antes de a janela andar', () => {
    const m = prepararLeste(6);
    m.quadro(6 * PX_CELULA, 0);
    expect(m.coord.fatiasPendentes).toBe(3);
    m.porta().ouvinte.erro('quebrou');
    m.ordem.length = 0;
    m.quadro(60 * PX_CELULA, 0);
    expect(m.gerente.origem[0]).toBeGreaterThan(16);
    expect(m.ordem.filter((o) => o === 'copas' || o === 'trocar')).toEqual(['copas', 'trocar', 'copas']);
  });

  /** Corre na diagonal com o z um pouco atrás: os dois eixos cruzam a margem em quadros vizinhos. Os quadros das trocas, com a tela a `meia` células do corpo. */
  function trocasNaDiagonal(meia: number | null | ((ox: number, oz: number) => Caixa)): number[] {
    const m = montar({ pos: [50, 49.9], pegada: 6 });
    const quadros: number[] = [];
    let respondidos = 0;
    for (let q = 0; q < 200; q++) {
      const x = m.gerente.origem[0] + m.pos.x / PX_CELULA, z = m.gerente.origem[1] + m.pos.y / PX_CELULA;
      m.estado.caixaTela = meia === null ? null : typeof meia === 'function' ? meia(...m.gerente.origem) : { x0: x - meia, z0: z - meia, x1: x + meia, z1: z + meia };
      const antes = m.trocas.length;
      m.quadro(0.1 * PX_CELULA, 0.1 * PX_CELULA);
      if (m.trocas.length > antes) quadros.push(q);
      const n = m.porta().pedidos.length;
      if (n > respondidos) m.responderUltimo();
      respondidos = n;
    }
    expect(m.cena.sincronos).toHaveLength(0);
    expect(m.gerente.origem).toEqual([16, 16]);
    return quadros;
  }

  it('x e z que cruzam a margem quase juntos: a segunda troca espera a primeira assentar', () => {
    const [a, b, ...mais] = trocasNaDiagonal(11);
    expect(mais).toEqual([]);
    expect(b - a).toBe(QUADROS_ENTRE_TROCAS);
  });

  it('com a tela na beira da janela, ou sem saber dela, a segunda troca não espera', () => {
    for (const quadros of [trocasNaDiagonal(16), trocasNaDiagonal(null)]) {
      expect(quadros).toHaveLength(2);
      expect(quadros[1] - quadros[0]).toBeLessThan(QUADROS_ENTRE_TROCAS);
    }
  });

  it('a folga da tela vale nos quatro lados da janela', () => {
    const f = FOLGA_ENTRE_TROCAS, intervalo = (l: number, n: number, o: number, s: number): number => {
      const [a, b] = trocasNaDiagonal((ox, oz) => ({ x0: ox + f - l, z0: oz + f - n, x1: ox + 80 - f + o, z1: oz + 80 - f + s }));
      return b - a;
    };
    expect(intervalo(0, 0, 0, 0)).toBe(QUADROS_ENTRE_TROCAS);
    for (const mais of [intervalo(1, 0, 0, 0), intervalo(0, 1, 0, 0), intervalo(0, 0, 1, 0), intervalo(0, 0, 0, 1)]) expect(mais).toBeLessThan(QUADROS_ENTRE_TROCAS);
  });

  it.each([[-0.3, 0.3], [-0.3, 0.05], [0.3, -0.02], [0.3, 0.3]])('se ela muda de rumo na espera (%f, %f), a janela pronta fica e a troca sai na hora marcada', (vx, vz) => {
    const m = montar({ pos: [50, 49.9], pegada: 6 }), quadros: number[] = [], pedidas = new Set<string>();
    const chegou = new Map<PedidoPreparo, number>();
    for (let q = 0; q < 100 && quadros.length < 2; q++) {
      const x = m.gerente.origem[0] + m.pos.x / PX_CELULA, z = m.gerente.origem[1] + m.pos.y / PX_CELULA, virou = quadros.length > 0 && q > quadros[0] + 1;
      m.estado.caixaTela = { x0: x - 9, z0: z - 9, x1: x + 9, z1: z + 9 };
      const antes = m.trocas.length;
      m.quadro((virou ? vx : 0.3) * PX_CELULA, (virou ? vz : 0.3) * PX_CELULA);
      if (m.trocas.length > antes) quadros.push(q);
      // O Worker e o socorro levam 12 quadros.
      for (const porta of m.portas) for (const p of porta.pedidos) {
        if (!chegou.has(p)) chegou.set(p, q + 12);
        if (chegou.get(p) === q) porta.responder(p);
        if (quadros.length === 1) pedidas.add(`${p.origemX},${p.origemZ}`);
      }
    }
    expect(quadros[1] - quadros[0]).toBe(QUADROS_ENTRE_TROCAS);
    expect(m.gerente.origem).toEqual([16, 16]);
    expect(m.coord.adiamentos).toBe(0);
    // Nenhum pedido de janela que o caminho dela não alcança.
    expect(pedidas).not.toContain('32,0');
  });

  it('registro detalhado: as etapas do preparo e da troca vão a deps.medir (copas no quadro em que rodam)', () => {
    const m = prepararLeste(6);
    for (const e of ['prep_mundo', 'prep_superficie', 'prep_agua', 'prep_extras', 'prep_preparar', 'prep_passo']) expect(m.medidas).toContain(e);
    m.medidas.length = 0;
    m.quadro(6 * PX_CELULA, 0);
    expect(m.medidas).toEqual(expect.arrayContaining(['troca_rebase', 'troca_alvos', 'troca_cena']));
    expect(m.medidas).not.toContain('troca_copas');
    m.medidas.length = 0;
    m.quadro(0, 0);
    expect(m.medidas).toContain('troca_copas');
  });

  it('montagem: pelo menos um job por quadro, e os chunks da W1 antes dos da W2', () => {
    const m = montar({ pos: [50, 40] });
    m.cena.custoJob = 50; // cada job estoura o orçamento sozinho
    m.quadro(8, 0);
    for (let i = 0; i < 4; i++) m.responderUltimo();
    m.cena.jobsPorQuadro.length = 0;
    for (let i = 0; i < 10; i++) m.quadro(0, 0);
    // No quadro em que uma etapa da janela já gastou o tempo, nenhum.
    expect(m.cena.jobsPorQuadro.every((j) => j <= 1)).toBe(true);
    expect(m.cena.jobsPorQuadro.slice(-5)).toEqual([1, 1, 1, 1, 1]);
    const ordem = m.cena.ordensPasso.at(-1) ?? [];
    const primeiroW2 = ordem.findIndex(([cx]) => cx === 6);
    const ultimoW1 = ordem.map(([cx]) => cx).lastIndexOf(5);
    if (primeiroW2 >= 0 && ultimoW1 >= 0) expect(ultimoW1).toBeLessThan(primeiroW2);
  });

  it('em 30 quadros a janela seguinte não monta mais tarde que em 60', () => {
    /** Quanto (ms) a coluna do leste leva para montar, com `base` ms de resto do jogo em cada quadro. */
    const montagem = (limite: 60 | 30, base: number, custoJob: number): { ms: number; perdidos: number } => {
      const m = montar({ pos: [50, 40] }), tela = 1000 / 60;
      m.cena.jobsPorChunk = 24;
      m.cena.custoJob = custoJob;
      m.cena.montarTodos(m.gerente.origem);
      m.quadro(8, 0);
      for (let i = 0; i < 4; i++) m.responderUltimo();
      const t0 = m.relogio.t;
      ORCAMENTO.abrir(false, 0);
      let perdidos = 0, trabalho = base, intervalo = 1000 / limite;
      while (!COLUNA_LESTE.every((c) => m.cena.chunkMontado(...(c.split(',').map(Number) as [number, number])))) {
        const t = m.relogio.t;
        if (t - t0 > 20_000) throw new Error('não montou');
        ORCAMENTO.fechar(trabalho);
        ORCAMENTO.abrir(limite === 30, intervalo);
        m.quadro(0, 0);
        trabalho = base + m.relogio.t - t;
        intervalo = Math.max(1000 / limite, Math.ceil(trabalho / tela) * tela);
        if (intervalo > 34) perdidos++;
        m.relogio.t = t + intervalo;
      }
      return { ms: m.relogio.t - t0, perdidos };
    };
    try {
      for (const base of [3, 8, 14, 25]) for (const custo of [0.7, 1, 2.3, 7, 9, 12.6, 13, 13.4, 14, 18]) {
        const nome = `${base} ms, job de ${custo}`, em30 = montagem(30, base, custo);
        expect(em30.ms, nome).toBeLessThanOrEqual(montagem(60, base, custo).ms + 1000 / 30);
        // O job pesado que chega num quadro leve não derruba o ritmo: a segunda volta só vem se couber.
        if (base + custo <= 30) expect(em30.perdidos, nome).toBe(0);
      }
    } finally {
      Object.assign(ORCAMENTO, { vezes: 1, anteriorMs: 0, restoMs: 0, voltasMs: 0 });
    }
  });

  it('protege os chunks de W1 e W2 do despejo da cena', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    expect(m.cena.protegidos.has(k(5, 0))).toBe(true);
    expect(m.cena.protegidos.has(k(6, 4))).toBe(true);
  });

  it('janelasEmPreparo: as que já têm mapa (W1 e W2)', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    expect(m.coord.janelasEmPreparo()).toHaveLength(0);
    m.responderUltimo();
    m.responderUltimo();
    m.responderUltimo();
    expect(m.coord.janelasEmPreparo().map((j) => j.mapa.origem)).toEqual([[16, 0], [32, 0]]);
  });
});

describe('fila por chunk — sem pedido repetido, e o que fica guardado', () => {
  /**
   * Anda `quadros` quadros alternando um com passo de física e um sem (120 Hz,
   * ou o gesto planejando), respondendo cada pedido do Worker logo que sai.
   * Devolve as origens em preparo de cada quadro.
   */
  function alternar(m: ReturnType<typeof montar>, dx: number, dz: number, quadros: number): string[][] {
    const respondidos = new Set<number>();
    const porQuadro: string[][] = [];
    for (let i = 0; i < quadros; i++) {
      m.quadro(i % 2 === 0 ? dx : 0, i % 2 === 0 ? dz : 0);
      porQuadro.push(m.coord.origensEmPreparo.map(([x, z]) => k(x, z)));
      const p = m.porta().pedidos.at(-1);
      if (p && !respondidos.has(p.id)) {
        respondidos.add(p.id);
        m.porta().responder(p);
      }
    }
    return porQuadro;
  }

  const pedidosDeJanela = (m: ReturnType<typeof montar>): string[] =>
    m.porta().pedidos.filter((p) => p.janela !== false && !p.soChunks).map((p) => k(p.origemX, p.origemZ));

  for (const [nome, pos, dx, dz] of [
    ['reto', [50, 40], 0.1, 0],
    ['na diagonal', [52, 46], 0.1, 0.1],
  ] as const) {
    it(`quadro sem passo de física andando ${nome}: nenhum pedido de janela repetido e W1/W2 ficam`, () => {
      const m = montar({ pos: [pos[0], pos[1]] });
      const porQuadro = alternar(m, dx * PX_CELULA, dz * PX_CELULA, 60);
      const alvos = porQuadro[0];
      expect(alvos).toHaveLength(2);
      for (const origens of porQuadro) for (const a of alvos) expect(origens).toContain(a);
      const janelas = pedidosDeJanela(m);
      expect(new Set(janelas).size).toBe(janelas.length);
      expect(m.cena.descartados).toHaveLength(0);
      expect(m.coord.deslocamentos).toBe(0);
    });
  }

  it(`parado só depois de ${QUADROS_PARADO} quadros sem andar: antes disso W2 continua alvo`, () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0);
    for (let i = 0; i < QUADROS_PARADO - 1; i++) m.quadro(0, 0);
    // A prioridade ainda usa a velocidade do último quadro com movimento: o
    // pedido de W2 (dados sozinhos) sai quando os dados de W1 chegam.
    m.responderUltimo();
    const p2 = m.porta().pedidos[1];
    expect([p2.origemX, p2.origemZ]).toEqual([32, 0]);
  });

  it('janela que deixa de ser alvo fica até 60 quadros (volta sem pedido novo) e depois sai', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(8, 0); // W1 = (16, 0), W2 = (32, 0)
    m.responderUltimo(); // dados de W1 → sai o de W2
    m.responderUltimo(); // dados de W2
    // Parado: W2 deixa de ser alvo (W1 é a direção mais próxima, a mesma).
    for (let i = 0; i < 30; i++) m.quadro(0, 0);
    expect(m.coord.origensEmPreparo).toContainEqual([32, 0]);
    // Volta a andar: W2 é a mesma janela, com os dados dela (nada pedido de novo).
    m.quadro(8, 0);
    expect(pedidosDeJanela(m).filter((o) => o === k(32, 0))).toHaveLength(1);
    expect(m.coord.janelasEmPreparo().map((j) => j.mapa.origem)).toContainEqual([32, 0]);
    // Parado por mais de 60 quadros: sai.
    for (let i = 0; i < QUADROS_PARADO + PREFETCH_DISCORDANCIA_QUADROS + 1; i++) m.quadro(0, 0);
    expect(m.coord.origensEmPreparo).not.toContainEqual([32, 0]);
    expect(m.coord.origensEmPreparo).toContainEqual([16, 0]);
  });

  it(`anel ${ANEL_GUARDA}: os dados de chunk e a proteção do despejo alcançam a coluna da frente de W2`, () => {
    const m = montar({ pos: [40, 40] });
    m.quadro(0, 0);
    // A janela atual (0..4) mais 2 chunks de cada lado.
    expect(m.cena.protegidos.has(k(6, 2))).toBe(true);
    expect(m.cena.protegidos.has(k(-2, -2))).toBe(true);
    expect(m.cena.protegidos.has(k(7, 2))).toBe(false);
    const guardar = (m.coord as unknown as { guardarChunks(p: DadosChunks, s: number): void }).guardarChunks.bind(m.coord);
    guardar({ gramaChunks: [{ cx: 6, cz: 2, lote: {} as LoteGrama }, { cx: 7, cz: 2, lote: {} as LoteGrama }] }, 0);
    m.quadro(0, 0);
    // (6, 2) não é de nenhuma janela em preparo, mas está no anel 2: fica.
    expect(m.coord.origensEmPreparo.every(([x]) => x + LARGURA_JANELA <= 6 * TAMANHO_CHUNK)).toBe(true);
    expect(m.coord.chunksGuardados).toBe(1);
    expect(m.cena.protegidos.has(k(6, 2))).toBe(true);
  });

  it('a proteção do despejo é refeita só quando muda (o mesmo conjunto em regime parado)', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(0, 0); // o pedido de W1 sai depois da proteção deste quadro
    m.quadro(0, 0);
    const antes = m.cena.protegidos;
    for (let i = 0; i < 5; i++) m.quadro(0, 0);
    expect(m.cena.protegidos).toBe(antes);
    m.responderUltimo(); // dados de W1: muda (chunks guardados, pedido novo)
    m.quadro(0, 0);
    expect(m.cena.protegidos).not.toBe(antes);
  });

  describe('selo novo (cratera) e os dados de chunk do Worker', () => {
    /** Um selo no meio do chunk `(cx, cz)`. */
    const selo = (cx: number, cz: number): EdicaoRelevo => ({ x: cx * TAMANHO_CHUNK + 8, z: cz * TAMANHO_CHUNK + 8, raio: 3, altura: -0.8 });

    it('dados guardados que o selo alcança saem; os que ele não alcança ficam', () => {
      const m = montar({ pos: [40, 40] });
      m.quadro(0, 0);
      const guardar = (m.coord as unknown as { guardarChunks(p: DadosChunks, s: number): void }).guardarChunks.bind(m.coord);
      guardar({ gramaChunks: [{ cx: 6, cz: 0, lote: {} as LoteGrama }, { cx: 6, cz: 3, lote: {} as LoteGrama }] }, 0);
      m.quadro(0, 0);
      expect(m.coord.chunksGuardados).toBe(2);
      m.cena.edicoes.push(selo(6, 3));
      m.quadro(0, 0);
      expect(m.coord.chunksGuardados).toBe(1);
    });

    it('chunk da cena com dados e sem job que o selo alcança volta a faltar e é pedido de novo', () => {
      const m = montar({ pos: [50, 40] });
      m.cena.jobsPausados = true;
      m.quadro(8, 0); // W1 = (16, 0) com 3 chunks
      const p1 = m.responderUltimo();
      m.quadro(0, 0);
      const pedidos1 = chavesDe(p1);
      expect(pedidos1.every((c) => m.cena.chunks.get(c)?.temDados)).toBe(true);
      const [alvo, ...outros] = pedidos1;
      const [cx, cz] = alvo.split(',').map(Number);
      // Selo no chunk `alvo`, longe (mais de 1 chunk) dos outros na vertical.
      m.cena.edicoes.push(selo(cx, cz));
      const n = m.porta().pedidos.length;
      m.quadro(0, 0);
      expect(m.cena.soltos).toContain(alvo);
      expect(m.cena.chunks.get(alvo)?.temDados).toBe(false);
      for (const o of outros) {
        const [ox, oz] = o.split(',').map(Number);
        if (!selosAlcancamChunk(m.cena.edicoes, 0, ox, oz)) expect(m.cena.chunks.get(o)?.temDados).toBe(true);
      }
      // Volta a ser pedido ao Worker, com o selo.
      for (let i = 0; i < 10 && !m.porta().pedidos.slice(n).some((p) => chavesDe(p).includes(alvo)); i++) {
        m.responderUltimo();
        m.quadro(0, 0);
      }
      const de = m.porta().pedidos.slice(n).find((p) => chavesDe(p).includes(alvo));
      expect(de?.edicoes).toHaveLength(1);
    });

    it('resposta de um pedido feito antes do selo: o chunk que ele alcança não é guardado', () => {
      const m = montar({ pos: [50, 40] });
      m.cena.jobsPausados = true;
      m.quadro(8, 0);
      const p1 = m.porta().pedidos[0];
      const [alvo] = chavesDe(p1);
      const [cx, cz] = alvo.split(',').map(Number);
      m.cena.edicoes.push(selo(cx, cz));
      m.porta().responder(p1);
      m.quadro(0, 0);
      expect(m.cena.chunkTemDados(cx, cz)).toBe(false);
      const outros = chavesDe(p1).filter((c) => !selosAlcancamChunk(m.cena.edicoes, 0, ...(c.split(',').map(Number) as [number, number])));
      for (const o of outros) expect(m.cena.chunks.get(o)?.temDados).toBe(true);
    });

    it('a montagem e o pedido ao Worker pulam o chunk na fila de refeitos', () => {
      const m = montar({ pos: [50, 40] });
      m.quadro(8, 0);
      const p1 = m.porta().pedidos[0];
      const [refeito, ...outros] = chavesDe(p1);
      m.cena.refeitos.add(refeito);
      m.porta().responder(p1);
      for (let i = 0; i < 10; i++) m.quadro(0, 0);
      expect(m.cena.chunks.get(refeito)?.feitos ?? 0).toBe(0);
      for (const o of outros) expect(m.cena.chunkMontado(...(o.split(',').map(Number) as [number, number]))).toBe(true);
      expect(m.cena.ordensPasso.every((ordem) => !ordem.some(([x, z]) => k(x, z) === refeito))).toBe(true);
      // Sem dados e refeito: a fila não pede (a cena pede os dados do refeito).
      const semDados = k(5, 4);
      m.cena.refeitos.add(semDados);
      const n = m.porta().pedidos.length;
      for (let i = 0; i < 10; i++) {
        m.responderUltimo();
        m.quadro(0, 0);
      }
      expect(m.porta().pedidos.slice(n).some((p) => chavesDe(p).includes(semDados))).toBe(false);
    });
  });

  it(`o Worker guarda ${TETO_PARES_WORKER} pares (LRU): dados de W1, de W2, chunks de W1 e de W2 reaproveitam o mapa`, () => {
    const pares = new ParesGuardados<string>();
    const w1 = chaveDoPar(SEMENTE, 16, 0, 0);
    const w2 = chaveDoPar(SEMENTE, 32, 0, 0);
    let geradas = 0;
    const pedir = (chave: string): void => {
      if (pares.pegar(chave) === undefined) geradas++;
      pares.guardar(chave, chave);
    };
    for (const c of [w1, w2, w1, w2]) pedir(c);
    expect(geradas).toBe(2);
    // Outra janela e a cratera da atual: sai a usada há mais tempo (W1).
    pedir(chaveDoPar(SEMENTE, 0, 0, 0));
    pedir(chaveDoPar(SEMENTE, 0, 16, 0));
    expect(pares.tamanho).toBe(TETO_PARES_WORKER);
    expect(pares.pegar(w1)).toBeUndefined();
    expect(pares.pegar(w2)).toBe(w2);
    // Outro número de selos é outra chave.
    expect(chaveDoPar(SEMENTE, 32, 0, 1)).not.toBe(w2);
  });
});
