import { acaoDoGesto, type Gesto, type LeituraDoCaminho } from './caminho';
import type { Comandos } from './comandos';
import { fatorSensibilidade, Gestos, PX_POR_MM, TREMOR_PX, type EventoGesto, type Limiares } from './gestos';
import { direcaoNoChao } from './teclado';
import { FOLGA_TOQUE_PX, toqueAtira } from './toque';
import { passoTraco } from './trajetoria';
import { type Vec2, add, distance, dot, mul, normalized, sub, v2 } from './vec';

/**
 * JOYSTICK INVISÍVEL — o outro jeito de jogar com os dedos (docs/guias/criatura.md#joystick-invisível): os mesmos
 * gestos do caminho (`Gestos`) e os mesmos comandos, com o traço trocado pela direção. O primeiro dedo anda; o
 * segundo, com ela andando, toca, corre ou gira a câmera. O que começa a arrastar com o tiro carregando o mira. Se o primeiro
 * sai com o segundo segurando a corrida, é este que passa a dirigir (`assumir`). Qual dedo é qual, `sim/dois_dedos` diz.
 *
 * Pontos de tela em px de CSS. Do mundo, só o do toque que ainda não se decidiu (`rebasear`).
 */
export interface DefsJoystick {
  /** O passo, em fração do trote. */
  passo: number;
  /** A virada rápida: a quantos graus do contrário do rumo. */
  leque_graus: number;
  /** Menos que isto, o dedo que treme e escorrega ao sair viraria. */
  virada_min: Pick<MedidasDoJoystick, 'recuo_mm' | 'mm_s'>;
  deitado: MedidasDoJoystick;
  /** A tela em pé é estreita: o dedo anda menos (operador). */
  em_pe: MedidasDoJoystick;
}
/** O que o dedo anda, em cada posição da tela, com a SENSIBILIDADE em 1. */
export interface MedidasDoJoystick {
  /** Do centro até isto (mm de tela), do passo ao trote. O dedo que passa disso puxa o centro. */
  raio_mm: number;
  /** A virada rápida: quanto o dedo volta, e a que velocidade. */
  recuo_mm: number;
  mm_s: number;
  /** Quanto rende o arrasto do segundo dedo que gira a câmera, e o que leva a mira. */
  ganho: number;
}

/** O que o joystick lê do jogo, a cada uso. */
export type LeituraDoJoystick = Pick<LeituraDoCaminho, 'chao' | 'animal' | 'nela' | 'sensibilidade' | 'agora' | 'mundo'> & {
  /** O giro da câmera: a direção é a da tela. */
  yaw(): number;
  /** A tela está em pé? */
  emPe(): boolean;
};

/** O `angulo` lê um ponto que o dedo puxa por um fio deste comprimento (px): o tremor dele, perto do centro, não é um rumo novo. */
const FIO_PX = 8;
/** O dedo sossegou: por este tempo (ms), o ponto do fio não andou mais que isto (px). Um arco devagar do polegar (~20 px/s) ainda é dedo andando. */
const SOSSEGO_MS = 200;
const SOSSEGO_PX = 2;
/** O dedo que assume a direção corre com tudo: do que o outro pedia até lá, a força do joystick sobe de 0 a 1 neste tempo (ms), sem tranco. */
const ACELERA_MS = 400;

/** O tiro sem caminho sai para a frente dela, até onde ele alcança: isto (px) é mais longe que qualquer um. */
const A_FRENTE_PX = 4096;

/** Quanto tempo (ms) para trás o rastro do dedo guarda, e o intervalo entre eventos depois do qual ele recomeça: o dedo parou, ou o quadro travou. */
const RASTRO_MS = 200, FURO_MS = 50;
/** Quanto a volta do dedo pode sair da reta, em fração dela: mais que isto é curva. */
const CURVA = 0.14;
/** Mais depressa que isto (mm/s) não é dedo: são eventos velhos que chegaram juntos, com a mesma hora. */
const DEDO_MAX_MM_S = 3000;

/** `p`, puxado por um fio de `fio` px preso em `dedo`. */
function puxado(p: Vec2, dedo: Vec2, fio: number): Vec2 {
  const longe = distance(p, dedo);
  return longe > fio ? add(dedo, mul(sub(p, dedo), fio / longe)) : p;
}

/**
 * As medidas de `da` com a SENSIBILIDADE `s` do jogador. Ela divide o que vai da folga do toque ao trote, e não o raio todo:
 * assim o passo lento nunca some, e o slider faz efeito de ponta a ponta. A virada acompanha o raio, até o mínimo dela.
 */
export function medidasCom(da: MedidasDoJoystick, s: number, folga_mm: number, min: DefsJoystick['virada_min']): MedidasDoJoystick {
  const raio_mm = da.raio_mm - (da.raio_mm - folga_mm) * (1 - 1 / s), k = raio_mm / da.raio_mm;
  return { raio_mm, recuo_mm: Math.max(min.recuo_mm, da.recuo_mm * k), mm_s: Math.max(min.mm_s, da.mm_s * k), ganho: da.ganho * s };
}

export function criarJoystick(
  comandos: Comandos, cfg: { limiares: Limiares; mapa: Record<string, string>; joystick: DefsJoystick }, le: LeituraDoJoystick
): Gesto {
  /**
   * Cada dedo com o gesto dele, onde ele está e o que ele tocou ao sair: o toque só se decide depois da janela do duplo. `correu`: segurando, ela
   * correu. `daCamera`: desceu com outro dirigindo na corrida; até sair, não corre nem dirige.
   */
  const novo = () => ({ gestos: new Gestos(cfg.limiares), onde: v2(0, 0), correu: false, daCamera: false, solto: { perto: false, nela: false, segundo: false, ponto: null as Vec2 | null } });
  type Dedo = ReturnType<typeof novo>;
  let anda = novo(), outro = novo();
  /** O dedo que anda é o que segurava a corrida: desde quando, e a força que o outro pedia. */
  let assumiu: { em: number; quanto: number } | null = null;
  const daTela = (): MedidasDoJoystick => (le.emPe() ? cfg.joystick.em_pe : cfg.joystick.deitado);
  const com = (da: MedidasDoJoystick, s: number): MedidasDoJoystick => medidasCom(da, s, cfg.limiares.toque_max_px / PX_POR_MM, cfg.joystick.virada_min);
  /** As medidas de agora, de que tela e sensibilidade vieram, e o raio delas (px): `medir` as troca. */
  let base = daTela(), sensivel = le.sensibilidade(), medidas = com(base, sensivel), raio = medidas.raio_mm * PX_POR_MM;
  /** O centro do joystick: nasce onde o dedo que anda tocou e o segue, a no máximo `raio`. */
  let centro: Vec2 = v2(0, 0);
  /** Por onde o dedo que anda passou, e quando, do mais velho ao mais novo. */
  let rastro = [{ p: centro, t: -Infinity }];
  /** Foi este joystick que a pôs a andar, e a correr. */
  let dirigia = false, corria = false;
  /** O dedo pede que ela ande, para onde (na tela) pediu por último, e com que força (0 a 1). */
  let pede = false, rumo: Vec2 = v2(0, -1), quanto = 0;
  /** O ponto que o dedo que anda puxa pelo fio. */
  let firme: Vec2 = v2(0, 0);
  /** Onde esse ponto estava quando andou pela última vez, e a hora. */
  let pouso: Vec2 = v2(0, 0), pousoEm = -Infinity;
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
        const atira = comandos.corpo()?.tiroNoToque;
        if (atira && dedo.solto.segundo) comandos.segundoToque();
        else if (dedo.solto.nela) comandos.alternarElemento();
        else if (!atira) comandos.golpear(dedo.solto.ponto);
        else if (alvo && !dedo.solto.perto) comandos.atirar(alvo);
      } else if (acaoDoGesto(ev.gesto, cfg.mapa) === 'pular') comandos.pular();
    }
  }
  /** O dedo leva o marcador como desenharia um caminho: a partir dela, e pelo que anda no chão. Assim a câmera que gira não o arrasta. */
  function levarMira(p: Vec2): void {
    const corpo = comandos.corpo(), a = le.chao(miraDe), b = le.chao(p), de = corpo?.mira() ?? corpo?.miraDe()?.de;
    const ate = a && b && de && passoTraco(de, a, b, fatorSensibilidade(p.x - miraDe.x, p.y - miraDe.y) * medidas.ganho);
    if (ate) comandos.mirar(ate);
    miraDe = { ...p };
  }
  function mover(dedo: Dedo, id: number, p: Vec2, t: number): void {
    const { gestos } = dedo, arrastava = gestos.desenhando();
    dedo.onde = { ...p };
    gestos.mover(id, p, t);
    if (!arrastava && gestos.desenhando()) {
      // Quem arrasta não vai tocar: o toque de antes já vale, e o tiro dele carrega com este dedo mirando.
      for (const d of [anda, outro]) tratar(d, d.gestos.adiantar());
      // O segundo dedo que já corre segue correndo.
      if (!mira && !(dedo === outro && corria && !assumiu) && comandos.corpo()?.miraDe()) {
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
      const ponto = le.chao(sob);
      dedo.solto = { ponto, nela: le.nela(sob), perto: !toqueAtira(ponto, le.animal(), FOLGA_TOQUE_PX, frente()), segundo: comandos.corpo()?.tiroSolto() ?? false };
    }
    if (mira === dedo) {
      levarMira(p);
      comandos.dispararNaMira();
      mira = null;
    }
    tratar(dedo, dedo.gestos.soltar(id, p, t));
  }

  /**
   * A virada rápida: o dedo que volta depressa, reto e contra o rumo troca o lado na hora, no passo em que vinha, com o
   * centro posto atrás dele. A volta conta de onde ele esteve mais longe do centro; a hora é a dos eventos, e o atraso deles não a muda.
   */
  function virar(p: Vec2, t: number): void {
    const { leque_graus } = cfg.joystick, { recuo_mm, mm_s } = medidas, recuo = recuo_mm * PX_POR_MM;
    let k = 0, longe = 0, perto = rastro.length - 1;
    for (const [i, r] of rastro.entries()) {
      const d = distance(r.p, centro);
      if (d >= longe) [longe, k] = [d, i];
    }
    const de = rastro[k].p, volta = sub(p, de), andou = distance(p, de);
    if (longe <= cfg.limiares.toque_max_px || andou < recuo) return;
    if (dot(sub(de, centro), volta) > -longe * andou * Math.cos((leque_graus * Math.PI) / 180)) return;
    if (rastro.some(({ p: q }, i) => i > k && Math.abs(volta.x * (q.y - de.y) - volta.y * (q.x - de.x)) > CURVA * andou * andou)) return;
    while (distance(rastro[perto].p, p) < recuo / 2) perto--;
    const v = (distance(rastro[perto].p, p) / PX_POR_MM / (t - rastro[perto].t)) * 1000;
    if (v >= mm_s && v <= DEDO_MAX_MM_S) centro = sub(p, mul(volta, longe / andou));
  }
  /** Andando, a beira fica um pouco para dentro: o dedo que treme nela não liga e desliga a marcha. */
  const beira = (): number => cfg.limiares.toque_max_px - (dirigia ? TREMOR_PX : 0);
  /** A tela girou, ou a SENSIBILIDADE mudou: o centro se ajeita na linha do dedo, e ela segue no rumo e no passo em que ia. */
  function medir(): void {
    const da = daTela(), s = le.sensibilidade(), { onde } = anda;
    if (da === base && s === sensivel) return;
    [base, sensivel, medidas] = [da, s, com(da, s)];
    const antes = raio, b = beira(), longe = distance(onde, centro);
    raio = medidas.raio_mm * PX_POR_MM;
    // A volta que já vinha foi medida com as outras medidas: começa daqui.
    rastro = [{ p: onde, t: -Infinity }];
    if (longe <= b) return;
    const k = (b + ((longe - b) * (raio - b)) / (antes - b)) / longe;
    centro = sub(onde, mul(sub(onde, centro), k));
    // Junto com o centro: o ângulo que a câmera lê não muda.
    firme = pouso = sub(onde, mul(sub(onde, firme), k));
  }
  /** O dedo foi a `p` e puxa o fio. */
  function puxar(p: Vec2): void {
    firme = puxado(firme, p, FIO_PX);
    if (distance(firme, pouso) > SOSSEGO_PX) [pouso, pousoEm] = [firme, le.agora()];
  }
  /** O centro e o rastro, com o dedo em `p`. */
  function seguir(p: Vec2, t: number): void {
    const ultimo = rastro[rastro.length - 1], ja = centro;
    // Não se sabe quando ele saiu dali, nem se veio reto: fica o lugar, sem a hora.
    if (t - ultimo.t > FURO_MS) rastro = [{ p: ultimo.p, t: -Infinity }];
    if (anda.gestos.desenhando()) virar(p, t);
    centro = puxado(centro, p, raio);
    // Com o centro noutro lugar, a volta só pode começar daqui.
    if (centro !== ja) rastro = [];
    while (rastro.length > 1 && t - rastro[1].t > RASTRO_MS) rastro.shift();
    rastro.push({ p: { ...p }, t });
    // Com ela andando, junto do centro: a câmera lê o ângulo também no quadro lento, antes do `decidir`.
    if (dirigia) puxar(p);
  }

  /** A direção é a da tela, na câmera de agora; de volta ao centro, ou sem dedo, ela para. Com o dedo que segura a corrida, o centro não a para: ela segue no último rumo. */
  function dirigir(): void {
    medir();
    const b = beira(), { onde } = anda, longe = distance(onde, centro);
    pede = anda.gestos.desenhando() && mira !== anda && (longe > b || !!assumiu);
    if (pede) {
      const { passo } = cfg.joystick;
      quanto = Math.min(1, assumiu ? assumiu.quanto + (le.agora() - assumiu.em) / ACELERA_MS : (longe - b) / (raio - b));
      if (longe > b) {
        puxar(onde);
        rumo = sub(onde, centro);
      }
      dirigia = comandos.dirigir(mul(direcaoNoChao(rumo.x, -rumo.y, le.yaw()), passo + (1 - passo) * quanto), 'livre');
    } else if (dirigia) dirigia = comandos.dirigir(v2(0, 0), 'livre');
  }
  /**
   * O dedo que andava saiu, e o que segura a corrida fica com a direção: o centro nasce atrás dele, a um `raio`, no rumo pedido por
   * último: o que o outro escorregou desde o último quadro não conta.
   */
  function assumir(t: number): void {
    const de = anda.onde;
    [anda, outro] = [outro, anda];
    const { onde } = anda, leva = sub(onde, de);
    assumiu = { em: le.agora(), quanto };
    anda.gestos.recomecar(onde, t);
    centro = sub(onde, mul(normalized(rumo), raio));
    // O fio vai junto: o ângulo que a câmera lê quase não muda.
    [firme, pouso] = [add(firme, leva), add(pouso, leva)];
    rastro = [{ p: onde, t: -Infinity }];
  }
  /** O segundo dedo que segura corre enquanto ela anda, mas só depois do tiro que carrega: até lá ele pode mirar; se a corrida acaba sozinha (um golpe), volta quando puder. */
  function correr(): void {
    const corpo = comandos.corpo(), corre = corpo?.correndo() ?? false, segura = outro.gestos.segurando() && !outro.daCamera && mira !== outro;
    const quer = (!!assumiu || segura) && dirigia && !corpo?.carregando();
    if (quer && !corre) comandos.correr();
    else if (!quer && corria && corre) comandos.pararDeCorrer();
    corria = quer;
    if (segura && corpo?.correndo()) outro.correu = true;
  }
  function anular(dedo: Dedo): void {
    dedo.gestos.cancelarTudo(le.agora());
    if (mira === dedo) {
      comandos.largarMira();
      mira = null;
    }
    // Com a corrida no dedo que dirige, perder o da câmera não a corta.
    if (dedo === anda || !assumiu) {
      if (corria) comandos.interromper();
      corria = false;
    }
    if (dedo !== anda) return;
    assumiu = null;
    le.mundo.soltar('dedo');
    dirigir();
  }

  return {
    // ------------------------------------------------- o dedo que anda, toca e segura
    baixar(id, p, t) {
      if (!anda.gestos.ativo()) le.mundo.baixou(p);
      medir();
      anda.gestos.iniciar(id, p, t);
      anda.onde = firme = pouso = centro = { ...p };
      rastro = [{ p: centro, t }];
    },
    mover(id, p, t) {
      mover(anda, id, p, t);
      seguir(anda.onde, t);
      if (anda.gestos.desenhando()) le.mundo.soltar('dedo');
    },
    soltar(id, p, sob, t) {
      soltar(anda, id, p, sob, t);
      le.mundo.soltar('dedo');
      assumiu = null;
      if (pede && outro.correu && outro.gestos.segurando()) assumir(t);
    },
    perder: () => anular(anda),
    cancelar() {
      anular(outro);
      anular(anda);
    },

    // ------------------------------------------------- o segundo, com o primeiro andando
    segundo: {
      baixar(id, p, t) {
        outro.gestos.iniciar(id, p, t);
        Object.assign(outro, { onde: { ...p }, correu: false, daCamera: !!assumiu });
      },
      /** Devolve quanto ele gira a câmera (`SegundoDedo`). O que ele faz se decide uma vez: quem segurou corre até sair, mesmo que deslize. */
      mover(id, p, t) {
        mover(outro, id, p, t);
        return mira !== outro && (!outro.gestos.ativo() || outro.gestos.desenhando() && (outro.daCamera || !outro.gestos.segurando())) ? medidas.ganho : 0;
      },
      soltar: (id, p, sob, t) => soltar(outro, id, p, sob, t),
      perder: () => anular(outro),
      dirige: () => !!assumiu,
    },

    // ------------------------------------------------- o quadro
    decidir(t) {
      tratar(anda, anda.gestos.tick(t));
      tratar(outro, outro.gestos.tick(t));
      dirigir();
      correr();
      if (anda.gestos.segurando() && !anda.gestos.desenhando()) le.mundo.segurar('dedo');
    },
    /**
     * A vista girou sozinha: o centro dá a volta no dedo junto com ela, e o rumo dela no mundo fica. Parado, o dedo acaba para cima
     * do centro; o que ele anda daí vale na tela de agora, sem salto.
     */
    girou(rad: number): void {
      const s = Math.sin(rad), c = Math.cos(rad), { onde } = anda, gira = (d: Vec2): Vec2 => v2(d.x * c - d.y * s, d.x * s + d.y * c), vira = (p: Vec2): Vec2 => add(onde, gira(sub(p, onde)));
      centro = vira(centro);
      firme = vira(firme);
      pouso = vira(pouso);
      rumo = gira(rumo);
    },
    desenhar: () => undefined,
    fixar: () => undefined,
    rebasear(dx, dy) {
      for (const { solto: { ponto } } of [anda, outro]) {
        if (!ponto) continue;
        ponto.x -= dx;
        ponto.y -= dy;
      }
    },

    // ------------------------------------------------- as perguntas
    desenhando: () => false,
    conduz: () => anda.gestos.desenhando(),
    planejando: () => false,
    fim: () => null,
    /** O do dedo que anda com o "para cima" da tela, à direita positivo; parado o tremor. Junto do centro, o do rumo que ela segue. */
    angulo() {
      if (!dirigia) return null;
      const { x, y } = assumiu && distance(anda.onde, centro) <= beira() ? rumo : sub(firme, centro);
      return Math.atan2(x, -y);
    },
    /** Com o dedo andando a vista não gira: o centro daria a volta nele, e um arco do polegar o cruzaria. */
    sossegado: () => le.agora() - pousoEm >= SOSSEGO_MS,
    perdidos: () => 0,
  };
}
