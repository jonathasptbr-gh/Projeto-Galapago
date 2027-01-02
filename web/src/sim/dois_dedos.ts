/**
 * DOIS DEDOS NA TELA (CAM1, operador, 2026-12-18): girar a câmera com dois
 * dedos em qualquer lugar, além da barra do topo.
 *
 * - **Dois dedos juntos** (o primeiro ainda não desenhava): o gesto de um dedo
 *   é anulado e os dois decidem entre o GIRO (o ponto do meio andou
 *   `LIMIAR_DOIS_DEDOS_PX` para o lado, mais do que a distância entre eles
 *   mudou) e a PINÇA (a distância mudou `LIMIAR_PINCA_PX` — zoom, como antes).
 *   A pinça pede mais porque o navegador manda um evento por dedo: arrastando
 *   os dois juntos, a distância oscila um passo de dedo enquanto o meio
 *   cresce. Decidido, fica até um dos dedos sair: pinçar não gira e girar não
 *   muda o zoom. A pinça parte da distância da decisão (sem salto no zoom); o
 *   giro leva o que o meio já andou (soma igual à da barra).
 * - **Um desenhando e o outro arrastando**: com o primeiro dedo já desenhando o
 *   caminho, o segundo só gira a câmera (no joystick, também toca, corre e mira); o primeiro continua no gesto e o
 *   caminho não é cancelado. O papel é do dedo, não da ordem: o da câmera fica
 *   nela até sair, e outro dedo que desça desenha um caminho novo. Só o que segurava a corrida do joystick passa
 *   a ser o primeiro quando ele sai (`passar`).
 *
 * O giro é o da barra: o arraste LATERAL em px vai para `CameraRig.rotatePixels`
 * (0,35°/px, a mesma direção). No giro de dois dedos conta o ponto do meio
 * (os dois andando 10 px para o lado giram o mesmo que a barra arrastada
 * 10 px). O segundo dedo do joystick rende o `ganho` da posição da tela. Puro: quem chama traduz em câmera e gesto (`sistemas/entrada.ts`).
 */

export interface PontoTela {
  x: number;
  y: number;
}

/** Quanto (px) o ponto do meio anda para o lado para virar GIRO de dois dedos. */
export const LIMIAR_DOIS_DEDOS_PX = 12;
/** Quanto (px) a distância entre os dois muda para virar PINÇA. */
export const LIMIAR_PINCA_PX = 24;

export type ModoDedos =
  /** Nenhum dedo. */
  | 'livre'
  /** Um dedo, no gesto de um dedo (andar, desenhar, tocar, segurar). */
  | 'um'
  /** Dois dedos juntos, ainda sem decidir. */
  | 'decidindo'
  | 'pinca'
  | 'giro'
  /** O primeiro desenha o caminho; o segundo gira. */
  | 'giro_traco'
  /** Sobrou dedo sem gesto (da pinça/giro, ou o terceiro): não faz nada até sair ou formar par. */
  | 'resto';

/** O que fazer com um dedo que desceu. */
export type DescidaDedo =
  /** Começa o gesto de um dedo (`Gestos.iniciar`). */
  | 'um_dedo'
  /** Anula o gesto de um dedo: começou a pinça ou o giro de dois dedos. */
  | 'dois_dedos'
  /** É o dedo do giro; o gesto do primeiro segue. */
  | 'giro_traco'
  /** Nada (um terceiro dedo). */
  | 'ignorar';

export interface MovimentoDedos {
  /** px de arraste lateral para `rotatePixels` (0 = não gira). */
  girarPx: number;
  /** Altura nova da câmera (pinça) ou `null`. */
  altura: number | null;
  /** O movimento é do dedo do gesto de um dedo (vai ao `Gestos.mover`). */
  doGesto: boolean;
  /** É do dedo que desceu com o primeiro já desenhando. */
  doSegundo: boolean;
}

/**
 * A BARRA do topo gira a câmera pelo ponto do meio dos dedos que estão nela: um
 * segundo dedo não faz a vista saltar, e o que fica continua girando.
 */
export class BarraGiro {
  private readonly dedos = new Map<number, number>();

  baixar(id: number, x: number): void {
    this.dedos.set(id, x);
  }

  /** px de arraste para `rotatePixels` (0: o dedo não desceu na barra). */
  mover(id: number, x: number): number {
    const antes = this.dedos.get(id);
    if (antes === undefined) return 0;
    this.dedos.set(id, x);
    return (x - antes) / this.dedos.size;
  }

  soltar(id: number): void {
    this.dedos.delete(id);
  }

  limpar(): void {
    this.dedos.clear();
  }
}

/**
 * A TELA GIROU com o dedo nela: o mesmo dedo passa a ter outras coordenadas, e o traço daria um salto. Cada
 * dedo segue de onde estava: o primeiro evento depois do giro não anda nada, e os seguintes andam o que o dedo andar.
 */
export class DedosNoGiro {
  private readonly dedos = new Map<number, { x: number; y: number; dx: number; dy: number; girou: boolean }>();

  baixar(id: number, p: PontoTela): void {
    this.dedos.set(id, { x: p.x, y: p.y, dx: 0, dy: 0, girou: false });
  }

  /** O ponto do dedo na tela de quando ele desceu. */
  ponto(id: number, p: PontoTela): PontoTela {
    const d = this.dedos.get(id);
    if (!d) return { x: p.x, y: p.y };
    if (d.girou) {
      d.dx = d.x - p.x;
      d.dy = d.y - p.y;
      d.girou = false;
    }
    d.x = p.x + d.dx;
    d.y = p.y + d.dy;
    return { x: d.x, y: d.y };
  }

  girou(): void {
    for (const d of this.dedos.values()) d.girou = true;
  }

  /** Esquece o desvio (o traço acabou) e devolve onde cada dedo está na tela de agora: a pinça mede a distância de verdade. */
  naTela(): Array<[number, PontoTela]> {
    return [...this.dedos].map(([id, d]) => {
      if (!d.girou) {
        d.x -= d.dx;
        d.y -= d.dy;
        d.dx = d.dy = 0;
      }
      return [id, { x: d.x, y: d.y }];
    });
  }

  soltar(id: number): void {
    this.dedos.delete(id);
  }

  limpar(): void {
    this.dedos.clear();
  }
}

export class DoisDedos {
  modo: ModoDedos = 'livre';
  private readonly dedos = new Map<number, PontoTela>();
  /** O dedo do gesto de um dedo, ou −1. */
  private primeiro = -1;
  /** O dedo que gira no `giro_traco`, ou −1. */
  private giroDedo = -1;
  /** Os dois dedos da pinça/giro. */
  private par: [number, number] = [-1, -1];
  private d0 = 1;
  private mx0 = 0;
  private mxUltimo = 0;
  private alturaBase = 1;
  private pincaPendente = false;

  constructor(
    private readonly limiar = LIMIAR_DOIS_DEDOS_PX,
    private readonly limiarPinca = LIMIAR_PINCA_PX
  ) {}

  /**
   * Um dedo desceu. `desenhando`: o dedo do gesto já desenha o caminho
   * (`Caminho.desenhando()`); `altura`: a altura da câmera agora (base da pinça).
   */
  baixar(id: number, p: PontoTela, desenhando: boolean, altura: number): DescidaDedo {
    this.dedos.set(id, { x: p.x, y: p.y });
    switch (this.modo) {
      case 'livre':
        this.modo = 'um';
        this.primeiro = id;
        return 'um_dedo';
      case 'um':
        if (desenhando) {
          this.modo = 'giro_traco';
          this.giroDedo = id;
          this.mxUltimo = p.x;
          return 'giro_traco';
        }
        this.comecarPar(this.primeiro, id, altura);
        this.primeiro = -1;
        return 'dois_dedos';
      case 'resto': {
        const outro = [...this.dedos.keys()].find((k) => k !== id);
        if (outro === undefined || this.dedos.size !== 2) return 'ignorar';
        this.comecarPar(outro, id, altura);
        return 'dois_dedos';
      }
      case 'giro_traco':
        // O dedo do traço saiu e o da câmera ficou: o novo é outra vez o do traço.
        if (this.primeiro !== -1) return 'ignorar';
        this.primeiro = id;
        return 'um_dedo';
      default:
        return 'ignorar';
    }
  }

  private comecarPar(a: number, b: number, altura: number): void {
    this.modo = 'decidindo';
    this.par = [a, b];
    const pa = this.dedos.get(a)!, pb = this.dedos.get(b)!;
    this.d0 = Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1;
    this.mx0 = (pa.x + pb.x) / 2;
    this.mxUltimo = this.mx0;
    this.alturaBase = altura;
    this.pincaPendente = false;
  }

  mover(id: number, p: PontoTela): MovimentoDedos {
    const r: MovimentoDedos = { girarPx: 0, altura: null, doGesto: false, doSegundo: false };
    if (!this.dedos.has(id)) return r;
    const antes = this.dedos.get(id)!;
    this.dedos.set(id, { x: p.x, y: p.y });
    if (id === this.primeiro) {
      r.doGesto = this.modo === 'um' || this.modo === 'giro_traco';
      return r;
    }
    if (this.modo === 'giro_traco' && id === this.giroDedo) {
      r.girarPx = p.x - antes.x;
      r.doSegundo = true;
      return r;
    }
    if (this.modo !== 'decidindo' && this.modo !== 'pinca' && this.modo !== 'giro') return r;
    if (id !== this.par[0] && id !== this.par[1]) return r;
    const pa = this.dedos.get(this.par[0])!, pb = this.dedos.get(this.par[1])!;
    const d = Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1;
    const mx = (pa.x + pb.x) / 2;
    if (this.modo === 'decidindo') {
      const dd = Math.abs(d - this.d0);
      const dm = Math.abs(mx - this.mx0);
      if (dm >= this.limiar && dm > dd) {
        this.modo = 'giro';
      } else if (dd >= this.limiarPinca && this.pincaPendente) {
        this.modo = 'pinca';
        this.d0 = d;
      } else {
        // A pinça vale só se ainda valer no evento seguinte: um passo de um
        // dedo só (o outro arrastando junto ainda não chegou) tem a mesma
        // cara de uma pinça com um dedo parado.
        this.pincaPendente = dd >= this.limiarPinca;
        return r;
      }
    }
    if (this.modo === 'pinca') {
      r.altura = this.alturaBase * (this.d0 / d);
    } else {
      // O giro decidido leva também o que andou enquanto decidia (como a barra).
      r.girarPx = mx - this.mxUltimo;
      this.mxUltimo = mx;
    }
    return r;
  }

  /** A tela girou: os dois dedos da pinça ou do giro param por aqui, até um sair e outro descer. Devolve se havia par. */
  soltarPar(): boolean {
    if (this.modo !== 'decidindo' && this.modo !== 'pinca' && this.modo !== 'giro') return false;
    this.modo = 'resto';
    return true;
  }

  /** O primeiro saiu, e o que ficou no lugar do giro passa a ser ele: o próximo a descer é o segundo. */
  passar(): void {
    if (this.modo !== 'giro_traco' || this.primeiro !== -1) return;
    this.primeiro = this.giroDedo;
    this.giroDedo = -1;
    this.modo = 'um';
  }

  /** Ele desceu com o primeiro já desenhando? */
  segundo(id: number): boolean {
    return this.modo === 'giro_traco' && id === this.giroDedo;
  }

  /** Um dedo saiu (ou foi cancelado). Devolve se ele era o do gesto de um dedo. */
  soltar(id: number): boolean {
    if (!this.dedos.delete(id)) return false;
    const doGesto = id === this.primeiro;
    if (doGesto) this.primeiro = -1;
    if (this.dedos.size === 0) {
      this.limpar();
      return doGesto;
    }
    if (this.modo === 'giro_traco') {
      // O dedo do giro saiu: o primeiro segue desenhando. O primeiro saiu: o
      // do giro continua girando até sair.
      if (id === this.giroDedo) {
        this.giroDedo = -1;
        this.modo = this.primeiro !== -1 ? 'um' : 'resto';
      }
    } else if (this.modo === 'um') {
      // O dono do gesto saiu e ficou um terceiro dedo, que não fazia nada.
      if (doGesto) this.modo = 'resto';
    } else if (this.modo === 'decidindo' || this.modo === 'pinca' || this.modo === 'giro') {
      if (id === this.par[0] || id === this.par[1]) this.modo = 'resto';
    }
    return doGesto;
  }

  /** Aba oculta ou toque interrompido de todos: esquece tudo. */
  limpar(): void {
    this.dedos.clear();
    this.modo = 'livre';
    this.primeiro = -1;
    this.giroDedo = -1;
    this.par = [-1, -1];
  }
}
