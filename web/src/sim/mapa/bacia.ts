/**
 * BACIAS REGIONAIS (G1 do habitat, 2026-12-03) — a geometria das bacias.
 *
 * O mundo não tem mar nem borda ([guia do mundo](../../../../docs/guias/mundo.md)):
 * cada região é uma bacia FECHADA. Aqui mora só a forma, pura em
 * `(x, z, semente)`: uma grade de `PASSO_BACIA` células com um sítio sorteado
 * por célula (Voronoi). O sítio é o fundo da bacia (lago ou pântano); a
 * fronteira entre dois sítios é o divisor de águas (serra ou colina).
 *
 * `t = 2·F1 / (F1 + F2)` vai de 0 no sítio a 1 no divisor e é contínuo em todo
 * o plano (no divisor F1 = F2 dos dois lados), o que mantém a emenda de chunk
 * exata. Nada aqui lê relevo, água ou janela: o campo (`campo.ts`) usa `t` para
 * a elevação e a hidrografia (`hidrografia.ts`) usa o sítio para o lago.
 */

import { hipot } from '../vec';
import { hash2 } from './ruido';

/** Lado da célula da grade de bacias, em células de mundo. */
export const PASSO_BACIA = 256;
/** Deslocamento máximo do sítio a partir do centro, em fração do passo. */
const JITTER = 0.3;
const S_SITIO_X = 12011;
const S_SITIO_Z = 12037;

/** Sítio (fundo) da bacia da célula de grade `(gx, gz)`, em células de mundo. */
export function sitioBacia(gx: number, gz: number, semente: number): [number, number] {
  const jx = (hash2(gx, gz, (S_SITIO_X + semente) | 0) - 0.5) * 2 * JITTER;
  const jz = (hash2(gx, gz, (S_SITIO_Z + semente) | 0) - 0.5) * 2 * JITTER;
  return [(gx + 0.5 + jx) * PASSO_BACIA, (gz + 0.5 + jz) * PASSO_BACIA];
}

export interface PosicaoBacia {
  /** Célula de grade da bacia que contém o ponto (sítio mais próximo). */
  gx: number;
  gz: number;
  /** Distância ao sítio mais próximo (F1) e ao segundo (F2). */
  f1: number;
  f2: number;
  /** 0 no fundo, 1 no divisor de águas. */
  t: number;
}

/** Os sítios das 5×5 células em volta da última consultada: o ponto seguinte é quase sempre da mesma. */
const sitios = new Float64Array(50);
let sitiosX = Number.NaN, sitiosZ = Number.NaN, sitiosDe = Number.NaN;

function lerSitios(cx: number, cz: number, semente: number): void {
  for (let iz = 0, k = 0; iz < 5; iz++) for (let ix = 0; ix < 5; ix++) {
    const [sx, sz] = sitioBacia(cx - 2 + ix, cz - 2 + iz, semente);
    sitios[k++] = sx;
    sitios[k++] = sz;
  }
  sitiosX = cx;
  sitiosZ = cz;
  sitiosDe = semente;
}

function varrer(
  x: number, z: number, semente: number, cx: number, cz: number, raio: number, out: PosicaoBacia,
): void {
  let f1 = Infinity, f2 = Infinity, gx = cx, gz = cz;
  if (cx !== sitiosX || cz !== sitiosZ || semente !== sitiosDe) lerSitios(cx, cz, semente);
  for (let iz = cz - raio; iz <= cz + raio; iz++) {
    for (let ix = cx - raio; ix <= cx + raio; ix++) {
      const k = ((iz - cz + 2) * 5 + ix - cx + 2) * 2, dx = x - sitios[k], dz = z - sitios[k + 1];
      // Claramente além do segundo: não muda nada (a folga cobre o arredondamento).
      if (dx * dx + dz * dz > f2 * f2 * (1 + 1e-9)) continue;
      const d = hipot(dx, dz);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        gx = ix;
        gz = iz;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  out.gx = gx;
  out.gz = gz;
  out.f1 = f1;
  out.f2 = f2;
  out.t = f1 + f2 > 0 ? (2 * f1) / (f1 + f2) : 0;
}

/**
 * Bacia que contém `(x, z)` e a posição relativa no perfil. Varre 3×3 células
 * de grade; se o segundo sítio achado puder estar fora delas (um sítio de fora
 * está a pelo menos a distância até o bloco + a folga mínima do jitter), varre
 * 5×5. Assim F2 é exato e `t` não tem costura.
 */
export function baciaEm(x: number, z: number, semente: number): PosicaoBacia {
  const cx = Math.floor(x / PASSO_BACIA);
  const cz = Math.floor(z / PASSO_BACIA);
  const out: PosicaoBacia = { gx: cx, gz: cz, f1: 0, f2: 0, t: 0 };
  varrer(x, z, semente, cx, cz, 1, out);
  const lx = x - cx * PASSO_BACIA;
  const lz = z - cz * PASSO_BACIA;
  const ateBloco = Math.min(lx, lz, PASSO_BACIA - lx, PASSO_BACIA - lz) + PASSO_BACIA;
  const minimoFora = ateBloco + (0.5 - JITTER) * PASSO_BACIA;
  if (out.f2 > minimoFora) varrer(x, z, semente, cx, cz, 2, out);
  return out;
}
