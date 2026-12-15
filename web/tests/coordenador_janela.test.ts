import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OTIM } from '../src/otim';
import {
  BORDA_ESPERA_CELULAS,
  direcaoPeloMovimento,
  CoordenadorJanela,
  LIMIAR_TAREFA_MS,
  MARGEM_SHIFT,
  PREFETCH_DISCORDANCIA_QUADROS,
  PREFETCH_DISTANCIA,
  PREFETCH_FOLGA,
  PREFETCH_ORCAMENTO_MS,
  PREFETCH_VIGIA_MS,
  PX_CELULA,
  linhaPainelStreaming,
  naBordaDaMundo,
  relatorioStreaming,
  type CenaStreaming,
  type ConteudoPreparavel,
  type JanelaTrocada,
  type OuvintePreparo,
  type PortaPreparo,
} from '../src/coordenador_janela';
import type { DadosConteudo, MedicaoJanela } from '../src/mundo_chunks';
import type { PedidoPreparo } from '../src/prefetch_worker';
import type { Agua } from '../src/sim/agua';
import { ALTURA_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import type { MapaGerado } from '../src/sim/mapa/janela';
import type { DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import type { VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import type { Mundo } from '../src/sim/mundo';
import type { Superficie } from '../src/sim/superficie';

/**
 * COORDENADOR DO STREAMING (2026-12-02) — a sequência que morava sem teste no
 * `main`: pedido ao Worker, montagem fatiada, troca de ponteiros, shift
 * pendente, fallback síncrono na borda da `Mundo`, discordância e vigia.
 *
 * Gerente REAL (`GerenciadorJanela`, a regra do shift de verdade); relógio,
 * Worker, cena, construtores e efeitos falsos. O mapa que o "Worker" devolve só
 * carrega o que `aplicarPrevisto` confere (origem, semente, 80×80).
 */

/**
 * L4 (2026-12-15): este arquivo caracteriza o coordenador de ANTES (um
 * preparo por vez), o caminho com `OTIM.filaPorChunk` desligada. O da fila por
 * chunk está em `fila_por_chunk.test.ts`.
 */
let filaAntes = OTIM.filaPorChunk;
beforeEach(() => {
  filaAntes = OTIM.filaPorChunk;
  OTIM.filaPorChunk = false;
});
afterEach(() => {
  OTIM.filaPorChunk = filaAntes;
});

const SEMENTE = 42;
/** Disparo do shift a leste/sul em células locais (80 − 16). */
/**
 * Os cenários abaixo foram desenhados com a margem de 16 células; o jogo usa
 * `MARGEM_SHIFT` (24 desde 2026-12-03) e o coordenador recebe a margem por
 * injeção. A regra é a mesma para qualquer margem.
 */
const MARGEM_TESTE = 16;
const DISPARO = LARGURA_JANELA - MARGEM_TESTE;

function medicaoFalsa(): MedicaoJanela {
  return {
    descarteMs: 0,
    terrenoMs: 1,
    relevoMs: 2,
    floraMs: 3,
    poisMs: 4,
    gramaMs: 5,
    marMs: 6,
    totalMs: 21,
    triangulosTerreno: 0,
    triangulosGrama: 0,
  };
}

function mapaFalso(origemX: number, origemZ: number, semente: number): MapaGerado {
  return {
    origem: [origemX, origemZ],
    semente,
    largura: LARGURA_JANELA,
    altura: ALTURA_JANELA,
  } as unknown as MapaGerado;
}

function dadosFalsos(p: PedidoPreparo): DadosJanelaPreparados {
  return {
    mapa: mapaFalso(p.origemX, p.origemZ, p.semente),
    vegetacao: { arvores: [], origem: [p.origemX, p.origemZ] },
    gramaChunks: [],
    ms: {},
  } as unknown as DadosJanelaPreparados;
}

class ConteudoFalso implements ConteudoPreparavel {
  readonly medicao = medicaoFalsa();
  readonly orcamentos: number[] = [];

  constructor(
    readonly mapa: MapaGerado,
    readonly mundo: Mundo,
    private readonly total: number,
    private readonly aoPasso: (() => void) | null
  ) {}

  get progresso(): number {
    return Math.min(1, this.orcamentos.length / this.total);
  }

  passo(orcamentoMs: number): boolean {
    this.orcamentos.push(orcamentoMs);
    this.aoPasso?.();
    return this.orcamentos.length >= this.total;
  }
}

class CenaFalsa implements CenaStreaming<ConteudoFalso> {
  ultimaMedicao: MedicaoJanela | null = null;
  /** Quantos `passo` a próxima montagem leva para ficar pronta. */
  passosPorConteudo = 3;
  aoPasso: (() => void) | null = null;
  readonly preparados: ConteudoFalso[] = [];
  readonly aplicados: ConteudoFalso[] = [];
  readonly descartados: ConteudoFalso[] = [];
  readonly sincronos: MapaGerado[] = [];

  constructor(private readonly ordem: string[]) {}

  /** O `DadosConteudo` de cada `preparar` (M-L2: a flora do Worker chega aqui). */
  readonly dadosRecebidos: DadosConteudo[] = [];

  preparar(mapa: MapaGerado, mundo: Mundo, dados: DadosConteudo): ConteudoFalso {
    this.ordem.push('preparar');
    this.dadosRecebidos.push(dados);
    const c = new ConteudoFalso(mapa, mundo, this.passosPorConteudo, this.aoPasso);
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
    this.ultimaMedicao = medicaoFalsa();
  }
}

/** Worker falso: guarda os pedidos e responde só quando o teste manda. */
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

  responder(pedido: PedidoPreparo, ms = 12.34, extra: Partial<DadosJanelaPreparados> = {}): void {
    this.ouvinte.resposta({ id: pedido.id, dados: { ...dadosFalsos(pedido), ...extra }, ms });
  }
}

interface Registro {
  nivel: 'info' | 'aviso';
  tag: string;
  dados: unknown;
}

interface Opcoes {
  /** Posição inicial do corpo, em CÉLULAS locais. */
  pos: [number, number];
  origem?: [number, number];
  /** 'lanca': a criação do Worker lança (navegador sem Worker de módulo). */
  worker?: 'ok' | 'lanca';
  /** 'jogo': sem margem injetada (o coordenador usa `MARGEM_SHIFT`). */
  margem?: 'jogo';
  /** ms que cada etapa da fase `dados` (Mundo, Superfície, água) avança o relógio. */
  custoDados?: number;
  /** M-L8: com `construir.extras` (fogo e copas preparados antes da troca). */
  extras?: boolean;
}

function montar(opcoes: Opcoes) {
  const relogio = { t: 1000 };
  const ordem: string[] = [];
  const logs: Registro[] = [];
  const shifts: Record<string, unknown>[] = [];
  const rebases: Array<[number, number]> = [];
  const trocas: JanelaTrocada[] = [];
  const copasExtras: unknown[] = [];
  const pos = { x: opcoes.pos[0] * PX_CELULA, y: opcoes.pos[1] * PX_CELULA };
  const anterior = { x: pos.x, y: pos.y };
  const [ox, oz] = opcoes.origem ?? [0, 0];
  const gerente = new GerenciadorJanela(ox, oz, SEMENTE);
  const cena = new CenaFalsa(ordem);
  const portas: PortaFalsa[] = [];
  let criacoes = 0;

  const coord = new CoordenadorJanela<ConteudoFalso>({
    agora: () => relogio.t,
    gerente,
    cena,
    criarPorta: (ouvinte) => {
      criacoes++;
      if (opcoes.worker === 'lanca') throw new Error('sem Worker');
      const porta = new PortaFalsa(ouvinte);
      portas.push(porta);
      return porta;
    },
    construir: {
      vegetacao: (mapa) => {
        ordem.push('vegetacao');
        return { arvores: [], origem: mapa.origem } as unknown as VegetacaoMapa;
      },
      mundo: (mapa) => {
        ordem.push('mundo');
        relogio.t += opcoes.custoDados ?? 0;
        return { mapa } as unknown as Mundo;
      },
      superficie: (mapa) => {
        ordem.push('superficie');
        relogio.t += opcoes.custoDados ?? 0;
        return { mapa } as unknown as Superficie;
      },
      agua: (mapa) => {
        ordem.push('agua');
        relogio.t += opcoes.custoDados ?? 0;
        return { mapa } as unknown as Agua;
      },
      ...(opcoes.extras
        ? {
            extras: (mapa: MapaGerado) => {
              ordem.push('extras');
              return { extrasDe: mapa.origem };
            },
          }
        : {}),
    },
    corpo: () => pos,
    corpoAnterior: () => anterior,
    contarAlvos: () => 7,
    margem: opcoes.margem === 'jogo' ? undefined : MARGEM_TESTE,
    efeitos: {
      // O mesmo rebase do `main`: corpo e posição anterior andam juntos.
      rebasear: (dx, dz) => {
        ordem.push('rebase');
        rebases.push([dx, dz]);
        pos.x -= dx * PX_CELULA;
        pos.y -= dz * PX_CELULA;
        anterior.x -= dx * PX_CELULA;
        anterior.y -= dz * PX_CELULA;
      },
      trocarJanela: (j) => {
        ordem.push('trocar');
        trocas.push(j);
      },
      refazerAlvos: () => {
        ordem.push('alvos');
      },
      definirCopas: (_v, extras) => {
        ordem.push('copas');
        copasExtras.push(extras);
      },
      atualizarUrl: () => {
        ordem.push('url');
      },
      registrarShift: (dados) => {
        ordem.push('registro');
        shifts.push(dados);
      },
    },
    log: {
      info: (tag, dados) => logs.push({ nivel: 'info', tag, dados }),
      aviso: (tag, dados) => logs.push({ nivel: 'aviso', tag, dados }),
    },
  });
  coord.iniciarPrefetch();

  /**
   * Um quadro do laço, na ordem do `main`: o corpo anda (px), `atualizarJanela`,
   * `atualizarPrefetch`, e a posição anterior fecha o quadro (`syncViews`).
   */
  const quadro = (dxPx = 0, dzPx = 0): void => {
    pos.x += dxPx;
    pos.y += dzPx;
    coord.atualizarJanela();
    coord.atualizarPrefetch();
    anterior.x = pos.x;
    anterior.y = pos.y;
  };
  /** Leva o corpo a uma célula local (x, z) num quadro só. */
  const irPara = (x: number, z: number): void => {
    quadro(x * PX_CELULA - pos.x, z * PX_CELULA - pos.y);
  };
  const porta = (): PortaFalsa => {
    const p = portas[portas.length - 1];
    if (!p) throw new Error('sem porta');
    return p;
  };
  const doTag = (tag: string): Registro[] => logs.filter((l) => l.tag === tag);
  return {
    coord,
    gerente,
    cena,
    relogio,
    ordem,
    logs,
    shifts,
    rebases,
    trocas,
    copasExtras,
    pos,
    quadro,
    irPara,
    porta,
    doTag,
    criacoes: () => criacoes,
  };
}

/** Corpo a leste andando para leste até a janela (16, 0) ficar pronta. */
function prontoParaLeste(passos = 3, extras = false) {
  const m = montar({ pos: [50, 40], extras });
  m.cena.passosPorConteudo = passos;
  m.quadro(1);
  m.porta().responder(m.porta().pedidos[0]);
  for (let i = 0; i < passos; i++) m.quadro(1);
  expect(m.coord.prefetch?.fase).toBe('pronto');
  return m;
}

describe('coordenador — números e borda', () => {
  it('os limiares são os de sempre', () => {
    expect(PX_CELULA).toBe(32);
    expect(MARGEM_SHIFT).toBe(24);
    expect(PREFETCH_DISTANCIA).toBe(40);
    expect(PREFETCH_FOLGA).toBe(4);
    expect(PREFETCH_ORCAMENTO_MS).toBe(5);
    expect(PREFETCH_DISCORDANCIA_QUADROS).toBe(60);
    expect(PREFETCH_VIGIA_MS).toBe(15000);
    expect(BORDA_ESPERA_CELULAS).toBe(2);
    expect(LIMIAR_TAREFA_MS).toBe(20);
  });

  it('com a margem do jogo (24) a troca acontece a 24 células da borda, não a 16', () => {
    const m = montar({ pos: [50, 40], margem: 'jogo' });
    m.cena.passosPorConteudo = 1;
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    m.quadro(1);
    expect(m.coord.prefetch?.fase).toBe('pronto');
    const disparoJogo = LARGURA_JANELA - MARGEM_SHIFT;
    m.irPara(disparoJogo - 0.5, 40);
    expect(m.rebases).toEqual([]);
    m.irPara(disparoJogo + 0.5, 40);
    expect(m.rebases).toEqual([[TAMANHO_CHUNK, 0]]);
    expect(m.coord.adiamentos).toBe(0);
    expect(m.shifts[0]).toMatchObject({ prefetch: true, adiado: false });
  });

  it('naBordaDaMundo: só a 2 células (ou menos) da borda', () => {
    const b = BORDA_ESPERA_CELULAS;
    expect(naBordaDaMundo(40, 40)).toBe(false);
    expect(naBordaDaMundo(b, 40)).toBe(true);
    expect(naBordaDaMundo(b + 0.01, 40)).toBe(false);
    expect(naBordaDaMundo(40, b)).toBe(true);
    expect(naBordaDaMundo(LARGURA_JANELA - b, 40)).toBe(true);
    expect(naBordaDaMundo(LARGURA_JANELA - b - 0.01, 40)).toBe(false);
    expect(naBordaDaMundo(40, ALTURA_JANELA - b)).toBe(true);
  });

  it('relatório e painel sem coordenador são os valores iniciais', () => {
    const r = relatorioStreaming(null);
    expect(Object.keys(r)).toEqual([
      'ultimo_shift_ms',
      'deslocamentos',
      'adiamentos',
      'pendente',
      'pref',
    ]);
    expect(r).toEqual({
      ultimo_shift_ms: 0,
      deslocamentos: 0,
      adiamentos: 0,
      pendente: null,
      pref: null,
    });
    expect(linhaPainelStreaming(null)).toBe('shift 0.0ms  n 0  pref —');
  });
});

describe('coordenador — pré-construção', () => {
  it('(1) longe da borda não pede nada', () => {
    // Parado no miolo: os quatro disparos empatam a 24 células.
    const m = montar({ pos: [40, 40] });
    for (let i = 0; i < 120; i++) m.quadro();
    expect(m.porta().pedidos).toEqual([]);
    expect(m.coord.prefetch).toBeNull();

    // Andando para leste com o disparo leste além da antecedência.
    const x = DISPARO - PREFETCH_DISTANCIA - PREFETCH_FOLGA; // 20: leste = 44
    const n = montar({ pos: [x, 40] });
    for (let i = 0; i < 30; i++) n.quadro(1);
    expect(n.porta().pedidos).toEqual([]);
    expect(n.coord.prefetch).toBeNull();
    expect(n.shifts).toEqual([]);
    expect(n.gerente.origem).toEqual([0, 0]);
    expect(n.coord.deslocamentos).toBe(0);
  });

  it('(2) aproximação pede ao worker; resposta vira dados → cena → passos até pronto', () => {
    const m = montar({ pos: [50, 40] });
    m.cena.passosPorConteudo = 3;
    m.quadro(1);
    expect(m.porta().pedidos).toEqual([
      // M-L6: o banhado e a água fixa vêm do Worker.
      { id: 1, origemX: TAMANHO_CHUNK, origemZ: 0, semente: SEMENTE, estatico: true },
    ]);
    expect(m.coord.prefetch).toMatchObject({ fase: 'pedido', id: 1, pedidoEm: 1000 });
    // Sem resposta, nada de pedido repetido nem montagem.
    for (let i = 0; i < 10; i++) m.quadro(1);
    expect(m.porta().pedidos.length).toBe(1);
    expect(m.cena.preparados).toEqual([]);

    m.relogio.t += 30;
    m.porta().responder(m.porta().pedidos[0]);
    expect(m.coord.prefetch?.fase).toBe('dados');
    expect(m.coord.prefetch?.workerMs).toBe(12.34);
    expect(linhaPainelStreaming(m.coord)).toBe('shift 0.0ms  n 0  pref dados 12ms');

    // Um quadro: Mundo, Superfície e água (uma vez), preparo e o 1º passo.
    m.ordem.length = 0;
    m.quadro(1);
    expect(m.ordem).toEqual(['mundo', 'superficie', 'agua', 'preparar']);
    expect(m.coord.prefetch?.fase).toBe('cena');
    const conteudo = m.cena.preparados[0];
    expect(m.coord.prefetch?.conteudo).toBe(conteudo);
    expect(conteudo.orcamentos).toEqual([PREFETCH_ORCAMENTO_MS]);

    m.quadro(1);
    expect(m.coord.prefetch?.fase).toBe('cena');
    m.relogio.t += 70;
    m.quadro(1);
    expect(m.coord.prefetch?.fase).toBe('pronto');
    expect(conteudo.orcamentos).toEqual([
      PREFETCH_ORCAMENTO_MS,
      PREFETCH_ORCAMENTO_MS,
      PREFETCH_ORCAMENTO_MS,
    ]);
    expect(m.coord.prefetch?.msTotal).toBe(100);
    const prefetchLog = m.doTag('GALAPAGO_PREFETCH');
    expect(prefetchLog).toHaveLength(1);
    expect(prefetchLog[0].dados).toEqual({
      origem: [TAMANHO_CHUNK, 0],
      atual: [0, 0],
      workerMs: 12.3,
      dadosMs: 0,
      cenaMs: 21,
      cenaEtapas: { terreno: 1, relevo: 2, flora: 3, grama: 5, pois: 4, mar: 6 },
      totalMs: 100,
    });

    // Pronto: nenhum passo a mais, nenhum pedido a mais.
    for (let i = 0; i < 10; i++) m.quadro(1);
    expect(conteudo.orcamentos.length).toBe(3);
    expect(m.porta().pedidos.length).toBe(1);
    expect(m.cena.preparados.length).toBe(1);
    expect(relatorioStreaming(m.coord).pref).toEqual({ fase: 'pronto', worker_ms: 12 });
  });

  it('(4) resposta atrasada de um pedido antigo (outro id) é ignorada', () => {
    const m = montar({ pos: [60, 60] });
    m.quadro(1); // leste: pede (16, 0)
    const antigo = m.porta().pedidos[0];
    expect(antigo).toMatchObject({ id: 1, origemX: TAMANHO_CHUNK, origemZ: 0 });

    // Cruza o disparo SUL: o shift fica pendente em (0, 16) e o pedido muda.
    m.irPara(60, DISPARO + 0.5);
    expect(m.coord.pendente).toEqual([0, TAMANHO_CHUNK]);
    const novo = m.porta().pedidos[1];
    expect(novo).toMatchObject({ id: 2, origemX: 0, origemZ: TAMANHO_CHUNK });
    expect(m.cena.descartados).toEqual([]); // o pedido antigo nem tinha cena

    m.porta().responder(antigo);
    expect(m.coord.prefetch).toMatchObject({ id: 2, fase: 'pedido', dados: null });

    m.porta().responder(novo);
    expect(m.coord.prefetch).toMatchObject({ id: 2, fase: 'dados' });
    expect(m.coord.prefetch?.dados?.mapa.origem).toEqual([0, TAMANHO_CHUNK]);

    // O shift pendente fecha pela pré-construção, sem reconstrução síncrona.
    m.cena.passosPorConteudo = 1;
    m.quadro(); // monta e fica pronta
    m.quadro(); // troca
    expect(m.rebases).toEqual([[0, TAMANHO_CHUNK]]);
    expect(m.cena.sincronos).toEqual([]);
    expect(m.coord.pendente).toBeNull();
    expect(m.coord.adiamentos).toBe(1);
    expect(m.shifts.map((s) => [s.adiado, s.prefetch])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('fase dados lenta: Mundo, Superfície, água e preparo espalhados pelos quadros', () => {
    const m = montar({ pos: [50, 40], custoDados: PREFETCH_ORCAMENTO_MS + 1 });
    m.cena.passosPorConteudo = 3;
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    expect(m.coord.prefetch?.fase).toBe('dados');
    m.ordem.length = 0;
    m.quadro(1);
    expect(m.ordem).toEqual(['mundo']);
    expect(m.coord.prefetch?.fase).toBe('dados');
    m.quadro(1);
    expect(m.ordem).toEqual(['mundo', 'superficie']);
    m.quadro(1);
    expect(m.ordem).toEqual(['mundo', 'superficie', 'agua']);
    expect(m.coord.prefetch?.fase).toBe('dados');
    // O preparo sai no quadro seguinte, já com o primeiro passo da cena.
    m.quadro(1);
    expect(m.ordem).toEqual(['mundo', 'superficie', 'agua', 'preparar']);
    expect(m.coord.prefetch?.fase).toBe('cena');
    expect(m.cena.preparados[0].orcamentos).toEqual([PREFETCH_ORCAMENTO_MS]);
    expect(m.coord.prefetch?.msDados).toBe(3 * (PREFETCH_ORCAMENTO_MS + 1));
  });

  it('(5) mudança de direção: só descarta depois de 60 quadros e aí repede', () => {
    const m = montar({ pos: [60, 56] });
    m.cena.passosPorConteudo = 1000; // fica montando
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    const conteudo = m.cena.preparados[0];
    expect(m.coord.prefetch?.fase).toBe('cena');
    expect(conteudo.orcamentos.length).toBe(1);

    // Agora para o SUL: a previsão aponta (0, 16), a janela em montagem é (16, 0).
    for (let i = 1; i < PREFETCH_DISCORDANCIA_QUADROS; i++) {
      m.quadro(0, 1);
      expect(m.coord.discordancia).toBe(i);
    }
    expect(m.coord.discordanciaAlvo).toBe(`0,${TAMANHO_CHUNK}`);
    expect(m.coord.prefetch?.conteudo).toBe(conteudo);
    expect(m.cena.descartados).toEqual([]);
    expect(m.porta().pedidos.length).toBe(1);
    // Enquanto discorda, a montagem não avança.
    expect(conteudo.orcamentos.length).toBe(1);

    m.quadro(0, 1); // 60º quadro
    expect(m.cena.descartados).toEqual([conteudo]);
    expect(m.porta().pedidos.length).toBe(2);
    expect(m.porta().pedidos[1]).toMatchObject({ id: 2, origemX: 0, origemZ: TAMANHO_CHUNK });
    expect(m.coord.prefetch).toMatchObject({ id: 2, fase: 'pedido', origem: [0, TAMANHO_CHUNK] });
    expect(m.coord.discordancia).toBe(0);
    expect(m.coord.discordanciaAlvo).toBeNull();
  });

  it('alvos alternados não somam discordância', () => {
    const m = montar({ pos: [60, 56] });
    m.cena.passosPorConteudo = 1000;
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    for (let i = 0; i < 3 * PREFETCH_DISCORDANCIA_QUADROS; i++) {
      if (i % 2 === 0) m.quadro(0, 0.1);
      else m.quadro(0.1, 0);
      expect(m.coord.discordancia).toBeLessThanOrEqual(1);
    }
    expect(m.cena.descartados).toEqual([]);
    expect(m.porta().pedidos.length).toBe(1);
  });

  it('janela pronta e ainda perto da borda dela não é jogada fora pela discordância', () => {
    const m = prontoParaLeste();
    const pronta = m.coord.prefetch?.conteudo;
    for (let i = 0; i < 2 * PREFETCH_DISCORDANCIA_QUADROS; i++) {
      m.quadro(0, 0.1); // vagar para o sul, longe do disparo sul
    }
    expect(m.coord.prefetch?.fase).toBe('pronto');
    expect(m.coord.prefetch?.conteudo).toBe(pronta);
    expect(m.coord.discordancia).toBe(0);
    expect(m.cena.descartados).toEqual([]);
    expect(m.porta().pedidos.length).toBe(1);
  });

  it('(6) pedido sem resposta em 15 s é descartado com aviso; B21: a resposta tardia da mesma origem serve', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    const pedidoEm = m.coord.prefetch?.pedidoEm ?? NaN;
    m.relogio.t = pedidoEm + PREFETCH_VIGIA_MS;
    m.quadro(1);
    expect(m.coord.prefetch?.id).toBe(1);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toEqual([]);

    m.relogio.t += 1;
    m.quadro(1);
    expect(m.coord.prefetch).toBeNull();
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toEqual([
      { nivel: 'aviso', tag: 'GALAPAGO_PREFETCH_ERRO', dados: 'pedido sem resposta em 15 s' },
    ]);
    expect(m.porta().pedidos.length).toBe(1); // nada no mesmo quadro

    // B21: o pedido 1 continua na fila do Worker; o registro novo espera por
    // ele em vez de enfileirar outro atrás (no aparelho lento a fila crescia).
    m.quadro(1);
    expect(m.coord.prefetch).toMatchObject({ id: 2, fase: 'pedido', enviado: false });
    for (let i = 0; i < 5; i++) m.quadro(1);
    expect(m.porta().pedidos.length).toBe(1);

    // A resposta atrasada do pedido 1 é da mesma origem: é aceita.
    m.porta().responder(m.porta().pedidos[0]);
    expect(m.coord.prefetch?.fase).toBe('dados');
    expect(m.porta().pedidos.length).toBe(1);
  });

  it('B21: resposta tardia de OUTRA origem libera o Worker e o pedido que esperava segue', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    const velho = m.porta().pedidos[0];
    m.relogio.t += PREFETCH_VIGIA_MS + 1;
    m.quadro(1);
    expect(m.coord.prefetch).toBeNull();
    m.quadro(1);
    // O corpo agora vai para o sul: o registro novo mira (0, 16), sem enviar.
    m.irPara(40, 45);
    m.quadro(0, 1);
    expect(m.porta().pedidos.length).toBe(1);
    m.porta().responder({ ...velho, origemX: 999 });
    expect(m.porta().pedidos.length).toBe(2);
    const novo = m.porta().pedidos[1];
    expect(novo.id).toBe(m.coord.prefetch?.id);
    expect(m.coord.prefetch?.enviado).toBe(true);
  });

  it('passo ou quadro acima de 20 ms vira GALAPAGO_TAREFA', () => {
    const m = montar({ pos: [50, 40] });
    m.cena.passosPorConteudo = 5;
    m.cena.aoPasso = () => {
      m.relogio.t += LIMIAR_TAREFA_MS + 5;
    };
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    expect(m.doTag('GALAPAGO_TAREFA').map((l) => l.dados)).toEqual([
      { onde: 'passo', ms: 25, jobs: 0.2 },
      { onde: 'prefetch_frame', ms: 25 },
    ]);
  });
});

describe('coordenador — M-L8 (2026-12-14): fogo e copas fora do quadro da troca', () => {
  it('`construir.extras` roda na fase dados (depois da água) e a troca entrega o resultado a `definirCopas`', () => {
    const m = prontoParaLeste(3, true);
    expect(m.ordem.filter((o) => ['mundo', 'superficie', 'agua', 'extras', 'preparar'].includes(o))).toEqual(['mundo', 'superficie', 'agua', 'extras', 'preparar']);
    m.ordem.length = 0;
    m.relogio.t += 1;
    m.irPara(DISPARO + 0.5, 40);
    expect(m.ordem).not.toContain('extras');
    expect(m.copasExtras).toEqual([{ extrasDe: [TAMANHO_CHUNK, 0] }]);
  });

  it('sem `construir.extras` (e no caminho síncrono) a troca recebe undefined e calcula', () => {
    const m = prontoParaLeste();
    m.relogio.t += 1;
    m.irPara(DISPARO + 0.5, 40);
    expect(m.copasExtras).toEqual([undefined]);
  });
});

describe('coordenador — M-L6 (2026-12-14): pedidos só de chunks (cratera)', () => {
  it('vão ao Worker com id negativo e a resposta volta a quem pediu, sem mexer no preparo da janela', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    const janela = m.porta().pedidos[0];
    const recebidos: unknown[] = [];
    const selo = { x: 10, z: 10, raio: 2, altura: -1 } as never;
    expect(m.coord.pedirChunks([0, 0], [[1, 2]], [selo], (d) => recebidos.push(d))).toBe(true);
    const pedido = m.porta().pedidos[1];
    expect(pedido).toMatchObject({ id: -1, origemX: 0, origemZ: 0, chunks: [[1, 2]], soChunks: true, edicoes: [selo] });
    const chunks = { gramaChunks: [], margens: [] };
    m.porta().ouvinte.resposta({ id: -1, chunks, ms: 1 } as never);
    expect(recebidos).toEqual([chunks]);
    expect(m.coord.prefetch).toMatchObject({ fase: 'pedido', id: janela.id });
    m.porta().responder(janela);
    m.quadro(1);
    expect(m.coord.prefetch?.fase).not.toBe('pedido');
  });

  it('Worker com erro responde null aos pedidos de chunks em voo; sem Worker, devolve false', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    const recebidos: unknown[] = [];
    m.coord.pedirChunks([0, 0], [[1, 2]], [], (d) => recebidos.push(d));
    m.porta().ouvinte.erro('boom');
    expect(recebidos).toEqual([null]);
    expect(m.coord.pedirChunks([0, 0], [[1, 2]], [], () => {})).toBe(false);
  });
});

describe('coordenador — M-L2 e M-L7 (2026-12-14)', () => {
  it('M-L2: a flora planejada pelo Worker chega ao `cena.preparar`', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    const floras = [{ cx: 1, cz: 0 }] as unknown as DadosJanelaPreparados['floras'];
    const margens = [{ cx: 1, cz: 0 }] as unknown as DadosJanelaPreparados['margens'];
    m.porta().responder(m.porta().pedidos[0], 1, { floras, margens });
    m.quadro(1);
    expect(m.cena.dadosRecebidos).toHaveLength(1);
    expect(m.cena.dadosRecebidos[0].floras).toBe(floras);
    expect(m.cena.dadosRecebidos[0].margens).toBe(margens);
  });

  it('M-L2: sem flora no preparo (asset ainda não carregou), a cena não recebe a chave', () => {
    const m = montar({ pos: [50, 40] });
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    expect('floras' in m.cena.dadosRecebidos[0]).toBe(false);
  });

  it('M-L7: andando reto para leste com desvio mínimo em z, não pede a janela de baixo', () => {
    // Borda sul a 4 células do disparo, leste a 14: antes o desvio de 0,01 px
    // por quadro em z bastava para mirar o sul (mais perto em distância).
    const m = montar({ pos: [50, 60] });
    m.quadro(32, 0.01);
    expect(m.porta().pedidos.map((p) => [p.origemX, p.origemZ])).toEqual([[TAMANHO_CHUNK, 0]]);
  });

  it('M-L7: andando de fato na diagonal, mira a borda que chega primeiro', () => {
    // Sul a 4 células com 1 célula/quadro; leste a 14 com 1 célula/quadro.
    const m = montar({ pos: [50, 60] });
    m.quadro(32, 32);
    expect(m.porta().pedidos.map((p) => [p.origemX, p.origemZ])).toEqual([[0, TAMANHO_CHUNK]]);
  });

  it('M-L7: parado, segue a borda mais próxima (o comportamento de antes)', () => {
    const m = montar({ pos: [50, 60] });
    m.quadro(0, 0);
    expect(m.porta().pedidos.map((p) => [p.origemX, p.origemZ])).toEqual([[0, TAMANHO_CHUNK]]);
  });

  it('M-L10: na diagonal exata (x e z cruzam o disparo juntos) a troca [16, 16] também vem do Worker', () => {
    const m = montar({ pos: [60, 60] });
    m.cena.passosPorConteudo = 2;
    // Um quadro por célula na diagonal até passar dos dois disparos juntos.
    for (let i = 0; i < 6 && !m.coord.pendente; i++) m.quadro(PX_CELULA, PX_CELULA);
    expect(m.coord.pendente).toEqual([TAMANHO_CHUNK, TAMANHO_CHUNK]);
    // Parado: o preparo passa a mirar a janela diagonal que o shift espera.
    for (let i = 0; i < 3; i++) m.quadro(0, 0);
    const pedido = m.porta().pedidos.at(-1)!;
    expect([pedido.origemX, pedido.origemZ]).toEqual([TAMANHO_CHUNK, TAMANHO_CHUNK]);
    m.porta().responder(pedido);
    for (let i = 0; i < 6 && m.gerente.origem[0] === 0; i++) m.quadro(0, 0);
    expect(m.gerente.origem).toEqual([TAMANHO_CHUNK, TAMANHO_CHUNK]);
    expect(m.rebases).toEqual([[TAMANHO_CHUNK, TAMANHO_CHUNK]]);
    expect(m.cena.sincronos).toEqual([]);
    expect(m.shifts.filter((s) => s.adiado !== true).every((s) => s.prefetch === true)).toBe(true);
  });

  it('direcaoPeloMovimento: eixo além do disparo ou parado não conta', () => {
    expect(direcaoPeloMovimento({ x: 1, z: 0.001 }, 50, 60, 16)).toEqual({ x: 1, z: 0 });
    expect(direcaoPeloMovimento({ x: 1, z: 1 }, 50, 60, 16)).toEqual({ x: 0, z: 1 });
    // z já além do disparo (borda do mundo): fica o x.
    expect(direcaoPeloMovimento({ x: 1, z: 1 }, 50, 70, 16)).toEqual({ x: 1, z: 0 });
    // Nenhum eixo com tempo: devolve como veio.
    expect(direcaoPeloMovimento({ x: 0, z: 0 }, 50, 60, 16)).toEqual({ x: 0, z: 0 });
  });
});

describe('coordenador — shift', () => {
  it('(3) com o preparo pronto a troca é de ponteiros, rebase uma vez com (dx, dz)', () => {
    const m = prontoParaLeste();
    const pronto = m.coord.prefetch;
    const conteudo = pronto?.conteudo;
    const mapa = pronto?.mapa;
    m.relogio.t += 1;
    m.ordem.length = 0;
    m.irPara(DISPARO + 0.5, 40);

    // Rebase → troca → alvos → cena → copas/URL → registro, sem construir nada.
    expect(m.ordem.slice(0, 7)).toEqual([
      'rebase',
      'trocar',
      'alvos',
      'aplicar',
      'copas',
      'url',
      'registro',
    ]);
    expect(m.ordem).not.toContain('vegetacao');
    expect(m.ordem).not.toContain('cena_sync');
    expect(m.rebases).toEqual([[TAMANHO_CHUNK, 0]]);
    expect(m.pos.x).toBe((DISPARO + 0.5 - TAMANHO_CHUNK) * PX_CELULA);
    expect(m.cena.aplicados).toEqual([conteudo]);
    expect(m.cena.sincronos).toEqual([]);
    expect(m.gerente.origem).toEqual([TAMANHO_CHUNK, 0]);
    expect(m.gerente.mapa).toBe(mapa);
    expect(m.trocas).toHaveLength(1);
    expect(m.trocas[0].origem).toEqual({ x: TAMANHO_CHUNK, y: 0 });
    expect(m.trocas[0].mapa).toBe(mapa);
    expect(m.trocas[0].mundo).toBe(pronto?.mundo);
    expect(m.trocas[0].superficie).toBe(pronto?.superficie);
    expect(m.trocas[0].agua).toBe(pronto?.agua);
    expect(m.coord.deslocamentos).toBe(1);
    expect(m.coord.adiamentos).toBe(0);
    expect(m.coord.pendente).toBeNull();
    expect(m.shifts).toEqual([
      {
        origem: [TAMANHO_CHUNK, 0],
        ms: 0,
        prefetch: true,
        adiado: false,
        worker: 12,
        cena: 21,
        sim: 0,
      },
    ]);
    const janela = m.doTag('GALAPAGO_JANELA');
    expect(janela).toHaveLength(1);
    expect(janela[0].dados).toMatchObject({
      origem: m.trocas[0].origem,
      deslocamento: [TAMANHO_CHUNK, 0],
      corpo: [Number(m.pos.x.toFixed(1)), Number(m.pos.y.toFixed(1))],
      alvos: 7,
      ms: 0,
      prefetch: true,
      prefetchMs: { worker: 12.3, dados: 0, cena: 21, preparo: 0 },
      etapas: { rebase: 0, alvos: 0, cena: 0, copas: 0 },
    });
    expect((janela[0].dados as { origem: unknown }).origem).toBe(m.trocas[0].origem);
    // No mesmo quadro a pré-construção já mira a janela seguinte (32, 0).
    expect(m.porta().pedidos[1]).toMatchObject({ origemX: 2 * TAMANHO_CHUNK, origemZ: 0 });

    // Os quadros seguintes não repetem o shift.
    for (let i = 0; i < 20; i++) m.quadro(1);
    expect(m.rebases).toHaveLength(1);
    expect(m.coord.deslocamentos).toBe(1);
  });

  it('preparo pronto para OUTRA janela não é aplicado: shift pendente e repedido', () => {
    const m = prontoParaLeste();
    const errada = m.coord.prefetch?.conteudo;
    m.irPara(50, DISPARO + 0.5); // cruza o SUL: precisa de (0, 16)
    expect(m.rebases).toEqual([]);
    expect(m.cena.aplicados).toEqual([]);
    expect(m.coord.pendente).toEqual([0, TAMANHO_CHUNK]);
    expect(m.cena.descartados).toEqual([errada]);
    expect(m.porta().pedidos[1]).toMatchObject({ origemX: 0, origemZ: TAMANHO_CHUNK });
  });

  it('(7) worker com erro: sem pré-construção, shift pendente e síncrono só na borda da Mundo', () => {
    const m = montar({ pos: [60, 40] });
    m.porta().ouvinte.erro('boom');
    expect(m.coord.workerFalhou).toBe(true);
    expect(m.coord.workerAtivo).toBe(false);
    expect(m.porta().encerrada).toBe(true);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toEqual([
      { nivel: 'aviso', tag: 'GALAPAGO_PREFETCH_ERRO', dados: 'boom' },
    ]);
    m.coord.iniciarPrefetch(); // não religa
    expect(m.criacoes()).toBe(1);

    for (let i = 0; i < 30; i++) m.quadro(1);
    expect(m.porta().pedidos).toEqual([]);
    expect(m.coord.prefetch).toBeNull();

    // Cruza o disparo: pendente, sem reconstruir.
    m.irPara(DISPARO + 0.5, 40);
    expect(m.coord.pendente).toEqual([TAMANHO_CHUNK, 0]);
    expect(m.coord.adiamentos).toBe(1);
    expect(m.rebases).toEqual([]);
    expect(m.gerente.origem).toEqual([0, 0]);

    // Anda até UMA fração antes da borda da Mundo: ainda espera.
    const borda = LARGURA_JANELA - BORDA_ESPERA_CELULAS;
    m.irPara(borda - 0.01, 40);
    expect(m.rebases).toEqual([]);
    expect(m.cena.sincronos).toEqual([]);
    expect(m.coord.adiamentos).toBe(1);

    // Na borda: último recurso síncrono, na ordem de sempre.
    m.relogio.t += 1;
    m.ordem.length = 0;
    m.irPara(borda, 40);
    expect(m.ordem).toEqual([
      'vegetacao',
      'mundo',
      'rebase',
      'superficie',
      'agua',
      'trocar',
      'alvos',
      'cena_sync',
      'copas',
      'url',
      'registro',
    ]);
    expect(m.rebases).toEqual([[TAMANHO_CHUNK, 0]]);
    expect(m.gerente.origem).toEqual([TAMANHO_CHUNK, 0]);
    expect(m.cena.sincronos).toEqual([m.gerente.mapa]);
    expect(m.trocas[0].mapa).toBe(m.gerente.mapa);
    expect(m.trocas[0].origem).toEqual({ x: TAMANHO_CHUNK, y: 0 });
    expect(m.coord.deslocamentos).toBe(1);
    expect(m.coord.pendente).toBeNull();
    expect(m.coord.adiamentos).toBe(1);
    expect(m.shifts).toEqual([
      { origem: [TAMANHO_CHUNK, 0], ms: 0, prefetch: false, adiado: true, pref: null },
      { origem: [TAMANHO_CHUNK, 0], ms: 0, prefetch: false, adiado: false },
    ]);
    const janela = m.doTag('GALAPAGO_JANELA');
    expect(janela).toHaveLength(1);
    expect(janela[0].dados).toEqual({
      origem: { x: TAMANHO_CHUNK, y: 0 },
      deslocamento: [TAMANHO_CHUNK, 0],
      corpo: [Number(m.pos.x.toFixed(1)), Number(m.pos.y.toFixed(1))],
      alvos: 7,
      ms: 0,
      prefetch: false,
      msBruto: 0,
      etapas: {
        janela: 0,
        vegetacao: 0,
        mundo: 0,
        rebase: 0,
        superficie: 0,
        agua: 0,
        alvos: 0,
        cena: 0,
        copas: 0,
      },
      cena: medicaoFalsa(),
    });
    expect(relatorioStreaming(m.coord)).toEqual({
      ultimo_shift_ms: 0,
      deslocamentos: 1,
      adiamentos: 1,
      pendente: null,
      pref: null,
    });
  });

  it('regressão: o fallback síncrono descarta o preparo que virou a janela atual', () => {
    const m = montar({ pos: [60, 40] });
    m.cena.passosPorConteudo = 1;
    m.quadro(1); // pede (16, 0); o Worker demora
    const velho = m.porta().pedidos[0];
    m.irPara(DISPARO + 0.5, 40); // shift pendente em (16, 0)
    m.irPara(LARGURA_JANELA - BORDA_ESPERA_CELULAS, 40); // borda: síncrono
    expect(m.cena.sincronos).toHaveLength(1);
    expect(m.gerente.origem).toEqual([TAMANHO_CHUNK, 0]);

    // O preparo de (16, 0) saiu; no mesmo quadro já se pede a seguinte (32, 0).
    expect(m.porta().pedidos.map((p) => [p.origemX, p.origemZ])).toEqual([
      [TAMANHO_CHUNK, 0],
      [2 * TAMANHO_CHUNK, 0],
    ]);
    const proximo = m.porta().pedidos[1];
    m.porta().responder(velho); // atrasada: ignorada
    expect(m.coord.prefetch).toMatchObject({
      id: proximo.id,
      fase: 'pedido',
      origem: [2 * TAMANHO_CHUNK, 0],
    });
    m.porta().responder(proximo);

    // Recua e avança: nenhuma duplicata 'pronto' da janela atual.
    for (let i = 0; i < 5; i++) m.quadro(-1);
    expect(m.coord.prefetch).toMatchObject({ fase: 'pronto', origem: [2 * TAMANHO_CHUNK, 0] });
    expect(m.cena.preparados.map((c) => c.mapa.origem)).toEqual([[2 * TAMANHO_CHUNK, 0]]);

    // O próximo shift troca pela pré-construção: um fallback só, um adiamento só.
    m.irPara(DISPARO + 0.5, 40);
    expect(m.gerente.origem).toEqual([2 * TAMANHO_CHUNK, 0]);
    expect(m.rebases).toEqual([
      [TAMANHO_CHUNK, 0],
      [TAMANHO_CHUNK, 0],
    ]);
    expect(m.cena.sincronos).toHaveLength(1);
    expect(m.cena.aplicados).toHaveLength(1);
    expect(m.coord.deslocamentos).toBe(2);
    expect(m.coord.adiamentos).toBe(1);
    expect(m.shifts.map((s) => [s.adiado, s.prefetch])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it('regressão: o conteúdo em montagem da janela que virou a atual vai para o descarte', () => {
    const m = montar({ pos: [60, 40] });
    m.cena.passosPorConteudo = 1000; // fica montando
    m.quadro(1);
    m.porta().responder(m.porta().pedidos[0]);
    m.quadro(1);
    const conteudo = m.cena.preparados[0];
    expect(m.coord.prefetch?.fase).toBe('cena');
    m.irPara(DISPARO + 0.5, 40); // pendente na mesma origem (16, 0)
    expect(m.cena.descartados).toEqual([]);

    m.ordem.length = 0;
    m.irPara(LARGURA_JANELA - BORDA_ESPERA_CELULAS, 40); // síncrono
    // Depois do registro e na mesma fila de descarte de sempre.
    expect(m.ordem.slice(m.ordem.indexOf('registro'))).toEqual(['registro', 'descartar']);
    expect(m.cena.descartados).toEqual([conteudo]);
    expect(m.coord.prefetch).toMatchObject({ fase: 'pedido', origem: [2 * TAMANHO_CHUNK, 0] });
  });

  it('Worker que nem nasce: avisa e fica no caminho síncrono', () => {
    const m = montar({ pos: [60, 40], worker: 'lanca' });
    expect(m.coord.workerFalhou).toBe(true);
    expect(m.doTag('GALAPAGO_PREFETCH_ERRO')).toEqual([
      { nivel: 'aviso', tag: 'GALAPAGO_PREFETCH_ERRO', dados: 'sem Worker' },
    ]);
    m.coord.iniciarPrefetch();
    expect(m.criacoes()).toBe(1);
    for (let i = 0; i < 10; i++) m.quadro(1);
    expect(m.coord.prefetch).toBeNull();
  });

  it('(8) shift pendente registra UM adiamento por origem', () => {
    const m = montar({ pos: [60, 40] });
    m.quadro(1); // pede (16, 0), que nunca responde
    m.irPara(DISPARO + 0.5, 40);
    expect(m.coord.pendente).toEqual([TAMANHO_CHUNK, 0]);
    for (let i = 0; i < 30; i++) m.quadro(1);
    expect(m.coord.adiamentos).toBe(1);
    expect(m.shifts).toEqual([
      { origem: [TAMANHO_CHUNK, 0], ms: 0, prefetch: false, adiado: true, pref: 'pedido' },
    ]);
    expect(linhaPainelStreaming(m.coord)).toBe('shift 0.0ms  n 0  pref pedido');
    expect(relatorioStreaming(m.coord)).toMatchObject({
      adiamentos: 1,
      pendente: [TAMANHO_CHUNK, 0],
      pref: { fase: 'pedido', worker_ms: 0 },
    });

    // Outra origem (cruza também o sul): segundo adiamento.
    m.irPara(DISPARO + 1, DISPARO + 0.5);
    expect(m.coord.pendente).toEqual([TAMANHO_CHUNK, TAMANHO_CHUNK]);
    expect(m.coord.adiamentos).toBe(2);
    expect(m.shifts.map((s) => s.origem)).toEqual([
      [TAMANHO_CHUNK, 0],
      [TAMANHO_CHUNK, TAMANHO_CHUNK],
    ]);

    // De volta ao miolo: o shift deixa de ser pedido e a pendência some.
    m.irPara(40, 40);
    expect(m.coord.pendente).toBeNull();
    expect(m.coord.adiamentos).toBe(2);
    expect(m.rebases).toEqual([]);
  });
});
