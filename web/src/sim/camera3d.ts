/**
 * Regras puras da câmera do jogo: a distância mínima do giro automático e o
 * pitch que não deixa o morro tapar a criatura. A câmera em si é a
 * `CameraRig` de `controls.ts`.
 */
import type { Vec3 } from './vec3';

/** Altura ortográfica do zoom máximo (vista `intima`) e do afastado (`alta`). */
const ALTURA_PERTO = 8;
const ALTURA_LONGE = 25;
/** Distância mínima (px da sim) para o giro automático em cada extremo. */
const CAMERA_AUTO_MIN_PERTO = 10;
const CAMERA_AUTO_MIN_LONGE = 56;

/**
 * Distância mínima (px da sim) para a câmera automática girar, dada a altura.
 *
 * A câmera ortográfica vê `altura` unidades de mundo: 8 é o zoom máximo, 25 o
 * afastado. No zoom próximo um caminho curto já ocupa a tela, então girar por
 * pouco movimento é o certo; no afastado o mesmo traço é pequeno e girar por
 * ele sacudiria a vista — mantém-se a distância de sempre (56 px).
 *
 * Linear entre os extremos: 8 → 10 px, 25 → 56 px. Fora da faixa, grampeia.
 * Altura inválida (NaN/infinito) cai no máximo: é o comportamento antigo e o
 * conservador (não girar sem medida confiável).
 */
export function distanciaMinimaCameraAuto(altura: number): number {
  if (!Number.isFinite(altura)) return CAMERA_AUTO_MIN_LONGE;
  const u = (Math.min(ALTURA_LONGE, Math.max(ALTURA_PERTO, altura)) - ALTURA_PERTO) /
    (ALTURA_LONGE - ALTURA_PERTO);
  return CAMERA_AUTO_MIN_PERTO + (CAMERA_AUTO_MIN_LONGE - CAMERA_AUTO_MIN_PERTO) * u;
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
