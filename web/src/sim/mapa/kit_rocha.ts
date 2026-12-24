/**
 * O KIT DE ROCHA: o vértice e o tufo de que se faz a malha da montanha de
 * pedra (`malha_pedra`). Tudo vai para uma malha só, no formato das lajes
 * (`laje_malha`), e sai com elas numa chamada.
 *
 * Puro; roda no Worker. O alfa da cor diz ao shader o que o vértice é: 255 é
 * laje; daí para baixo, rocha do kit, e quanto dela é verde (`alfaDoKit`).
 */
import { TOM_MEDIO } from '../pedra_malha';
import { clamp01 } from '../rng';

/** O alfa do vértice do kit com `verde` (0..1) de musgo ou capim. O shader lê de volta (`rocha_montanha_view`). */
export const ALFA_DO_KIT = { cheio: 230, verde: 100 } as const;
const alfaDoKit = (verde: number): number => Math.round(ALFA_DO_KIT.cheio + (ALFA_DO_KIT.verde - ALFA_DO_KIT.cheio) * clamp01(verde));

/** `grandes` são os triângulos das faces das peças grandes, os únicos que fazem sombra; `ind`, os outros. */
export interface MalhaKit { pos: number[]; nor: number[]; cor: number[]; grandes: number[]; ind: number[] }
export const malhaVazia = (): MalhaKit => ({ pos: [], nor: [], cor: [], grandes: [], ind: [] });

type P3 = readonly [number, number, number];

/** Um vértice; devolve o índice dele. */
export function vertice(m: MalhaKit, p: P3, n: P3, tom: number, verde: number): number {
  const c = Math.min(255, Math.round(255 * TOM_MEDIO * tom)), l = Math.hypot(...n) || 1;
  m.pos.push(...p);
  m.nor.push(Math.round((n[0] / l) * 127), Math.round((n[1] / l) * 127), Math.round((n[2] / l) * 127), 0);
  m.cor.push(c, c, c, alfaDoKit(verde));
  return m.pos.length / 3 - 1;
}

/** Um tufo de capim em `(x, y, z)`, de `folhas` lâminas de meia largura `largo` (do porte), virado ao acaso de `h`. */
export function porTufo(m: MalhaKit, x: number, y: number, z: number, porte: number, folhas: number, h: (q: number) => number, largo = 0.13): void {
  for (let i = 0; i < folhas; i++) {
    const g = (i + h(i)) * ((Math.PI * 2) / folhas), c = Math.cos(g), s = Math.sin(g), alto = porte * (0.65 + 0.6 * h(i + 20)), sai = porte * (0.3 + 0.55 * h(i + 40)), meia = largo * porte;
    const n: P3 = [0.35 * c, 1, 0.35 * s];
    const a = vertice(m, [x - s * meia, y - 0.04, z + c * meia], n, 0.55, 1), b = vertice(m, [x + s * meia, y - 0.04, z - c * meia], n, 0.55, 1);
    const p = vertice(m, [x + c * sai, y + alto, z + s * sai], n, 1.25, 1);
    // Dos dois lados: a lâmina é fina.
    m.ind.push(a, b, p, b, a, p);
  }
}
