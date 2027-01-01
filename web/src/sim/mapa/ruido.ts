/**
 * Ruído determinístico do mundo procedural.
 *
 * Tudo aqui é função pura de `(x, z, sal)`: hash inteiro (sem `Math.sin`, que
 * não é bit-idêntico entre motores), ruído de valor com interpolação quíntica,
 * fBm e `ridged`. O resultado de `fbm` e `ridged` é 0..1 — o campo depende
 * disso para calibrar o nível do mar e os biomas.
 *
 * `fogo`, `brisas` e `vegetacao` têm hashes próprios, parecidos com estes, e
 * eles não se fundem: a troca muda o mundo semeado (decisão do operador).
 */

import { clamp01, smoothstep } from '../rng';

export { clamp01, smoothstep };

const HASH_X = 374761393;
const HASH_Z = 668265263;
const HASH_SAL = 1442695041;
/** O fim do hash: espalha os bits e devolve 0..1. */
function misturar(soma: number): number {
  const h = Math.imul(soma ^ (soma >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hash inteiro 2D em 0..1. Aceita coordenadas negativas (`Math.imul`/`|0`). */
export function hash2(x: number, z: number, salt: number): number {
  return misturar((Math.imul(x, HASH_X) + Math.imul(z, HASH_Z) + Math.imul(salt, HASH_SAL)) | 0);
}

/** Curva quíntica 6t⁵ − 15t⁴ + 10t³ (primeira e segunda derivada zero). */
export function quintico(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Ruído de valor 2D em 0..1, interpolação quíntica entre os quatro cantos. */
export function ruidoValor(x: number, z: number, salt: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = quintico(x - x0);
  const fz = quintico(z - z0);
  // `hash2` dos quatro cantos: o vizinho só soma a constante do eixo dele (a conta é módulo 2³²).
  const h = (Math.imul(x0, HASH_X) + Math.imul(z0, HASH_Z) + Math.imul(salt, HASH_SAL)) | 0;
  const a = misturar(h);
  const b = misturar((h + HASH_X) | 0);
  const c = misturar((h + HASH_Z) | 0);
  const d = misturar((h + HASH_X + HASH_Z) | 0);
  const cima = a + (b - a) * fx;
  const baixo = c + (d - c) * fx;
  return cima + (baixo - cima) * fz;
}

/** Passo de sal por oitava: decorrelaciona as oitavas (calibração do campo). */
const SAL_OITAVA = 1013;

/** fBm 0..1: oitavas somadas com lacunaridade 2 e ganho 0.5, normalizadas. */
export function fbm(x: number, z: number, salt: number, oitavas = 5): number {
  let soma = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < oitavas; i++) {
    soma += amp * ruidoValor(x * freq, z * freq, salt + i * SAL_OITAVA);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? soma / norm : 0;
}

/** fBm "ridged" 0..1: cada oitava é `n²` com `n = 1 − |2·ruído − 1|`. */
export function ridged(x: number, z: number, salt: number, oitavas = 4): number {
  let soma = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < oitavas; i++) {
    const n = 1 - Math.abs(2 * ruidoValor(x * freq, z * freq, salt + i * SAL_OITAVA) - 1);
    soma += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? soma / norm : 0;
}
