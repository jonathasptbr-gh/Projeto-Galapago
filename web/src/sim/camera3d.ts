/**
 * Regras puras da câmera do jogo: a distância mínima do giro automático e o
 * pitch que não deixa o morro tapar a criatura. A câmera em si é a
 * `CameraRig` de `controls.ts`.
 */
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

/** Giro (px de dedo, ~2°) a partir do qual a mão manda: encostar na barra não cala a câmera. */
export const GIRO_NA_MAO_PX = 6;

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
}

/**
 * CÂMERA AUTO: aponta o "para cima" da tela para o fim do caminho, com forte suavização (tau ~1,2 s, teto de
 * 45°/s) para o desenho não sacudir a vista.
 *
 * - **Borda:** no retrato sobra pouca tela de lado. Com o alvo perto da lateral (|NDC.x| > 0,45) a espera cai
 *   depressa, o tau encurta e o teto sobe; o reforço é menor num caminho já fechado.
 * - **A mão manda** (operador, 2026-12-22): quem gira a vista no meio do caminho, ou toca de novo na tela, fica com
 *   ela até o próximo traço.
 */
export class CameraAuto {
  private espera = 0;
  private naMao = false;
  private girado = 0;

  constructor(public ligada: boolean) {}

  /** Um dedo desceu para um gesto: a espera recomeça. */
  esperar(): void {
    this.espera = CAMERA_AUTO_ESPERA_S;
  }

  /** Um traço novo começou, ou ela acabou de ser ligada: a câmera volta a ser automática. */
  tracoNovo(): void {
    this.naMao = false;
    this.girado = 0;
    this.esperar();
  }

  /** O segundo toque no meio do caminho (CAM1b): a vista para onde está até o próximo traço. */
  pausar(): void {
    this.naMao = true;
  }

  /** O jogador girou a vista `px`: ela fica onde ele a pôs até o próximo traço. */
  girouNaMao(px: number): void {
    this.girado += px;
    if (Math.abs(this.girado) >= GIRO_NA_MAO_PX) this.naMao = true;
  }

  /** Quanto girar o yaw neste quadro (rad). */
  giro(dt: number, q: QuadroCameraAuto): number {
    if (!this.ligada || this.naMao || !(dt > 0)) return 0;
    const borda = clamp01((Math.abs(q.ndcX) - 0.45) / 0.5);
    const forca = borda * (q.desenhando ? 1 : 0.6);
    if (this.espera > 0) {
      this.espera = Math.max(0, this.espera - dt * (1 + 9 * forca));
      if (this.espera > 0) return 0;
    }
    // Perto, um caminho curto já justifica o giro; afastado, só um mais longo.
    if (Math.hypot(q.dx, q.dz) < distanciaMinimaCameraAuto(q.altura)) return 0;
    const delta = wrapPi(Math.atan2(-q.dx, -q.dz) - q.yaw);
    if (Math.abs(delta) < 0.0005) return 0;
    const tau = 1.2 - 0.85 * forca; // 1,2 s → 0,35 s na borda
    const teto = ((45 + 170 * forca) * Math.PI * dt) / 180;
    return clamp(delta * (1 - Math.exp(-dt / tau)), -teto, teto);
  }
}

/** R24: a vista à frente da corrida no zoom próximo (⚙ › TESTES DA VERSÃO › CÂMERA NA FRENTE). */
export const CAMERA_FRENTE = { ligada: true };

/** Até onde (fração da meia tela) o foco se adianta: de lado, para o alto da tela e para baixo. */
export const FRENTE_MAX = { lado: 0.5, cima: 0.3, baixo: 0.7 };
/** Quanto do ponto adiante no caminho entra (o mesmo da vista de longe) e quantos segundos de corrida se veem à frente. */
export const ADIANTO_CAMINHO = 0.62;
const FRENTE_S = 0.5;
/** Suavização (s) da velocidade medida, e do passo dela que leva a vista junto. */
const FRENTE_TAU = 0.2;
const JUNTO_TAU = 0.05;

/** A vista em que o foco vai se adiantar. */
export interface VistaDaFrente {
  /** Dela ao ponto adiante no caminho (unidades; 0 sem caminho). */
  adianteX: number;
  adianteZ: number;
  altura: number;
  aspect: number;
  yaw: number;
  pitch: number;
}

/**
 * R24: no zoom próximo a vista vai para o lado (e para baixo) da corrida antes de girar: correndo para a esquerda,
 * ela fica à direita da tela e o que vem pela frente aparece. O adianto satura em `FRENTE_MAX`, em fração da TELA:
 * nunca a põe na borda, em qualquer zoom. A vista vai junto com o passo dela (`junto`) e a mola só leva o adianto:
 * pela mola sozinha, na arrancada ela correria para a borda da frente antes de a vista chegar.
 */
export class FrenteDaCorrida {
  private vx = 0;
  private vz = 0;
  private faltaX = 0;
  private faltaZ = 0;

  /** Quanto ela andou (unidades) em `dt` segundos de jogo. Na pausa não se mede: a vista fica. */
  medir(dx: number, dz: number, dt: number): void {
    if (!(dt > 0) || !Number.isFinite(dx + dz)) return;
    const k = 1 - Math.exp(-dt / FRENTE_TAU);
    this.vx += (dx / dt - this.vx) * k;
    this.vz += (dz / dt - this.vz) * k;
    this.faltaX += dx;
    this.faltaZ += dz;
  }

  /** O pedaço do passo dela que a vista anda neste quadro (`dt` real): tudo o que ela andou, com um tranco a menos. */
  junto(dt: number): { x: number; z: number } {
    const k = dt > 0 ? 1 - Math.exp(-dt / JUNTO_TAU) : 0;
    const x = this.faltaX * k;
    const z = this.faltaZ * k;
    this.faltaX -= x;
    this.faltaZ -= z;
    return { x, z };
  }

  /** Do animal ao foco (unidades, no chão). */
  foco(v: VistaDaFrente): { x: number; z: number } {
    const sen = Math.sin(v.yaw);
    const cos = Math.cos(v.yaw);
    const x = v.adianteX * ADIANTO_CAMINHO + this.vx * FRENTE_S;
    const z = v.adianteZ * ADIANTO_CAMINHO + this.vz * FRENTE_S;
    const meia = v.altura / 2;
    const satura = (valor: number, max: number): number => max * Math.tanh(valor / max);
    const lado = satura(x * cos - z * sen, FRENTE_MAX.lado * meia * v.aspect);
    const fundo = meia / Math.max(0.1, -Math.sin(v.pitch));
    const alto = -x * sen - z * cos;
    const frente = satura(alto, (alto > 0 ? FRENTE_MAX.cima : FRENTE_MAX.baixo) * fundo);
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
}

export const SEM_OCLUSAO_PADRAO: OpcoesSemOclusao = {
  margem: 0.35,
  alcance: 24,
  passo: 0.5,
  limite: (-82 * Math.PI) / 180,
};

/**
 * O PITCH que deixa o foco à vista (T4, D4: "a câmera sobe"). A câmera é
 * ortográfica: o que pode tapar o foco é o chão AO LONGO do eixo de visão, do
 * foco para trás (para o lado da câmera). Com `pitch` negativo e `yaw`, o raio
 * sobe `tan(−pitch)` por unidade andada no plano na direção (sen yaw, cos yaw).
 * Devolve o pitch mais suave (≤ `pitch`) cujo raio passa `margem` acima de todo
 * o chão examinado, ou o `limite`. Chão abaixo do raio: devolve o próprio
 * `pitch` (a câmera não mexe). Puro: `chaoEm(x, z)` é a altura do chão.
 */
export function pitchSemOclusao(
  chaoEm: (x: number, z: number) => number,
  foco: Vec3,
  yaw: number,
  pitch: number,
  opcoes: OpcoesSemOclusao = SEM_OCLUSAO_PADRAO
): number {
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  let tanNecessaria = Math.tan(-pitch);
  for (let s = opcoes.passo; s <= opcoes.alcance + 1e-9; s += opcoes.passo) {
    const h = chaoEm(foco.x + sx * s, foco.z + sz * s);
    const t = (h + opcoes.margem - foco.y) / s;
    if (t > tanNecessaria) tanNecessaria = t;
  }
  return Math.max(opcoes.limite, Math.min(pitch, -Math.atan(tanNecessaria)));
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
 * L1.1 (2026-12-15): o MESMO número de `pitchSemOclusao` com
 * `chaoEm = max(chão, nível)`, sem pagar o nível da água onde ele não pode
 * mudar o máximo. Passo 1: o termo `(h + margem − foco.y) / s` só do chão.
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
  let tanNecessaria = Math.tan(-pitch);
  const n = Math.floor(opcoes.alcance / opcoes.passo + 1e-9) + 2;
  if (BUF_CHAO.length < n) BUF_CHAO = new Float64Array(n);
  const hs = BUF_CHAO;
  let k = 0;
  for (let s = opcoes.passo; s <= opcoes.alcance + 1e-9; s += opcoes.passo) {
    const h = alturas.chao(foco.x + sx * s, foco.z + sz * s);
    hs[k++] = h;
    const t = (h + opcoes.margem - foco.y) / s;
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
    // `max(chão, nível)` do original: o nível só conta acima do chão (e
    // chão NaN anulava a amostra inteira).
    if (nivel === null || !(nivel > hc)) continue;
    const t = (nivel + opcoes.margem - foco.y) / s;
    if (t > tanNecessaria) tanNecessaria = t;
  }
  return Math.max(opcoes.limite, Math.min(pitch, -Math.atan(tanNecessaria)));
}

/**
 * D-L4 (RV-D, 2026-12-14): `pitchSemOclusao` com memória do último quadro. As
 * 48 alturas do raio custam caro perto da água (cada uma desce até `aguaEm`);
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

  /** `chaoEm` como função: a conta direta; como `AlturasSeparadas`: a do L1.1 (mesmo número). */
  calcular(
    chaoEm: ((x: number, z: number) => number) | AlturasSeparadas,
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
    this.valor = typeof chaoEm === 'function'
      ? pitchSemOclusao(chaoEm, foco, yaw, pitch, opcoes)
      : pitchSemOclusaoSeparado(chaoEm, foco, yaw, pitch, opcoes);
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
