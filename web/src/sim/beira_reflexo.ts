/**
 * AC17 — o lugar do TELEPORTE para ver o REFLEXO (LEVAR À BEIRA DO LAGO COM
 * ÁRVORES): uma árvore na margem com a água entre ela e a câmera, e ela (a
 * criatura) no seco do outro lado, perto da câmera. O raio do reflexo por tela
 * sai da água para longe da câmera e para cima, então é a árvore da margem de
 * lá que aparece no espelho. Puro: as árvores, a água e a direção da câmera
 * entram como dados.
 */
import { VISTA } from './lugar_a_vista';

export interface PontoXZ {
  x: number;
  z: number;
}

export interface BeiraComReflexo {
  arvore: PontoXZ;
  /** Onde ela fica: no seco, do lado da câmera, com a água à frente. */
  lobo: PontoXZ;
  /** Metros de água entre a árvore e ela, na linha da câmera. */
  agua: number;
}

/** Água a partir desta profundidade (m) conta como espelho. */
const FUNDO_ESPELHO = 0.05;

/**
 * A árvore mais perto de (`x`, `z`), até `raio` m, com a água começando a até
 * 4 m dela na direção da câmera (`cam`: unitário, do foco para a câmera, no
 * chão), pelo menos 3 m de lago (`ehLago`: rio não serve) seguidos e o seco de
 * novo; ela fica 1,5 m dentro desse seco, com a árvore ainda na tela e o chão `livre` (B54).
 */
export function beiraComReflexo(
  arvores: readonly PontoXZ[],
  x: number,
  z: number,
  cam: PontoXZ,
  profundidade: (x: number, z: number) => number,
  ehLago: (x: number, z: number) => boolean,
  livre: (x: number, z: number) => boolean,
  raio = 120,
): BeiraComReflexo | null {
  const l = Math.hypot(cam.x, cam.z);
  if (!(l > 1e-6)) return null;
  const cx = cam.x / l, cz = cam.z / l;
  const molhado = (a: PontoXZ, k: number): boolean => profundidade(a.x + cx * k, a.z + cz * k) >= FUNDO_ESPELHO;
  const perto = arvores
    .map((a) => ({ a, d2: (a.x - x) ** 2 + (a.z - z) ** 2 }))
    .filter((p) => p.d2 <= raio * raio)
    .sort((p, q) => p.d2 - q.d2);
  for (const { a } of perto) {
    // A árvore no seco, a água logo à frente dela (até 4 m).
    if (molhado(a, 0)) continue;
    let k0 = -1;
    for (let k = 0.5; k <= 4; k += 0.5) if (molhado(a, k)) { k0 = k; break; }
    if (k0 < 0) continue;
    let k1 = -1;
    for (let k = k0 + 0.5; k <= VISTA.fundo - 1.5; k += 0.5) if (!molhado(a, k)) { k1 = k; break; }
    if (k1 < 0 || k1 - k0 < 3 || molhado(a, k1 + 1.5)) continue;
    const meio = (k0 + k1) / 2;
    if (!ehLago(a.x + cx * meio, a.z + cz * meio) || !livre(a.x + cx * (k1 + 1.5), a.z + cz * (k1 + 1.5))) continue;
    return { arvore: { x: a.x, z: a.z }, lobo: { x: a.x + cx * (k1 + 1.5), z: a.z + cz * (k1 + 1.5) }, agua: k1 - k0 };
  }
  return null;
}
