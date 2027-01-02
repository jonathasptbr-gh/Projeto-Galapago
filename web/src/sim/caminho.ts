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
  /** Ela, como o tiro a poupa: a folga é larga. */
  animal(): Tocavel | null;
  /** O ponto da tela está em cima do corpo dela, e não do bicho ao lado (`tocaNela`)? */
  nela(tela: Vec2): boolean;
  /** A SENSIBILIDADE que o jogador escolheu para este jeito de jogar. */
  sensibilidade(): number;
  /** ms, o mesmo relógio dos gestos. */
  agora(): number;
  /** Um traço começou a ser desenhado. */
  tracoNovo(): void;
  /** O que se faz no mundo com o dedo parado. */
  readonly mundo: Segurar;
}

/** Quem segura: o dedo e a tecla podem segurar juntos. */
export type QuemSegura = 'dedo' | 'tecla';
/** Segurar é o mundo: o ícone manda (`sistemas/interacao`). */
export interface Segurar {
  /** O dedo desceu ali (px de CSS): se for num item, é ele o alvo. */
  baixou(tela: Vec2): void;
  /** Segura: faz o que o ícone mostra. Pede-se a cada quadro, enquanto segura; devolve se está com ela. */
  segurar(quem: QuemSegura): boolean;
  /** Ele não segura mais: sem outro que segure, o que não se completou não acontece. */
  soltar(quem: QuemSegura): void;
}

/** O retrato do instante em que o dedo do toque saiu: o toque só se decide depois da janela do duplo. */
interface ToqueSolto {
  ponto: Vec2 | null;
  animal: Tocavel | null;
  destino: Vec2 | null;
  /** O tiro dela já tinha saído: é o segundo toque. */
  segundo: boolean;
  /** O dedo estava em cima dela. */
  nela: boolean;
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

/** O segundo dedo, com o primeiro já andando. */
export interface SegundoDedo {
  baixar(dedo: number, p: Vec2, t: number): void;
  /** Devolve quantos px de giro da câmera rende cada px dele: 0, não a gira. */
  mover(dedo: number, p: Vec2, t: number): number;
  soltar(dedo: number, p: Vec2, sob: Vec2, t: number): void;
  perder(dedo: number): void;
  /** O primeiro saiu e ele ficou com a direção: daqui ele é o do gesto, e quem descer é o segundo. */
  dirige(): boolean;
}
/** O que todo jeito de jogar com os dedos sabe fazer: o caminho e o joystick (`sim/joystick`). */
export type Gesto = ReturnType<typeof criarCaminho>;

export function criarCaminho(comandos: Comandos, cfg: { limiares: Limiares; mapa: Record<string, string> }, le: LeituraDoCaminho) {
  const gestos = new Gestos(cfg.limiares);
  /** O traço em curso no chão, quantos pontos da tela já entraram nele e onde ela estava quando ele começou. */
  let pontos: Vec2[] = [];
  let lidos = 0;
  let origem: Vec2 = { x: 0, y: 0 };
  /** O traço em curso já foi pedido ao corpo? */
  let pedido = false;
  let toqueSolto: ToqueSolto | null = null;
  /** O segurar de agora é o do ícone. */
  let noMundo = false;
  /** Pontos da tela que não viraram chão: o número do relatório. */
  let perdidos = 0;

  const pedir: Record<string, () => void> = {
    pular: () => void comandos.pular(),
    segurar() {
      noMundo = le.mundo.segurar('dedo');
      if (!noMundo) comandos.correr();
    },
    soltar_segurar: () => (noMundo ? undefined : void comandos.pararDeCorrer()),
  };
  /**
   * Com pouco caminho pela frente, ou nenhum, o dedo que parou de desenhar faz o de quem está parada, sem precisar
   * levantar. Sem o que fazer, o traço segue aberto: mexer o dedo o continua.
   */
  function segurarNoFim(): void {
    noMundo = le.mundo.segurar('dedo');
    if (!noMundo) return;
    gestos.segurarAqui();
    pedido = false;
    zerarTraco();
  }
  /** O dedo está parado, segurando; arrastado dali, desenha, e a corrida que ele pediu continua. */
  const segura = (): boolean => gestos.segurando() && !gestos.desenhando();
  /** O dedo não segura mais no lugar: o que fazia no mundo acaba. */
  function soltarOMundo(): void {
    noMundo = false;
    le.mundo.soltar('dedo');
  }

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

  const retrato = (ponto: Vec2 | null, tela: Vec2): ToqueSolto => {
    const corpo = comandos.corpo();
    return { ponto, animal: le.animal(), destino: corpo?.destinoDoTraco() ?? null, segundo: corpo?.tiroSolto() ?? false, nela: le.nela(tela), t: le.agora() };
  };
  /** O TOQUE: nela, liga e desliga o elemento; fora dela, o golpe do corpo, no que está sob o dedo. Com o tiro ligado, no meio de um traço, atira para o destino dele; nela e no vazio, nada. Com o tiro já solto, em qualquer lugar, abre a cratera nele. */
  function tocar(noChao: Vec2 | null, tela: Vec2): void {
    // o retrato do instante em que o dedo saiu, senão o de agora
    const solto = toqueSolto && le.agora() - toqueSolto.t < RETRATO_MS ? toqueSolto : null;
    toqueSolto = null;
    const { ponto, animal, destino, segundo, nela } = solto ?? retrato(noChao, tela), atira = comandos.corpo()?.tiroNoToque;
    if (atira && segundo) comandos.segundoToque();
    else if (nela) comandos.alternarElemento();
    else if (!atira) comandos.golpear(ponto);
    else if (toqueAtira(ponto, animal, FOLGA_TOQUE_PX, destino)) comandos.atirar(destino);
  }

  function tratar(eventos: EventoGesto[]): void {
    for (const ev of eventos) {
      if (ev.gesto === 'trajetoria') {
        comandos.concluirTraco(lerTraco(), !pedido);
        pedido = false;
      } else if (ev.gesto === 'toque') {
        tocar(ev.pontos.map((p) => le.chao(p)).filter((p) => p !== null).at(-1) ?? null, ev.fim);
      } else {
        const acao = acaoDoGesto(ev.gesto, cfg.mapa);
        if (acao && Object.hasOwn(pedir, acao)) pedir[acao]();
      }
    }
  }

  /** O caminho nasce nela, onde ela está agora, e a câmera volta a segui-lo. */
  function comecouTraco(): void {
    partirDela();
    le.tracoNovo();
    // O toque de antes já não atira para o caminho velho.
    if (toqueSolto) toqueSolto.destino = null;
  }

  /**
   * TOQUE INTERROMPIDO: ser cancelado NÃO é soltar. O que o toque começou é anulado
   * (o traço ao vivo deixa de ser caminho, o segurar não deixa
   * cauda) e nada do que a soltura faria (tiro, bote, fechar a rota) acontece.
   */
  function anular(estado: GestoCancelado | null): void {
    if (!estado) return;
    if (estado.desenhando && pedido) comandos.desfazerCaminho();
    if (estado.segurando && !noMundo) comandos.interromper();
    soltarOMundo();
    pedido = false;
    zerarTraco();
  }

  return {
    // ---------------------------------------------------------------- o dedo
    baixar(dedo: number, p: Vec2, t: number): void {
      zerarTraco();
      if (!gestos.ativo()) le.mundo.baixou(p);
      gestos.iniciar(dedo, p, t);
    },
    mover(dedo: number, p: Vec2, t: number): void {
      // Arrastar o dedo que segurava começa um traço ali, sem parar a corrida.
      const de = gestos.inicio();
      if (segura() && Math.hypot(p.x - de.x, p.y - de.y) > cfg.limiares.desenho_min_px) {
        comecouTraco();
        gestos.recomecar(p, t);
        pedido = false;
      }
      const desenhava = gestos.desenhando();
      gestos.mover(dedo, p, t);
      if (gestos.desenhando()) soltarOMundo();
      if (!desenhava && gestos.desenhando()) comecouTraco();
      // Aqui NÃO se refaz a rota: ela é refeita uma vez por quadro, em `desenhar`.
    },
    /** `sob`: o ponto da tela de agora, que pode não ser o do gesto se ela girou com o dedo nela. */
    soltar(dedo: number, p: Vec2, sob: Vec2, t: number): void {
      // o toque anterior, vencido, sai com o retrato dele (o de baixo o trocaria); o segurar não nasce na subida
      tratar(gestos.tick(t, true));
      if (gestos.ativo() && !gestos.desenhando() && !gestos.segurando()) {
        toqueSolto = retrato(le.chao(sob), sob);
      }
      tratar(gestos.soltar(dedo, p, t));
      if (!gestos.ativo()) soltarOMundo();
    },
    /** O sistema tirou este dedo; se não é o do gesto, nada. */
    perder: (dedo: number): void => anular(gestos.cancelar(dedo, le.agora())),
    /** O gesto em curso e o toque que esperava deixam de valer. */
    cancelar: (): void => anular(gestos.cancelarTudo(le.agora())),

    // --------------------------------------------------------------- o quadro
    /** O que o tempo decide: o segurar, também o do dedo que parou no fim do traço, e o toque sem segundo toque. */
    decidir(t: number): void {
      tratar(gestos.tick(t));
      const corpo = comandos.corpo();
      if (gestos.repousa() && corpo && !temRumo(corpo)) segurarNoFim();
      // o dedo segue ali: a corrida acabou junto da comida, ou o que ela fazia foi interrompido
      else if (segura() && le.mundo.segurar('dedo')) noMundo = true;
    },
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
    /** O primeiro dedo já a leva: outro que desça não forma par com ele. */
    conduz: (): boolean => gestos.desenhando(),
    /** Sem ele, o segundo dedo só gira a câmera. */
    segundo: null as SegundoDedo | null,
    planejando: (): boolean => gestos.planejando(),
    /** O último ponto do traço em curso no chão. */
    fim: (): Vec2 | null => pontos.at(-1) ?? null,
    /** O ângulo do dedo que a leva pela direção com o "para cima" da tela (rad, à direita positivo); `null` quando ele não a leva assim. */
    angulo: (): number | null => null,
    /** O dedo parou de andar, e a câmera já pode virar com ele. */
    sossegado: (): boolean => true,
    /** A câmera girou sozinha `rad`: o traço é do chão, e não muda. */
    girou: (_rad: number): void => undefined,
    perdidos: (): number => perdidos,
  };
}
