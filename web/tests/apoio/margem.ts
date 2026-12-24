import type { PlantaBeira } from '../../src/sim/mapa/beira_plantas';
import { aguaEm, descreverBacia } from '../../src/sim/mapa/hidrografia';
import { plantasDaBeiraDoRelevo } from '../../src/sim/mapa/plantas_beira';
import { baseJogo } from '../../src/sim/mapa/relevo';

/** O que os testes da margem dividem: os lados dos rios e as plantas da beira em volta de um ponto. */

type Rio = ReturnType<typeof descreverBacia>['rios'][number];

/** As bacias em volta da origem: as 6 de quase todo teste e as 9 com todas as diagonais. */
export const BACIAS_6: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]];
export const BACIAS_9: ReadonlyArray<readonly [number, number]> = [...BACIAS_6, [-1, -1], [1, -1], [-1, 1]];

/** Um lado de rio: o ponto do eixo e a normal unitária que sai dele. */
export interface LadoDeRio { x: number; z: number; nx: number; nz: number }

/** Os dois lados (-1 e +1, nesta ordem) do ponto `i` do eixo fino. */
function ladosNoPonto(r: Rio, i: number): LadoDeRio[] {
  const x = r.fino[i * 2], z = r.fino[i * 2 + 1];
  const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
  const l = Math.hypot(sx, sz);
  return [-1, 1].map((lado) => ({ x, z, nx: (-sz / l) * lado, nz: (sx / l) * lado }));
}

/** Os lados do rio `r` a cada `passo` pontos do eixo, sem os 10% finais (a foz); `t`: a fração do rio. */
export function ladosDoRio(r: Rio, passo: number): Array<LadoDeRio & { t: number }> {
  const out: Array<LadoDeRio & { t: number }> = [], nf = r.fino.length / 2 - 1;
  for (let i = 4; i < nf * 0.9; i += passo) for (const l of ladosNoPonto(r, i)) out.push({ ...l, t: i / nf });
  return out;
}

/** Lados dos rios a cada `passo` pontos do eixo, sem os 10% finais (a foz). */
export function ladosDeRio(s: number, passo = 4, bacias = BACIAS_6): LadoDeRio[] {
  const out: LadoDeRio[] = [];
  for (const [gx, gz] of bacias) {
    for (const r of descreverBacia(gx, gz, s, baseJogo).rios) for (const { t: _, ...l } of ladosDoRio(r, passo)) out.push(l);
  }
  return out;
}

/** `beira`: do eixo à beira da lâmina (70% do raio); `lago`: distância à beira do lago terminal. */
export interface LadoComAgua extends LadoDeRio { beira: number; nivel: number; lago: number }

/** Lados dos rios das 9 bacias, até a foz, onde há água no eixo. */
export function ladosComAgua(s: number): LadoComAgua[] {
  const out: LadoComAgua[] = [];
  for (const [gx, gz] of BACIAS_9) {
    const b = descreverBacia(gx, gz, s, baseJogo);
    for (const r of b.rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf - 2; i += 2) {
        const x = r.fino[i * 2], z = r.fino[i * 2 + 1];
        const a = aguaEm(x, z, s, baseJogo).agua;
        if (!a) continue;
        const beira = r.raios[Math.min(r.raios.length - 1, Math.round(i / 4))] * 0.7;
        const lago = Math.hypot(x - b.lagoX, z - b.lagoZ) - b.raioLago;
        for (const l of ladosNoPonto(r, i)) out.push({ ...l, beira, nivel: a.nivel, lago });
      }
    }
  }
  return out;
}

const plantas = new Map<string, PlantaBeira[]>();
/** As plantas da beira no quadrado de meio lado `raio` em volta do ponto. Guardadas: só para ler. */
export function plantasPerto(s: number, [cx, cz]: readonly [number, number], raio: number): PlantaBeira[] {
  const k = `${s}:${cx},${cz}:${raio}`;
  if (!plantas.has(k)) plantas.set(k, plantasDaBeiraDoRelevo(cx - raio, cz - raio, cx + raio, cz + raio, s));
  return plantas.get(k)!;
}
