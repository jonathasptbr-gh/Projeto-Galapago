/**
 * ÁGUA DINÂMICA NO ESTILO DOS LAGOS (A7) — lógica pura.
 *
 * A lâmina da grade viva (poças da chuva, água que escorre ou acumula depois
 * de cratera/aterro, trecho solto do rio, depósito do tiro de teste) usa o
 * mesmo material com contorno dos lagos e rios fixos. Para isso ela precisa
 * dos mesmos atributos por vértice:
 *
 * - `margemAgua`: distância com sinal à linha d'água. Na grade não há plano
 *   de nível único (a água escorre em película pela encosta), então a margem
 *   é a curva onde a PROFUNDIDADE interpolada cruza `LIMIAR_MARGEM_POCA`:
 *   `distanciaMargem` com nível 0 e "chão" = limiar − profundidade faz a
 *   travessia de cada aresta pela interpolação linear da profundidade.
 * - `fluxoAgua`: direção, velocidade (u/s) e corredeira. O fluxo da grade
 *   (`Agua.fluxo`) é vazão por célula (u³/s por u de face); a velocidade é
 *   vazão ÷ profundidade, com piso de profundidade para a película não virar
 *   jato, zona morta para a poça parada (marolas, não riscos) e teto igual ao
 *   da correnteza dos rios.
 *
 * Só aparência: hidráulica, nível, travessia e evaporação não leem nada daqui.
 */

import { CORRENTEZA_MAX } from './agua_fluidez';
import { MARGEM_MAX, distanciaMargem } from './agua_margem';

/** Profundidade (u) onde a linha d'água da poça é desenhada. */
export const LIMIAR_MARGEM_POCA = 0.003;
/** Piso de profundidade (u) no cálculo da velocidade: película não vira jato. */
export const PROF_FLUXO_MIN = 0.02;
/** Abaixo disto (u/s) a água da grade conta como parada (marolas, sem riscos). */
export const VEL_GRADE_PARADA = 0.06;
/** Escorrimento rápido vira água branca de `CORREDEIRA_GRADE_INICIO` a `…_CHEIA`. */
export const CORREDEIRA_GRADE_INICIO = 1.0;
export const CORREDEIRA_GRADE_CHEIA = 1.6;
/** Teto da corredeira da grade (a película é rasa: menos branca que um rio). */
export const CORREDEIRA_GRADE_MAX = 0.6;

function suave(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Água que conta como empoçada (beira pelo plano do nível), pela célula mais funda ao lado. */
export const EMPOCADA_INICIO = 0.02;
export const EMPOCADA_CHEIA = 0.08;

/** Profundidade que o vértice fora da malha tem no desfoque da margem (seco de fato). */
export const SECO_FORA = -0.1;

/** 0..1: o quanto a água em volta do vértice é empoçada (pela célula mais funda ao lado). */
export function pesoEmpocada(profMax: number): number {
  return suave(EMPOCADA_INICIO, EMPOCADA_CHEIA, profMax);
}

/**
 * Suaviza a profundidade da margem na treliça (dois passes de [1 2 1]/4 em x e
 * em z, raio ~1 u com passo 0,5) misturando pelo `peso` de cada vértice. A
 * grade tem uma célula por unidade: numa cratera de 6 células a beira saía em
 * escada; suavizada, sai redonda. A película (peso 0) fica como estava — um
 * filete de uma célula sumiria no desfoque. `NaN` (fora da malha) entra como
 * seco (`SECO_FORA`, abaixo de zero: 0 puxaria a beira para fora) e continua `NaN`.
 */
export function suavizarProfundidade(
  prof: Float32Array, peso: ArrayLike<number>, lado: number, linhas: number,
): Float32Array {
  const n = lado * linhas;
  let a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = prof[i];
    // Seco (sem água ou fora da malha) entra no máximo em SECO_FORA: um 0 ali
    // puxaria a beira da água empoçada para fora no desfoque.
    a[i] = Number.isFinite(p) && p > LIMIAR_MARGEM_POCA ? p : Math.min(Number.isFinite(p) ? p : SECO_FORA, SECO_FORA);
  }
  let b = new Float32Array(n);
  const passe = (dx: number, dz: number): void => {
    for (let z = 0; z < linhas; z++) for (let x = 0; x < lado; x++) {
      const i = z * lado + x;
      const xa = Math.max(0, x - dx), xb = Math.min(lado - 1, x + dx);
      const za = Math.max(0, z - dz), zb = Math.min(linhas - 1, z + dz);
      b[i] = 0.25 * a[za * lado + xa] + 0.5 * a[i] + 0.25 * a[zb * lado + xb];
    }
    [a, b] = [b, a];
  };
  passe(1, 0); passe(0, 1); passe(1, 0); passe(0, 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = prof[i];
    const w = Math.min(1, Math.max(0, peso[i]));
    out[i] = Number.isFinite(p) ? p + (a[i] - p) * w : Number.NaN;
  }
  return out;
}

/**
 * Profundidade visual da grade num vértice (A7). A interpolação bilinear entre
 * centros de célula (`profInterp`, seco = 0) zera no centro da célula seca, o
 * que punha a linha d'água reta na divisa das células. Água empoçada usa o
 * PLANO do nível (`nivel − chão` com o chão fino do vértice), como a lâmina
 * dos lagos: a beira é a interseção plano × relevo, curva, e uma ilha de chão
 * aparece onde o relevo fura o nível. A película que escorre (rasa) continua
 * pela interpolação, que acompanha a encosta. O plano é limitado a 2× a
 * interpolação: não avança sobre a célula seca quando o chão dela é mais baixo
 * (fronteira com a água fixa, borda da janela). Pode ser negativa (seco).
 */
export function profundidadePlana(nivel: number, chao: number, profInterp: number, profMax: number): number {
  const k = pesoEmpocada(profMax);
  if (!(k > 0) || !Number.isFinite(nivel - chao)) return profInterp;
  const plano = Math.min(nivel - chao, 2 * profInterp);
  return profInterp + (plano - profInterp) * k;
}

/**
 * Fluxo visual da água de grade no ponto: `[dirX, dirZ, velocidade, corredeira]`,
 * no mesmo formato do `fluxoVisual` da água fixa (atributo `fluxoAgua`).
 * `fx, fz` é a vazão interpolada (`Agua.fluxo`), `prof` a profundidade ali.
 */
export function fluxoVisualGrade(fx: number, fz: number, prof: number): [number, number, number, number] {
  const q = Math.hypot(fx, fz);
  if (!(q > 1e-6) || !Number.isFinite(prof)) return [0, 0, 0, 0];
  const v = q / Math.max(prof, PROF_FLUXO_MIN);
  if (v < VEL_GRADE_PARADA) return [0, 0, 0, 0];
  const vel = Math.min(CORRENTEZA_MAX, v);
  const corr = suave(CORREDEIRA_GRADE_INICIO, CORREDEIRA_GRADE_CHEIA, vel) * CORREDEIRA_GRADE_MAX;
  return [fx / q, fz / q, vel, corr];
}

/**
 * Mistura dois fluxos visuais pelo peso de `a` (0..1): soma dos vetores de
 * velocidade (não das direções), então a costura entre a lâmina fixa e a da
 * grade não gira nem acelera de repente. Corredeira em mistura linear.
 */
export function misturarFluxos(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
  pesoA: number,
): [number, number, number, number] {
  const w = Math.min(1, Math.max(0, pesoA));
  const vx = a[0] * a[2] * w + b[0] * b[2] * (1 - w);
  const vz = a[1] * a[2] * w + b[1] * b[2] * (1 - w);
  const v = Math.hypot(vx, vz);
  const corr = a[3] * w + b[3] * (1 - w);
  return v > 1e-6 ? [vx / v, vz / v, v, corr] : [0, 0, 0, corr];
}

/**
 * Margem d'água da lâmina da grade numa treliça `lado × linhas` (passo
 * `passo` u). `prof[i]` é a profundidade visual do vértice; `NaN` marca um
 * vértice fora da malha (seco, sem vizinho molhado). Positiva na água,
 * negativa em terra, grampeada em ±`maximo`.
 */
export function margemDaGrade(
  prof: ArrayLike<number>,
  lado: number,
  linhas: number,
  passo: number,
  limiar = LIMIAR_MARGEM_POCA,
  maximo = MARGEM_MAX,
): Float32Array {
  const n = lado * linhas;
  const nivel = new Float32Array(n);
  const chao = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = prof[i];
    if (Number.isFinite(p)) {
      nivel[i] = 0;
      chao[i] = limiar - p;
    } else {
      // Fora da malha: seco (o vértice molhado mais perto está a ≥ 1 célula).
      nivel[i] = Number.NaN;
      chao[i] = limiar;
    }
  }
  return distanciaMargem(nivel, chao, lado, linhas, passo, maximo);
}
