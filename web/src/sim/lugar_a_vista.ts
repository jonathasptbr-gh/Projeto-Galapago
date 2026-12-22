/**
 * B54 — o que o TELEPORTE promete tem de estar na tela: o que se vê em volta
 * dela na câmera de partida (retrato, a mais alta), e o ponto livre ao lado de
 * um alvo. Puro; m, no mundo. A câmera fica em +(sen yaw, cos yaw) dela.
 */

interface PontoXZ {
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
