/**
 * Regras puras da câmera do jogo: a distância mínima do giro automático e o
 * pitch que não deixa o morro tapar a criatura. A câmera em si é a
 * `CameraRig` de `controls.ts`.
 */
import { numero } from './cfg';
import { clamp, clamp01 } from './rng';
import { wrapPi } from './vec';
import type { Vec3 } from './vec3';

/** Alturas ortográficas entre as quais a distância mínima do giro cresce (a pinça vai de 6 a 18,75). */
const ALTURA_PERTO = 8;
const ALTURA_LONGE = 25;
/** Distância mínima (px da sim) para o giro automático em cada extremo. */
const CAMERA_AUTO_MIN_PERTO = 10;
const CAMERA_AUTO_MIN_LONGE = 56;

/**
 * Distância mínima (px da sim) para a câmera automática girar, dada a altura.
 *
 * A câmera ortográfica vê `altura` unidades de mundo. No zoom próximo um
 * caminho curto já ocupa a tela, então girar por pouco movimento é o certo;
 * no afastado o mesmo traço é pequeno e girar por ele sacudiria a vista.
 *
 * Linear de 8 → 10 px a 25 → 56 px, e parada fora disso. Na pinça do jogo
 * (6 a 18,75, `ALTURA_CAMERA_MIN`/`MAX` de `controls.ts`) dá de 10 a ~39 px.
 * Altura inválida (NaN/infinito) cai no máximo: não girar sem medida confiável.
 */
export function distanciaMinimaCameraAuto(altura: number): number {
  if (!Number.isFinite(altura)) return CAMERA_AUTO_MIN_LONGE;
  const u = (Math.min(ALTURA_LONGE, Math.max(ALTURA_PERTO, altura)) - ALTURA_PERTO) /
    (ALTURA_LONGE - ALTURA_PERTO);
  return CAMERA_AUTO_MIN_PERTO + (CAMERA_AUTO_MIN_LONGE - CAMERA_AUTO_MIN_PERTO) * u;
}

/** Espera (s) antes de a câmera automática girar num caminho novo: um recuo curto do dedo não a vira. */
const CAMERA_AUTO_ESPERA_S = 0.7;
/** Quanto (0..1) a espera encolhe perto, onde o giro já arranca aos poucos. */
const CAMERA_AUTO_ESPERA_PERTO = 0.5;
/** Quanto o teto do giro de perto passa do calmo (operador, 2026-12-23: a vista não virava com o caminho). */
const GIRO_PERTO = 1.5;

/** Giro (px de dedo, ~2°) a partir do qual a mão manda: encostar na barra não cala a câmera. */
export const GIRO_NA_MAO_PX = 6;

/** GIRO AUTOMÁTICO (⚙): quantas vezes a velocidade de fábrica. No máximo, no joystick, a vista vai de trás para a frente em ~1 s. */
export const GIRO_MIN = 0.25;
export const GIRO_MAX = 4;
/** O mais depressa (rad/s) que a vista gira sozinha, com a borda da tela e o GIRO AUTOMÁTICO somados. */
const GIRO_TETO = 2 * Math.PI;

/** O GIRO AUTOMÁTICO guardado, ou o de fábrica. */
export function giroAutomatico(valor: unknown): number {
  return clamp(numero(typeof valor === 'string' ? Number.parseFloat(valor) : valor, 1), GIRO_MIN, GIRO_MAX);
}

/** No joystick não há próximo traço: depois de a mão girar a vista, quanto tempo (s) a automática espera. */
export const MAO_ESPERA_S = 3;
/** A quanto do "para cima" da tela o rumo dela está para a vista ir atrás dele; e, depois da mão, quanto o dedo muda para ela voltar a ir. */
export const DEDO_MUDA = (15 * Math.PI) / 180;
/** A quanto do rumo a vista para. */
const DEDO_CHEGOU = Math.PI / 180;
/** Além deste ângulo os dois lados são quase iguais: fica o do giro em curso. */
const DEDO_ATRAS = (150 * Math.PI) / 180;
/** Parada por menos que isto (s), o dedo é o mesmo: o que treme na beira do centro liga e desliga a marcha. */
const DEDO_PAROU_S = 0.5;
/** O teto (rad/s) do giro no caminho; de perto, também no joystick. */
const GIRO_CAMINHO = (45 * Math.PI) / 180;
/** O giro do joystick: o teto de longe (rad/s), a suavização (s), do zero ao teto (s) e a espera (s). */
const NO_JOYSTICK = { teto: (75 * Math.PI) / 180, tau: 0.6, arranco: 0.4, espera: 0.35 };

/** O que a câmera automática precisa saber do quadro. */
export interface QuadroCameraAuto {
  /** Do animal ao fim do caminho (px da sim). */
  dx: number;
  dz: number;
  /** O fim do caminho na tela, de lado (NDC: −1 e 1 são as bordas). */
  ndcX: number;
  desenhando: boolean;
  /** Altura da vista (o zoom). */
  altura: number;
  yaw: number;
  /** Quanto a vista é a de perto: 0 longe, 1 do meio da pinça para dentro. */
  perto: number;
  /** O giro que passa na tela tão depressa quanto 1 na vista de longe (`calmaDoGiro`). */
  calma: number;
}

/** Tempo (s) que o giro automático leva, perto, do zero ao teto. */
const GIRO_ARRANCO_S = 0.8;

/**
 * CÂMERA AUTO: aponta o "para cima" da tela para o fim do caminho, com forte suavização (tau ~1,2 s, teto de
 * 45°/s) para o desenho não sacudir a vista.
 *
 * - **Borda:** no retrato sobra pouca tela de lado. Com o alvo perto da lateral (|NDC.x| > 0,45) a espera cai
 *   depressa, o tau encurta e o teto sobe; o reforço é menor num caminho já fechado.
 * - **Perto, devagar** (operador, 2026-12-22: tontura): o teto cai com `calma`, e a imagem passa na tela no máximo
 *   `GIRO_PERTO` vezes mais depressa que no giro sem borda de longe; o reforço da borda sai (`FrenteDaCorrida` já abre o lado do caminho), e
 *   o giro arranca e para aos poucos.
 * - **A mão manda** (operador, 2026-12-22): quem gira a vista no meio do caminho, ou toca de novo na tela, fica com
 *   ela até o próximo traço.
 * - **No joystick** ela vai para trás dela, a qualquer lado (`noJoystick`), também aos poucos.
 */
export class CameraAuto {
  /** O GIRO AUTOMÁTICO de ⚙: multiplica a velocidade e encurta a espera. */
  ritmo = 1;
  private espera = 0;
  private naMao = false;
  private girado = 0;
  /** O giro do último quadro (rad/s). */
  private vel = 0;
  private maoS = 0;
  /** No joystick, a vista vai atrás do rumo dela, e por que lado (o sinal do que falta). */
  private virando = false;
  private lado = 0;
  /** O ângulo do dedo que a mão deixou ao girar a vista: enquanto for esse, ela fica onde está. */
  private calado: number | null = null;
  /** Há quanto tempo (s) o dedo não a leva. */
  private paradoS = 0;
  /** A mão acabou de girar a vista: o dedo como está já tem o rumo dele. */
  private dedoDeAgora = false;

  constructor(public ligada: boolean) {}

  /** Um dedo desceu para um gesto: a espera recomeça. */
  esperar(): void {
    this.espera = CAMERA_AUTO_ESPERA_S;
  }

  /** Ligada ou desligada em ⚙: o giro em curso não sobra para depois. */
  ligar(on: boolean): void {
    this.ligada = on;
    this.vel = 0;
    if (on) this.tracoNovo();
  }

  /** Um traço novo começou, ou ela acabou de ser ligada: a câmera volta a ser automática. */
  tracoNovo(): void {
    this.naMao = false;
    this.girado = 0;
    this.esperar();
  }

  /** O segundo dedo na tela (CAM1b): a vista para onde está até o próximo traço. */
  pausar(): void {
    this.naMao = this.dedoDeAgora = true;
    this.maoS = MAO_ESPERA_S;
  }

  /** O jogador girou a vista `px`: ela fica onde ele a pôs até o próximo traço. */
  girouNaMao(px: number): void {
    this.girado += px;
    if (this.naMao || Math.abs(this.girado) >= GIRO_NA_MAO_PX) this.pausar();
  }

  /**
   * No joystick: quanto girar o yaw neste quadro (rad), com o rumo dela a `angulo` do "para cima" da tela (à direita, positivo;
   * `null`, parada). Quem chama passa o giro ao joystick (`Gesto.girou`), que guarda o rumo dela no mundo: assim o ângulo acaba, e
   * o giro também. `livre` é falso onde a vista espera.
   */
  noJoystick(dt: number, angulo: number | null, perto: number, calma: number, livre = true): number {
    if (!(dt > 0)) return 0;
    if (this.naMao && (this.maoS -= dt) <= 0) this.tracoNovo();
    const falta = this.faltaAoRumo(dt, angulo);
    if (!this.ligada || this.naMao) return (this.vel = 0);
    const { teto: longe, tau, arranco, espera } = NO_JOYSTICK, teto = this.teto(longe + (GIRO_CAMINHO - longe) * perto, perto, calma);
    let pedido = 0;
    if (falta !== 0 && livre) {
      this.espera = Math.max(0, this.espera - (dt * this.ritmo * CAMERA_AUTO_ESPERA_S) / espera);
      if (this.espera === 0) pedido = clamp((-falta * (1 - Math.exp((-dt * this.ritmo) / tau))) / dt, -teto, teto);
    }
    const passo = (teto * dt * this.ritmo) / arranco;
    this.vel = clamp(pedido, this.vel - passo, this.vel + passo);
    return this.vel * dt;
  }

  /** Quanto (rad, à direita positivo) o rumo dela ainda está do "para cima", pelo lado do giro em curso; 0, nada a buscar. */
  private faltaAoRumo(dt: number, angulo: number | null): number {
    const agora = this.dedoDeAgora;
    this.dedoDeAgora = false;
    this.paradoS = angulo === null ? this.paradoS + dt : 0;
    if (this.paradoS > DEDO_PAROU_S) {
      this.virando = false;
      this.calado = null;
    }
    if (angulo === null) return 0;
    if (agora) this.calado = angulo;
    if (this.calado !== null && Math.abs(wrapPi(angulo - this.calado)) > DEDO_MUDA && !this.naMao) this.calado = null;
    if (this.calado !== null || Math.abs(angulo) < DEDO_CHEGOU) this.virando = false;
    else if (!this.virando && Math.abs(angulo) > DEDO_MUDA) {
      this.virando = true;
      this.lado = 0;
      this.esperar();
    }
    if (!this.virando) return 0;
    if (angulo * this.lado < 0 && Math.abs(angulo) > DEDO_ATRAS) return angulo + this.lado * 2 * Math.PI;
    this.lado = Math.sign(angulo);
    return angulo;
  }

  /** O teto (rad/s) do giro: o de longe, `t`, menor de perto, no GIRO AUTOMÁTICO do jogador. */
  private teto(t: number, perto: number, calma: number): number {
    return t * this.ritmo * Math.min(1, calma * (1 + (GIRO_PERTO - 1) * perto));
  }

  /** Quanto girar o yaw neste quadro (rad). */
  giro(dt: number, q: QuadroCameraAuto): number {
    if (!(dt > 0)) return 0;
    if (!this.ligada || this.naMao) return (this.vel = 0);
    const teto = this.teto(GIRO_CAMINHO, q.perto, q.calma);
    const pedido = this.pedido(dt, q, teto) / dt;
    // Perto, a velocidade muda aos poucos; longe, na hora.
    const passo = q.perto > 0 ? (teto * dt * this.ritmo) / (GIRO_ARRANCO_S * q.perto) : Infinity;
    this.vel = clamp(pedido, this.vel - passo, this.vel + passo);
    return this.vel * dt;
  }

  /** O caminho acabou: longe, a vista para na hora; perto, aos poucos. */
  assentar(dt: number, perto: number, calma: number): number {
    return this.giro(dt, { dx: 0, dz: 0, ndcX: 0, desenhando: false, altura: 0, yaw: 0, perto, calma });
  }

  /** O giro do quadro antes do arranco (rad). */
  private pedido(dt: number, q: QuadroCameraAuto, tetoCalmo: number): number {
    const borda = clamp01((Math.abs(q.ndcX) - 0.45) / 0.5);
    const forca = borda * (q.desenhando ? 1 : 0.6) * (1 - q.perto);
    if (this.espera > 0) {
      this.espera = Math.max(0, this.espera - (dt * this.ritmo * (1 + 9 * forca)) / (1 - CAMERA_AUTO_ESPERA_PERTO * q.perto));
      if (this.espera > 0) return 0;
    }
    // Perto, um caminho curto já justifica o giro; afastado, só um mais longo.
    if (Math.hypot(q.dx, q.dz) < distanciaMinimaCameraAuto(q.altura)) return 0;
    const delta = wrapPi(Math.atan2(-q.dx, -q.dz) - q.yaw);
    if (Math.abs(delta) < 0.0005) return 0;
    const tau = (1.2 - 0.85 * forca) / this.ritmo; // 1,2 s → 0,35 s na borda
    const teto = Math.min(GIRO_TETO, tetoCalmo * (1 + (170 / 45) * forca)) * dt;
    return clamp(delta * (1 - Math.exp(-dt / tau)), -teto, teto);
  }
}

/** R24, a vista à frente da corrida no zoom próximo: até onde (fração da meia tela) o foco se adianta, igual para todo lado da tela (operador, 2026-12-23). */
export const FRENTE_MAX = 0.48;
/** Quanto do ponto adiante no caminho entra na vista de longe. */
export const ADIANTO_CAMINHO = 0.62;
/** O trecho adiante (em alturas da vista) que dá o rumo da frente, e o traço que já a leva inteira. */
export const FRENTE_TRECHO = 0.6;
const FRENTE_TRACO = 0.12;
/** Com menos caminho que isto (unidades) pela frente, o rumo que valia fica: ela chega sem a vista voltar. */
const FRENTE_FIM = 0.3;
/** Suavização (s): da velocidade medida, do rumo novo e da volta ao centro. */
const FRENTE_TAU = 0.2;
const RUMO_TAU = 0.15;
const VOLTA_TAU = 1;
/**
 * A vista elástica atrás do passo dela (B85). `PASSO_RIGIDEZ` (1/s): quanto menor, mais ela escapa da vista num tranco;
 * a rigidez dobra quando ela escapa `PASSO_FOLGA` da meia tela. O ritmo dela entra aos poucos (`PASSO_PEGA`, s) e sai
 * depressa (`PASSO_SOLTA`, s), para a vista não passar do ponto quando ela freia; e não entra inteiro (`PASSO_RITMO`):
 * inteiro, a vista balançava mais que ela nas curvas.
 */
const PASSO_RIGIDEZ = 6;
const PASSO_FOLGA = 0.6;
const PASSO_RITMO = 0.85;
const PASSO_PEGA = 0.12;
const PASSO_SOLTA = 0.04;
/** O maior passo (s) da conta da vista elástica. */
const PASSO_CONTA = 1 / 240;
/** Sem caminho (teclado), a velocidade (u/s) que já leva a vista inteira. */
const FRENTE_VELOCIDADE = 1;

/** O caminho à frente dela (unidades): do animal ao ponto adiante, o arco até ele e o caminho todo. */
export interface CaminhoAFrente {
  dx: number;
  dz: number;
  arco: number;
  total: number;
}

/** A vista em que o foco vai se adiantar. */
export interface VistaDaFrente {
  /** Unidades de cima a baixo da tela. */
  altura: number;
  /** Quanto o foco pode subir e descer na tela, se menos que `FRENTE_MAX` (tela baixa: ela não chega à borda). */
  cima?: number;
  baixo?: number;
  aspect: number;
  yaw: number;
  pitch: number;
}

/**
 * R24: no zoom próximo a vista vai para o lado do caminho, igual em toda direção da tela, desde o traço: com o caminho para a
 * esquerda, ela fica à direita da tela, e a maior parte da tela é do que vem pela frente (operador, 2026-12-22).
 *
 * Vale o RUMO do caminho, não o comprimento nem a marcha: caminho curto ou a passo adianta tanto quanto corrida
 * longa, e o adianto dura até o fim dele. Num bico ou num S apertado o ponto adiante fica perto e o adianto encolhe,
 * em vez de saltar de um lado ao outro. Sem caminho, vale a velocidade. A vista vai junto com o passo dela (`junto`)
 * com folga elástica, e a outra mola só leva o adianto.
 */
export class FrenteDaCorrida {
  private vx = 0;
  private vz = 0;
  /** O que ela andou e a vista ainda não viu. */
  private novoX = 0;
  private novoZ = 0;
  /** O quanto a vista está atrás do passo dela (unidades). */
  private faltaX = 0;
  private faltaZ = 0;
  /** A velocidade dela, amaciada, e a da vista (unidades por segundo). */
  private passoX = 0;
  private passoZ = 0;
  private juntoX = 0;
  private juntoZ = 0;
  /** O rumo no chão do mundo, de 0 (centro) a 1 (adianto inteiro). */
  private rx = 0;
  private rz = 0;

  /** Quanto ela andou (unidades) em `dt` segundos de jogo. Sem tempo passado não se mede: a vista fica. */
  medir(dx: number, dz: number, dt: number): void {
    if (!(dt > 0) || !Number.isFinite(dx + dz)) return;
    const k = 1 - Math.exp(-dt / FRENTE_TAU);
    this.vx += (dx / dt - this.vx) * k;
    this.vz += (dz / dt - this.vz) * k;
    this.novoX += dx;
    this.novoZ += dz;
  }

  /** O quanto a vista está atrás dela (unidades), para a mola do adianto não o cobrar de novo. */
  get falta(): { x: number; z: number } {
    return { x: this.faltaX, z: this.faltaZ };
  }

  /**
   * Quanto a vista anda neste quadro (`dt` real) para acompanhar o passo dela. É uma mola sem balanço que persegue a
   * posição e a velocidade: arrancada, freada, pulo e golpe chegam macios, e em marcha firme a vista fica só um pouco para trás.
   */
  junto(dt: number, v: VistaDaFrente): { x: number; z: number } {
    if (!(dt > 0)) return { x: 0, z: 0 };
    const x0 = this.faltaX + this.novoX;
    const z0 = this.faltaZ + this.novoZ;
    const px = this.novoX / dt;
    const pz = this.novoZ / dt;
    this.novoX = 0;
    this.novoZ = 0;
    const n = Math.ceil(dt / PASSO_CONTA - 1e-6);
    const h = dt / n;
    const freia = Math.hypot(px, pz) < 0.8 * Math.hypot(this.passoX, this.passoZ);
    const k = 1 - Math.exp(-h / (freia ? PASSO_SOLTA : PASSO_PEGA));
    const sen = Math.sin(v.yaw);
    const cos = Math.cos(v.yaw);
    for (let i = 0; i < n; i++) {
      this.passoX += (px - this.passoX) * k;
      this.passoZ += (pz - this.passoZ) * k;
      const lado = (this.faltaX * cos - this.faltaZ * sen) / v.aspect;
      const fundo = (this.faltaX * sen + this.faltaZ * cos) * Math.sin(v.pitch);
      const w = PASSO_RIGIDEZ * (1 + Math.hypot(lado, fundo) / ((PASSO_FOLGA * v.altura) / 2));
      const d = 1 / (1 + 2 * w * h + w * w * h * h);
      this.juntoX = (this.juntoX + h * (w * w * (this.faltaX + px * h) + 2 * w * PASSO_RITMO * this.passoX)) * d;
      this.juntoZ = (this.juntoZ + h * (w * w * (this.faltaZ + pz * h) + 2 * w * PASSO_RITMO * this.passoZ)) * d;
      this.faltaX += (px - this.juntoX) * h;
      this.faltaZ += (pz - this.juntoZ) * h;
    }
    return { x: x0 - this.faltaX, z: z0 - this.faltaZ };
  }

  /** Atualiza o rumo (`dt` real); `c` nulo é sem caminho. */
  rumo(c: CaminhoAFrente | null, altura: number, dt: number): void {
    if (!(dt > 0)) return;
    let x: number;
    let z: number;
    let tau = RUMO_TAU;
    if (c) {
      if (!(c.arco > FRENTE_FIM) || !Number.isFinite(c.dx + c.dz)) return;
      // Fora do traço (desviando de uma pedra) o ponto adiante fica mais longe que o arco: o rumo não passa de 1.
      const forca = clamp01(c.total / (FRENTE_TRACO * altura)) / Math.max(c.arco, Math.hypot(c.dx, c.dz));
      x = c.dx * forca;
      z = c.dz * forca;
    } else {
      const v = Math.hypot(this.vx, this.vz);
      const forca = 1 / Math.max(v, FRENTE_VELOCIDADE);
      x = this.vx * forca;
      z = this.vz * forca;
      if (v * forca < Math.hypot(this.rx, this.rz)) tau = VOLTA_TAU;
    }
    const k = 1 - Math.exp(-dt / tau);
    this.rx += (x - this.rx) * k;
    this.rz += (z - this.rz) * k;
  }

  /** Do animal ao foco (unidades, no chão). */
  foco(v: VistaDaFrente): { x: number; z: number } {
    const sen = Math.sin(v.yaw);
    const cos = Math.cos(v.yaw);
    const meia = v.altura / 2;
    const lado = (this.rx * cos - this.rz * sen) * FRENTE_MAX * meia * v.aspect;
    const alto = -this.rx * sen - this.rz * cos;
    const frente = alto * ((alto > 0 ? v.cima : v.baixo) ?? FRENTE_MAX) * meia / Math.max(0.1, -Math.sin(v.pitch));
    return { x: lado * cos - frente * sen, z: -lado * sen - frente * cos };
  }
}

/** Opções da câmera que não deixa o morro tapar a criatura (T4, decisão D4). */
export interface OpcoesSemOclusao {
  /** Folga acima do chão que o raio até o foco precisa manter (unidades). */
  margem: number;
  /** Até onde, para trás do foco (no plano), o chão é examinado (unidades). */
  alcance: number;
  /** Passo da amostra ao longo do raio (unidades). */
  passo: number;
  /** Pitch mais íngreme permitido (radianos, negativo = de cima). */
  limite: number;
  /** CÂMERA PRÓXIMA: da câmera a ela (unidades). O chão que fica atrás dela não tapa nada; sem ela, a câmera está longe de tudo. */
  distancia?: number;
}

/**
 * A tangente que livra o foco do chão de altura `h` (já com a margem, sobre o foco) a `s` dele: passar por cima, ou
 * erguer até a câmera ficar do lado de cá.
 */
function tanSobre(h: number, s: number, distancia: number): number {
  return Math.min(h / s, distancia > s ? Math.sqrt((distancia / s) ** 2 - 1) : 0);
}

export const SEM_OCLUSAO_PADRAO: OpcoesSemOclusao = {
  margem: 0.35,
  alcance: 24,
  passo: 0.5,
  limite: (-82 * Math.PI) / 180,
};

/** Até onde (u, no plano) um paredão entra na frente: a câmera fica a 60 u do foco e, de perto, olha a 23°. */
const ALCANCE_NA_MONTANHA = 56;
/**
 * MA4: na MONTANHA a câmera sobe menos (74°, não vira vista de topo) e olha
 * mais longe: o que ainda tapa o lobo, a silhueta dele mostra.
 */
export const SEM_OCLUSAO_MONTANHA: OpcoesSemOclusao = { ...SEM_OCLUSAO_PADRAO, alcance: ALCANCE_NA_MONTANHA, limite: (-74 * Math.PI) / 180 };

/** De quanto em quanto (u) o raio da silhueta olha o chão: fino perto do ponto, folgado além de `PERTO`. */
const PASSO_PERTO = 0.5;
const PASSO_LONGE = 1;
const PERTO = 12;

/** Uma pedra alta entra na frente do ponto? O raio cruza o cilindro entre a base e o topo dele, antes de `ate` (u, no plano). */
export function pedraTapa(pedras: readonly { x: number; z: number; raio: number; de: number; ate: number }[], ponto: Vec3, yaw: number, pitch: number, ate = Infinity): boolean {
  const sobe = Math.tan(-pitch), sx = Math.sin(yaw), sz = Math.cos(yaw);
  return pedras.some((p) => {
    const dx = p.x - ponto.x, dz = p.z - ponto.z, meio = dx * sx + dz * sz, lado = dx * sz - dz * sx;
    if (Math.abs(lado) >= p.raio) return false;
    const corda = Math.sqrt(p.raio * p.raio - lado * lado), sai = meio + corda;
    return sai > 0 && meio - corda < ate && ponto.y + sobe * sai > p.de && ponto.y + sobe * Math.max(0, meio - corda) < p.ate;
  });
}

/** MA4: o relevo entra na frente do ponto, na linha dele à câmera (`yaw` e `pitch`), até `ate` (u, no plano)? */
export function chaoTapa(chaoEm: (x: number, z: number) => number, ponto: Vec3, yaw: number, pitch: number, ate = Infinity): boolean {
  const sobe = Math.tan(-pitch), sx = Math.sin(yaw), sz = Math.cos(yaw);
  for (let s = PASSO_PERTO; s <= Math.min(ate, ALCANCE_NA_MONTANHA); s += s < PERTO ? PASSO_PERTO : PASSO_LONGE) {
    if (chaoEm(ponto.x + sx * s, ponto.z + sz * s) > ponto.y + sobe * s) return true;
  }
  return false;
}

/** As alturas do raio separadas: chão (barato), nível da água e o teto dele. */
export interface AlturasSeparadas {
  /** O chão sem água (o leito, na grade). */
  chao: (x: number, z: number) => number;
  /** O nível da água fixa no ponto, ou `null`. */
  nivel: (x: number, z: number) => number | null;
  /** Limite superior de `nivel` (`-Infinity`: sem água possível). */
  teto: (x: number, z: number) => number;
}

let BUF_CHAO = new Float64Array(64);

/**
 * O PITCH que deixa o foco à vista (T4, D4: "a câmera sobe"). Na câmera
 * ortográfica, o que pode tapar o foco é o chão AO LONGO do eixo de visão, do
 * foco para trás (para o lado da câmera); na CÂMERA PRÓXIMA, na linha dela à
 * câmera (`linhaDaVista`). Com `pitch` negativo e `yaw`, o raio
 * sobe `tan(−pitch)` por unidade andada no plano na direção (sen yaw, cos yaw).
 * Devolve o pitch mais suave (≤ `pitch`) cujo raio passa `margem` acima de todo
 * o chão examinado, ou o `limite`. Chão abaixo do raio: devolve o próprio
 * `pitch` (a câmera não mexe).
 *
 * L1.1 (2026-12-15): a altura é `max(chão, nível)`, sem pagar o nível da água
 * onde ele não pode mudar o máximo. Passo 1: o termo `(h + margem − foco.y) / s` só do chão.
 * Passo 2: o mesmo termo com o nível, só nas amostras em que o TETO dele
 * passa do chão e do máximo corrente. O arredondamento é monotônico, então
 * `f(max(a, b)) = max(f(a), f(b))`, e o máximo não depende da ordem.
 */
export function pitchSemOclusaoSeparado(
  alturas: AlturasSeparadas,
  foco: Vec3,
  yaw: number,
  pitch: number,
  opcoes: OpcoesSemOclusao = SEM_OCLUSAO_PADRAO
): number {
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  const longe = opcoes.distancia ?? Infinity;
  let tanNecessaria = Math.tan(-pitch);
  const n = Math.floor(opcoes.alcance / opcoes.passo + 1e-9) + 2;
  if (BUF_CHAO.length < n) BUF_CHAO = new Float64Array(n);
  const hs = BUF_CHAO;
  let k = 0;
  for (let s = opcoes.passo; s <= opcoes.alcance + 1e-9; s += opcoes.passo) {
    const h = alturas.chao(foco.x + sx * s, foco.z + sz * s);
    hs[k++] = h;
    const t = tanSobre(h + opcoes.margem - foco.y, s, longe);
    if (t > tanNecessaria) tanNecessaria = t;
  }
  k = 0;
  for (let s = opcoes.passo; s <= opcoes.alcance + 1e-9; s += opcoes.passo) {
    const hc = hs[k++];
    const x = foco.x + sx * s, z = foco.z + sz * s;
    const teto = alturas.teto(x, z);
    // Comparações verdadeiras para pular: teto NaN cai na conta inteira.
    if (teto <= hc || (teto + opcoes.margem - foco.y) / s <= tanNecessaria) continue;
    const nivel = alturas.nivel(x, z);
    // O nível só conta acima do chão, e chão NaN anula a amostra inteira.
    if (nivel === null || !(nivel > hc)) continue;
    const t = tanSobre(nivel + opcoes.margem - foco.y, s, longe);
    if (t > tanNecessaria) tanNecessaria = t;
  }
  return Math.max(opcoes.limite, Math.min(pitch, -Math.atan(tanNecessaria)));
}

/**
 * D-L4 (RV-D, 2026-12-14): `pitchSemOclusaoSeparado` com memória do último quadro. As
 * alturas do raio custam caro perto da água (cada uma desce até `aguaEm`);
 * com a criatura parada e a câmera sem girar, as entradas são as MESMAS e o
 * resultado também — então só refaz quando algo muda. `fonte` é o dono das
 * alturas (a janela do mapa) e `versao` o contador de edições do relevo dela
 * (cratera/aterro): mudar qualquer um refaz. Mesmo resultado, bit a bit.
 */
export class PitchSemOclusaoMemo {
  private fonte: object | null = null;
  private versao = Number.NaN;
  private fx = Number.NaN;
  private fy = Number.NaN;
  private fz = Number.NaN;
  private yaw = Number.NaN;
  private pitch = Number.NaN;
  private opcoes: OpcoesSemOclusao | null = null;
  private valor = 0;
  /** Quantas vezes refez a conta (teste e medidor). */
  contas = 0;

  calcular(
    alturas: AlturasSeparadas,
    foco: Vec3,
    yaw: number,
    pitch: number,
    fonte: object | null,
    versao: number,
    opcoes: OpcoesSemOclusao = SEM_OCLUSAO_PADRAO
  ): number {
    if (
      fonte === this.fonte && versao === this.versao && opcoes === this.opcoes &&
      foco.x === this.fx && foco.y === this.fy && foco.z === this.fz &&
      yaw === this.yaw && pitch === this.pitch
    ) {
      return this.valor;
    }
    this.valor = pitchSemOclusaoSeparado(alturas, foco, yaw, pitch, opcoes);
    this.fonte = fonte;
    this.versao = versao;
    this.opcoes = opcoes;
    this.fx = foco.x;
    this.fy = foco.y;
    this.fz = foco.z;
    this.yaw = yaw;
    this.pitch = pitch;
    this.contas++;
    return this.valor;
  }
}
