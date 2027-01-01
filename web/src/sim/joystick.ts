import { acaoDoGesto, type Gesto, type LeituraDoCaminho } from './caminho';
import type { Comandos } from './comandos';
import { fatorSensibilidade, Gestos, PX_POR_MM, TREMOR_PX, type EventoGesto, type Limiares } from './gestos';
import { direcaoNoChao } from './teclado';
import { FOLGA_TOQUE_PX, toqueAtira } from './toque';
import { passoTraco } from './trajetoria';
import { type Vec2, add, distance, mul, sub, v2 } from './vec';

/**
 * JOYSTICK INVISÍVEL — o outro jeito de jogar com os dedos (docs/guias/criatura.md#joystick-invisível): os mesmos
 * gestos do caminho (`Gestos`) e os mesmos comandos, com o traço trocado pela direção. O primeiro dedo anda; o
 * segundo, com ela andando, toca, corre ou gira a câmera. O que começa a arrastar com o tiro carregando o mira. Qual dedo é qual, `sim/dois_dedos` diz.
 *
 * Pontos de tela em px de CSS. Nada aqui é ponto do mundo: a janela pode andar.
 */
export interface DefsJoystick {
  /** Do centro até isto (mm de tela), do passo ao trote. O dedo que passa disso puxa o centro. */
  raio_mm: number;
  /** O passo, em fração do trote. */
  passo: number;
}

/** O que o joystick lê do jogo, a cada uso. */
export type LeituraDoJoystick = Pick<LeituraDoCaminho, 'chao' | 'animal' | 'sensibilidade' | 'agora' | 'mundo'> & {
  /** O giro da câmera: a direção é a da tela. */
  yaw(): number;
};

/** O `angulo` lê um ponto que o dedo puxa por um fio deste comprimento (px): o tremor dele, perto do centro, não é um rumo novo. */
const FIO_PX = 8;

/** O tiro sem caminho sai para a frente dela, até onde ele alcança: isto (px) é mais longe que qualquer um. */
const A_FRENTE_PX = 4096;

/** `p`, puxado por um fio de `fio` px preso em `dedo`. */
function puxado(p: Vec2, dedo: Vec2, fio: number): Vec2 {
  const longe = distance(p, dedo);
  return longe > fio ? add(dedo, mul(sub(p, dedo), fio / longe)) : p;
}

export function criarJoystick(
  comandos: Comandos, cfg: { limiares: Limiares; mapa: Record<string, string>; joystick: DefsJoystick }, le: LeituraDoJoystick
): Gesto {
  /** Cada dedo com o gesto dele, e o que ele tocou ao sair: o toque só se decide depois da janela do duplo. */
  const novo = () => ({ gestos: new Gestos(cfg.limiares), solto: { nela: false, segundo: false } });
  type Dedo = ReturnType<typeof novo>;
  const anda = novo(), outro = novo();
  const raio = cfg.joystick.raio_mm * PX_POR_MM;
  /** Onde está o dedo que anda, e o centro do joystick: nasce onde ele tocou e o segue, a no máximo `raio`. */
  let onde: Vec2 = v2(0, 0), centro: Vec2 = v2(0, 0);
  /** Foi este joystick que a pôs a andar, e a correr. */
  let dirigia = false, corria = false;
  /** O ponto que o dedo que anda puxa pelo fio. */
  let firme: Vec2 = v2(0, 0);
  /** O dedo que leva o marcador do tiro, até sair, e o ponto da tela de onde ele ainda não o levou. */
  let mira: Dedo | null = null, miraDe: Vec2 = v2(0, 0);

  const frente = (): Vec2 | null => {
    const corpo = comandos.corpo();
    return corpo && add(corpo.pos, mul(corpo.olhar, A_FRENTE_PX));
  };
  function tratar(dedo: Dedo, eventos: EventoGesto[]): void {
    for (const ev of eventos) {
      if (ev.gesto === 'toque') {
        const alvo = frente();
        if (dedo.solto.segundo) comandos.segundoToque();
        else if (alvo && !dedo.solto.nela) comandos.atirar(alvo);
      } else if (acaoDoGesto(ev.gesto, cfg.mapa) === 'pular') comandos.pular();
    }
  }
  /** O dedo leva o marcador como desenharia um caminho: a partir dela, e pelo que anda no chão. Assim a câmera que gira não o arrasta. */
  function levarMira(p: Vec2): void {
    const corpo = comandos.corpo(), a = le.chao(miraDe), b = le.chao(p), de = corpo?.mira() ?? corpo?.miraDe()?.de;
    const ate = a && b && de && passoTraco(de, a, b, fatorSensibilidade(p.x - miraDe.x, p.y - miraDe.y) * le.sensibilidade());
    if (ate) comandos.mirar(ate);
    miraDe = { ...p };
  }
  function mover(dedo: Dedo, id: number, p: Vec2, t: number): void {
    const { gestos } = dedo, arrastava = gestos.desenhando();
    gestos.mover(id, p, t);
    if (!arrastava && gestos.desenhando()) {
      // Quem arrasta não vai tocar: o toque de antes já vale, e o tiro dele carrega com este dedo mirando.
      for (const d of [anda, outro]) tratar(d, d.gestos.adiantar());
      // O segundo dedo que já corre segue correndo.
      if (!mira && !(dedo === outro && corria) && comandos.corpo()?.miraDe()) {
        mira = dedo;
        miraDe = gestos.inicio();
      }
    }
    if (mira === dedo) levarMira(p);
  }
  function soltar(dedo: Dedo, id: number, p: Vec2, sob: Vec2, t: number): void {
    // o toque anterior, vencido, sai com o retrato dele
    tratar(dedo, dedo.gestos.tick(t, true));
    if (dedo.gestos.ativo() && !dedo.gestos.desenhando() && !dedo.gestos.segurando()) {
      dedo.solto = { nela: !toqueAtira(le.chao(sob), le.animal(), FOLGA_TOQUE_PX, frente()), segundo: comandos.corpo()?.tiroSolto() ?? false };
    }
    if (mira === dedo) {
      levarMira(p);
      comandos.dispararNaMira();
      mira = null;
    }
    tratar(dedo, dedo.gestos.soltar(id, p, t));
  }

  /** A direção é a da tela, na câmera de agora; de volta ao centro, ou sem dedo, ela para. */
  function dirigir(): void {
    // Andando, só para um pouco para dentro da beira: o dedo que treme nela não liga e desliga a marcha.
    const beira = cfg.limiares.toque_max_px - (dirigia ? TREMOR_PX : 0), longe = distance(onde, centro);
    if (anda.gestos.desenhando() && mira !== anda && longe > beira) {
      const { passo } = cfg.joystick, quanto = Math.min(1, (longe - beira) / (raio - beira));
      firme = puxado(firme, onde, FIO_PX);
      dirigia = comandos.dirigir(mul(direcaoNoChao(onde.x - centro.x, centro.y - onde.y, le.yaw()), passo + (1 - passo) * quanto), 'livre');
    } else if (dirigia) dirigia = comandos.dirigir(v2(0, 0), 'livre');
  }
  /** O segundo dedo que segura corre enquanto ela anda, mas só depois do tiro que carrega: até lá ele pode mirar; se a corrida acaba sozinha (um golpe), volta quando puder. */
  function correr(): void {
    const corpo = comandos.corpo(), corre = corpo?.correndo() ?? false;
    const quer = outro.gestos.segurando() && mira !== outro && dirigia && !corpo?.carregando();
    if (quer && !corre) comandos.correr();
    else if (!quer && corria && corre) comandos.pararDeCorrer();
    corria = quer;
  }
  function anular(dedo: Dedo): void {
    dedo.gestos.cancelarTudo(le.agora());
    if (mira === dedo) {
      comandos.largarMira();
      mira = null;
    }
    if (corria) comandos.interromper();
    corria = false;
    if (dedo !== anda) return;
    le.mundo.soltar('dedo');
    dirigir();
  }

  return {
    // ------------------------------------------------- o dedo que anda, toca e segura
    baixar(id, p, t) {
      if (!anda.gestos.ativo()) le.mundo.baixou(p);
      anda.gestos.iniciar(id, p, t);
      onde = firme = centro = { ...p };
    },
    mover(id, p, t) {
      mover(anda, id, p, t);
      onde = { ...p };
      centro = puxado(centro, onde, raio);
      // Com ela andando, os dois juntos: a câmera lê o ângulo também no quadro lento, antes do `decidir`.
      if (dirigia) firme = puxado(firme, onde, FIO_PX);
      if (anda.gestos.desenhando()) le.mundo.soltar('dedo');
    },
    soltar(id, p, sob, t) {
      soltar(anda, id, p, sob, t);
      le.mundo.soltar('dedo');
    },
    perder: () => anular(anda),
    cancelar() {
      anular(outro);
      anular(anda);
    },

    // ------------------------------------------------- o segundo, com o primeiro andando
    segundo: {
      baixar: (id, p, t) => void outro.gestos.iniciar(id, p, t),
      /** Devolve se ele gira a câmera. O que ele faz se decide uma vez: quem segurou corre até sair, mesmo que deslize. */
      mover(id, p, t) {
        mover(outro, id, p, t);
        return mira !== outro && (!outro.gestos.ativo() || outro.gestos.desenhando() && !outro.gestos.segurando());
      },
      soltar: (id, p, sob, t) => soltar(outro, id, p, sob, t),
      perder: () => anular(outro),
    },

    // ------------------------------------------------- o quadro
    decidir(t) {
      tratar(anda, anda.gestos.tick(t));
      tratar(outro, outro.gestos.tick(t));
      dirigir();
      correr();
      if (anda.gestos.segurando() && !anda.gestos.desenhando()) le.mundo.segurar('dedo');
    },
    desenhar: () => undefined,
    fixar: () => undefined,
    rebasear: () => undefined,

    // ------------------------------------------------- as perguntas
    desenhando: () => false,
    conduz: () => anda.gestos.desenhando(),
    planejando: () => false,
    fim: () => null,
    /** O do dedo que anda com o "para cima" da tela, à direita positivo; parado o tremor. */
    angulo: () => dirigia ? Math.atan2(firme.x - centro.x, centro.y - firme.y) : null,
    perdidos: () => 0,
  };
}
