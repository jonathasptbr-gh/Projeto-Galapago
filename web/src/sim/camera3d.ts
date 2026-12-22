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
 * - **A mão manda** (operador, 2026-12-22): quem gira a vista no meio do caminho fica com ela até o próximo traço.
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
