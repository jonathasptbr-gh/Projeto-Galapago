import { type Comandos, temRumo } from './comandos';
import { fatorSensibilidade, Gestos, type EventoGesto, type GestoCancelado, type Limiares } from './gestos';
import { FOLGA_TOQUE_PX, type Tocavel, toqueAtira } from './toque';
import { passoTraco } from './trajetoria';
import type { Vec2 } from './vec';

/**
 * CAMINHO — o jeito de jogar com um dedo só (docs/guias/criatura.md#gestos-e-traço):
 * o que o dedo faz na tela vira pedido aos comandos (`sim/comandos`). Aqui mora o
 * gesto em curso; qual dedo é o do gesto e o giro da câmera, quem chama decide.
 *
 * Pontos de tela em px de CSS; de mundo, em px da sim, locais da janela (`rebasear`).
 */

/** O que o caminho lê do jogo, a cada uso. */
export interface LeituraDoCaminho {
  /** O chão sob o ponto da tela, ou `null` quando ele não projeta no chão (acima do horizonte). */
  chao(tela: Vec2): Vec2 | null;
  /** Ela, como o dedo a acerta agora. */
  animal(): Tocavel | null;
  comFogo(): boolean;
  /** O multiplicador do jogador sobre o ganho do traço. */
  sensibilidade(): number;
  /** ms, o mesmo relógio dos gestos. */
  agora(): number;
  /** Um traço começou a ser desenhado. */
  tracoNovo(): void;
}

/** O retrato do instante em que o dedo do toque saiu: o toque só se decide depois da janela do duplo. */
interface ToqueSolto {
  ponto: Vec2 | null;
  animal: Tocavel | null;
  destino: Vec2 | null;
  t: number;
}
/** O retrato vale até isto (ms). */
const RETRATO_MS = 1000;

/** A ação de cada gesto, pela tabela `mapa` de `gestos.json`; o toque e o traço não passam por ela. */
export function acaoDoGesto(gesto: string, mapa: Record<string, string>): string | null {
  if (gesto === 'toque_duplo') return mapa.toque_duplo || null;
  if (gesto === 'segurar_inicio') return mapa.segurar ?? 'segurar';
  return gesto === 'segurar_fim' ? 'soltar_segurar' : null;
}

export type Caminho = ReturnType<typeof criarCaminho>;

export function criarCaminho(comandos: Comandos, cfg: { limiares: Limiares; mapa: Record<string, string> }, le: LeituraDoCaminho) {
  const gestos = new Gestos(cfg.limiares);
  /** O traço em curso no chão, quantos pontos da tela já entraram nele e onde ela estava quando o dedo desceu. */
  let pontos: Vec2[] = [];
  let lidos = 0;
  let origem: Vec2 = { x: 0, y: 0 };
  /** O traço em curso já foi pedido ao corpo? */
  let pedido = false;
  let toqueSolto: ToqueSolto | null = null;
  /** Pontos da tela que não viraram chão: o número do relatório. */
  let perdidos = 0;

  const pedir: Record<string, () => void> = {
    pular: () => void comandos.pular(),
    segurar() {
      const corpo = comandos.corpo();
      if (corpo) void (temRumo(corpo) ? comandos.correr() : comandos.cavar());
    },
    soltar_segurar: () => void comandos.pararDeCorrer(),
  };

  function zerarTraco(): void {
    pontos = [];
    lidos = 0;
  }
  function partirDela(): void {
    const corpo = comandos.corpo();
    origem = corpo ? { ...corpo.pos } : { x: 0, y: 0 };
    zerarTraco();
  }

  /**
   * Traço FIXO no chão: cada novo ponto de tela entra como DELTA de mundo a partir
   * do ponto anterior. O primeiro ponto nasce no corpo, não no dedo. Como a
   * câmera acompanha o animal, converter a tela absoluta a cada quadro moveria o
   * traço; acumular os deltas mantém o desenho parado no chão.
   *
   * Ponto de tela sem projeção no chão é PULADO, e não volta a ser lido.
   */
  function lerTraco(): Vec2[] {
    const tela = gestos.pontos();
    for (; lidos < tela.length; lidos++) {
      if (lidos === 0) {
        pontos.push({ ...origem });
        continue;
      }
      const de = tela[lidos - 1], ate = tela[lidos], a = le.chao(de), b = le.chao(ate);
      // O delta de TELA decide o ganho (2× para os lados e para baixo, 1× para cima): no retrato,
      // o traço lateral e o para baixo não morrem na borda antes de a câmera girar.
      const ganho = fatorSensibilidade(ate.x - de.x, ate.y - de.y) * le.sensibilidade();
      const ponto = a && b && passoTraco(pontos[pontos.length - 1] ?? origem, a, b, ganho);
      if (ponto) pontos.push(ponto);
      else perdidos++;
    }
    return pontos;
  }

  /** O TOQUE: no meio de um traço e com FOGO, atira para o destino dele; nela e no vazio, nada. */
  function tocar(noChao: Vec2 | null): void {
    // o retrato do instante em que o dedo saiu, senão o de agora
    const solto = toqueSolto && le.agora() - toqueSolto.t < RETRATO_MS ? toqueSolto : null;
    toqueSolto = null;
    const { ponto, animal, destino } = solto ?? { ponto: noChao, animal: le.animal(), destino: comandos.corpo()?.destinoDoTraco() ?? null };
    if (destino && toqueAtira(ponto, animal, FOLGA_TOQUE_PX, destino, le.comFogo())) comandos.atirar(destino);
  }

  function tratar(eventos: EventoGesto[]): void {
    for (const ev of eventos) {
      if (ev.gesto === 'trajetoria') {
        comandos.concluirTraco(lerTraco(), !pedido);
        pedido = false;
      } else if (ev.gesto === 'toque') {
        tocar(ev.pontos.map((p) => le.chao(p)).filter((p) => p !== null).at(-1) ?? null);
      } else {
        const acao = acaoDoGesto(ev.gesto, cfg.mapa);
        if (acao && Object.hasOwn(pedir, acao)) pedir[acao]();
      }
    }
  }

  /** O traço novo faz a câmera voltar a segui-lo, e o toque de antes dele já não atira para o caminho velho. */
  function comecouTraco(): void {
    le.tracoNovo();
    if (toqueSolto) toqueSolto.destino = null;
  }

  /**
   * TOQUE INTERROMPIDO: ser cancelado NÃO é soltar. O que o toque começou é anulado
   * (o traço ao vivo deixa de ser caminho, o segurar não deixa cauda nem termina a
   * habilidade) e nada do que a soltura faria (tiro, bote, fechar a rota) acontece.
   */
  function anular(estado: GestoCancelado | null): void {
    if (!estado) return;
    comandos.largarTraco();
    if (estado.desenhando && pedido) comandos.desfazerCaminho();
    if (estado.segurando) comandos.interromper();
    pedido = false;
    zerarTraco();
  }

  return {
    // ---------------------------------------------------------------- o dedo
    baixar(dedo: number, p: Vec2, t: number): void {
      partirDela();
      gestos.iniciar(dedo, p, t);
    },
    mover(dedo: number, p: Vec2, t: number): void {
      // Arrastar o dedo que segurava começa um traço ali, sem parar a corrida.
      const de = gestos.inicio();
      if (gestos.ativo() && !gestos.desenhando() && gestos.segurando() && Math.hypot(p.x - de.x, p.y - de.y) > cfg.limiares.desenho_min_px) {
        partirDela();
        comecouTraco();
        gestos.recomecar(p, t);
        pedido = false;
      }
      const desenhava = gestos.desenhando();
      gestos.mover(dedo, p, t);
      if (!desenhava && gestos.desenhando()) comecouTraco();
      // Aqui NÃO se refaz a rota: ela é refeita uma vez por quadro, em `desenhar`.
    },
    /** `sob`: o ponto da tela de agora, que pode não ser o do gesto se ela girou com o dedo nela. */
    soltar(dedo: number, p: Vec2, sob: Vec2, t: number): void {
      // o toque anterior, vencido, sai com o retrato dele (o de baixo o trocaria); o segurar não nasce na subida
      tratar(gestos.tick(t, true));
      if (gestos.ativo() && !gestos.desenhando() && !gestos.segurando()) {
        toqueSolto = { ponto: le.chao(sob), animal: le.animal(), destino: comandos.corpo()?.destinoDoTraco() ?? null, t: le.agora() };
      }
      tratar(gestos.soltar(dedo, p, t));
    },
    /** O sistema tirou este dedo; se não é o do gesto, nada. */
    perder: (dedo: number): void => anular(gestos.cancelar(dedo, le.agora())),
    /** O gesto em curso e o toque que esperava deixam de valer. */
    cancelar: (): void => anular(gestos.cancelarTudo(le.agora())),

    // --------------------------------------------------------------- o quadro
    /** O que o tempo decide: o segurar, e o toque sem segundo toque. */
    decidir: (t: number): void => tratar(gestos.tick(t)),
    /** O traço ao vivo vira caminho, uma vez por quadro. */
    desenhar(): void {
      if (!gestos.desenhando()) return;
      const traco = lerTraco();
      if (traco.length < 2) return;
      comandos.tracar(traco, !pedido);
      pedido = true;
    },
    /** O que o dedo já desenhou vira chão com a câmera de agora (ela vai mudar). */
    fixar(): void {
      if (gestos.desenhando()) lerTraco();
    },
    /** A janela andou: tudo o que é local anda junto (px). */
    rebasear(dx: number, dy: number): void {
      const t = toqueSolto;
      for (const p of [...pontos, origem, t?.ponto, t?.destino, t?.animal?.pos, t?.animal?.visto]) {
        if (!p) continue;
        p.x -= dx;
        p.y -= dy;
      }
    },

    // ------------------------------------------------------------ as perguntas
    desenhando: (): boolean => gestos.desenhando(),
    planejando: (): boolean => gestos.planejando(),
    /** O último ponto do traço em curso no chão. */
    fim: (): Vec2 | null => pontos.at(-1) ?? null,
    perdidos: (): number => perdidos,
  };
}
