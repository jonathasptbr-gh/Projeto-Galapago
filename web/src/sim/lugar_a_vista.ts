/**
 * B54 — o que o TELEPORTE promete tem de estar na tela: o que se vê em volta
 * dela na câmera de partida (retrato, a mais alta), e o ponto livre ao lado de
 * um alvo. Puro; m, no mundo. A câmera fica em +(sen yaw, cos yaw) dela.
 */

export interface PontoXZ {
  x: number;
  z: number;
}

/** Meia-largura e meia-profundidade (m) do chão visível em volta dela, com folga para a beira da tela. */
export const VISTA = { lado: 4, fundo: 10 } as const;

/** O ponto `p` aparece na tela com ela em (`x`, `z`) e a câmera no giro `yaw`? */
export function aVista(p: PontoXZ, x: number, z: number, yaw: number): boolean {
  const dx = p.x - x, dz = p.z - z;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.abs(dx * c - dz * s) <= VISTA.lado && Math.abs(dx * s + dz * c) <= VISTA.fundo;
}

/** `p` fica além dela, do lado oposto ao da câmera? */
export function aFrente(p: PontoXZ, x: number, z: number, yaw: number): boolean {
  return (p.x - x) * Math.sin(yaw) + (p.z - z) * Math.cos(yaw) < 0;
}

/**
 * O ponto a `dist` m do alvo, no rumo `rumo` (o ângulo de (sen, cos), como o
 * yaw) ou no mais próximo dele que seja `livre`; `null` se nenhum em volta é.
 */
export function pontoAoLado(alvo: PontoXZ, dist: number, rumo: number, livre: (x: number, z: number) => boolean): PontoXZ | null {
  for (let k = 0; k < 24; k++) {
    const a = rumo + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
    const p = { x: alvo.x + Math.sin(a) * dist, z: alvo.z + Math.cos(a) * dist };
    if (livre(p.x, p.z)) return p;
  }
  return null;
}

/** A grade (m) e o alcance (m) de `pontoAlem`, e o que as janelas olhadas já cobrem: cada uma mostra ao menos 24 m para cada lado do ponto dela, então a 48 m não fica vão. */
const GRADE_ALEM = 8;
const ALCANCE_ALEM = 480;
const JA_OLHADO = 48;

/** O ponto que `serve` mais perto do 1º dos `vistos`, em anéis, fora do que as janelas em volta deles já mostraram. */
export function pontoAlem(vistos: readonly PontoXZ[], serve: (x: number, z: number) => boolean): PontoXZ | null {
  const { x, z } = vistos[0];
  for (let anel = JA_OLHADO / GRADE_ALEM; anel * GRADE_ALEM <= ALCANCE_ALEM; anel++) {
    let melhor: PontoXZ | null = null, dm = Infinity;
    for (let i = -anel; i <= anel; i++) for (let k = -anel; k <= anel; k += Math.abs(i) === anel ? 1 : 2 * anel) {
      const p = { x: x + i * GRADE_ALEM, z: z + k * GRADE_ALEM }, d = Math.hypot(i, k);
      if (d >= dm || vistos.some((v) => Math.max(Math.abs(v.x - p.x), Math.abs(v.z - p.z)) < JA_OLHADO) || !serve(p.x, p.z)) continue;
      melhor = p;
      dm = d;
    }
    if (melhor) return melhor;
  }
  return null;
}
