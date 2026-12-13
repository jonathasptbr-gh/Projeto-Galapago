/**
 * VEGETAÇÃO DA BEIRA (N3, núcleo da F3, 2026-12-13) — onde nascem a ciperácea,
 * o junco, a taboa e o nenúfar.
 *
 * A zonação natural, da terra para a água: capim alto (a grama da CB2) e
 * ciperáceas na beira baixa → junco e taboa no raso PARADO (várzea, banhado,
 * beira do lago) → nenúfar no remanso e no lago, mais fundo → nada na
 * correnteza. É essa faixa de plantas que borra a linha d'água.
 *
 * Regras (todas de `aguaEm` e `margemVivaEm`, puras, por posição de mundo):
 *
 * - **Na água** só onde ela é parada: o lago, os dedos e as poças da várzea
 *   (`AguaFixa.poca`), e o **remanso** — margem de dentro da curva
 *   (`curva` > `REMANSO_CURVA`) de rio lento (`declive` ≤ `REMANSO_DECLIVE`),
 *   perto da beira (`corrente` ≤ `REMANSO_CORRENTE`), só para o nenúfar. No
 *   resto do rio, nada.
 * - **Junco e taboa** no raso parado (até `RASO_JUNCO` de fundo); **nenúfar**
 *   de `NENUFAR_MIN` a `NENUFAR_MAX` de fundo e a ≥ `NENUFAR_DA_BEIRA` da
 *   linha d'água.
 * - **Na terra**, até `ALCANCE_TERRA` da beira e no máximo `ALTURA_TERRA`
 *   acima da água: ciperácea na beira comum (mais perto da água), junco também
 *   na faixa da várzea e no banhado. Nada no barranco, no banco de cascalho,
 *   na lama com causa à vista (a faixa em que o nível oscila) nem em volta do
 *   olho d'água (ele tem as plantas dele).
 *
 * As plantas vêm em colônias (ruído de ~5–7 u), como na natureza, não
 * salpicadas. Candidatos numa grade de mundo de `PASSO` u com sorteio por
 * célula: o mesmo ponto sai igual em qualquer chunk ou janela.
 */

import { hash2, ruidoValor } from './ruido';
import { aguaEm, margemVivaEm, type BaseRelevo } from './hidrografia';

export type TipoPlantaBeira = 'ciperacea' | 'junco' | 'taboa' | 'nenufar';

export interface PlantaBeira {
  tipo: TipoPlantaBeira;
  x: number;
  z: number;
  /** Escala da touceira (1 = a malha). */
  escala: number;
  giro: number;
  /** Na água? (junco/taboa no raso, nenúfar sempre). */
  naAgua: boolean;
  /** Nível da água no ponto (o nenúfar boia nele); `NaN` na terra. */
  nivel: number;
}

/** Grade dos candidatos (u). */
export const PASSO_BEIRA = 0.7;
/** Até onde a vegetação da beira entra na terra (u da linha d'água). */
export const ALCANCE_TERRA = 1.6;
/** Altura máxima do chão acima da água para a vegetação da beira (u). */
export const ALTURA_TERRA = 0.4;
/** Fundo máximo do raso do junco e da taboa (u). */
export const RASO_JUNCO = 0.24;
/** Fundo do nenúfar (u). */
export const NENUFAR_MIN = 0.1;
export const NENUFAR_MAX = 0.9;
/** Distância mínima do nenúfar à linha d'água (u): ele fica além do junco. */
export const NENUFAR_DA_BEIRA = 0.45;
/** Remanso: rio lento, margem de dentro da curva, perto da beira. */
export const REMANSO_DECLIVE = 0.008;
export const REMANSO_CURVA = 0.3;
export const REMANSO_CORRENTE = 0.75;
/**
 * No remanso o rio é raso e estreito junto à margem de dentro: o nenúfar
 * aceita menos fundo e fica mais perto da beira (medido, semente 42, numa área
 * de 320 × 260 u: com os limites do lago, nenhum ponto de remanso servia).
 */
export const NENUFAR_MIN_REMANSO = 0.04;
export const NENUFAR_DA_BEIRA_REMANSO = 0.2;
/** A partir de quanto a poça da várzea conta como água parada. */
export const POCA_PARADA = 0.5;

const S_BEIRA = 71933;

function rampa(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Água parada para o junco e a taboa: lago ou poça da várzea. */
export function aguaParada(agua: { tipo: string; poca?: number }): boolean {
  return agua.tipo === 'lago' || (agua.poca ?? 0) >= POCA_PARADA;
}

/** Remanso: o rio lento na margem de dentro da curva, rente à beira. */
export function remanso(agua: { tipo: string; declive: number; corrente?: number }, curva: number): boolean {
  return agua.tipo === 'rio' && agua.declive <= REMANSO_DECLIVE && (agua.corrente ?? 1) <= REMANSO_CORRENTE &&
    curva > REMANSO_CURVA;
}

/** As plantas da beira com o ponto dentro do retângulo `[x0, x1) × [z0, z1)`. */
export function plantasDaBeira(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): PlantaBeira[] {
  const out: PlantaBeira[] = [];
  const s = (S_BEIRA + semente) | 0;
  const i0 = Math.floor(x0 / PASSO_BEIRA), i1 = Math.ceil(x1 / PASSO_BEIRA);
  const k0 = Math.floor(z0 / PASSO_BEIRA), k1 = Math.ceil(z1 / PASSO_BEIRA);
  for (let i = i0; i < i1; i++) {
    for (let k = k0; k < k1; k++) {
      const x = (i + 0.15 + 0.7 * hash2(i, k, s)) * PASSO_BEIRA;
      const z = (k + 0.15 + 0.7 * hash2(i, k, s + 1)) * PASSO_BEIRA;
      if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
      const p = plantaNoPonto(x, z, i, k, s, semente, base);
      if (p) out.push(p);
    }
  }
  return out;
}

function plantaNoPonto(
  x: number, z: number, i: number, k: number, s: number, semente: number, base: BaseRelevo,
): PlantaBeira | null {
  const { chao, agua, borda } = aguaEm(x, z, semente, base);
  if (!(borda > -ALCANCE_TERRA)) return null;
  const sorte = hash2(i, k, s + 2);
  const giro = hash2(i, k, s + 3) * Math.PI * 2;
  const tam = hash2(i, k, s + 4);
  // Colônias: taboa (~7 u) e nenúfar (~6 u) em manchas; o junco e a ciperácea
  // em manchas menores (~4 u), que se alternam com o capim.
  const colTaboa = ruidoValor(x / 7, z / 7, s + 5);
  const colNenufar = ruidoValor(x / 6, z / 6, s + 6);
  const colBeira = ruidoValor(x / 4, z / 4, s + 7);
  const mv = margemVivaEm(x, z, semente, base);
  if (mv.nascente > 0.35) return null;
  if (agua && borda > 0) {
    const fundo = agua.nivel - chao;
    if (fundo <= 0.005) return null;
    const parada = aguaParada(agua);
    // Nenúfar: lago, poça funda e remanso; colônia no ruído.
    const noRemanso = !parada && remanso(agua, mv.curva);
    const fundoMin = noRemanso ? NENUFAR_MIN_REMANSO : NENUFAR_MIN;
    if (fundo >= fundoMin && fundo <= NENUFAR_MAX && borda >= (noRemanso ? NENUFAR_DA_BEIRA_REMANSO : NENUFAR_DA_BEIRA) &&
      (parada || noRemanso)) {
      const col = noRemanso ? rampa(0.3, 0.5, colNenufar) : rampa(0.5, 0.68, colNenufar);
      const p = 0.75 * col * rampa(fundoMin, fundoMin + 0.1, fundo);
      if (sorte < p) {
        return { tipo: 'nenufar', x, z, escala: 0.8 + 0.45 * tam, giro, naAgua: true, nivel: agua.nivel };
      }
      return null;
    }
    // Junco e taboa: só no raso PARADO. Mais no banhado e na várzea.
    if (!parada || fundo > RASO_JUNCO) return null;
    const umido = Math.max(mv.banhado, mv.varzea, (agua.poca ?? 0));
    const p = (0.28 + 0.45 * umido) * (1 - 0.6 * rampa(RASO_JUNCO * 0.6, RASO_JUNCO, fundo));
    if (sorte >= p) return null;
    const taboa = colTaboa > 0.52 - 0.12 * umido;
    return { tipo: taboa ? 'taboa' : 'junco', x, z, escala: (taboa ? 0.85 : 0.8) + 0.35 * tam, giro, naAgua: true, nivel: agua.nivel };
  }
  // Terra: a beira baixa, fora do barranco, do cascalho e da lama à vista.
  if (!Number.isFinite(mv.nivel)) return null;
  const altura = chao - mv.nivel;
  if (altura > ALTURA_TERRA || mv.barranco > 0.4 || mv.cascalho > 0.2) return null;
  if (mv.lama >= 0.45 && altura < 0.14) return null;
  const longe = -borda;
  const umido = Math.max(mv.banhado, mv.varzea);
  // Mais perto da água e mais baixo = mais planta; a colônia alterna com o capim.
  const perto = 1 - rampa(0.5, ALCANCE_TERRA, longe);
  const baixo = 1 - rampa(ALTURA_TERRA * 0.5, ALTURA_TERRA, altura);
  const col = rampa(0.28, 0.5, colBeira);
  const p = (0.6 + 0.3 * umido) * perto * baixo * col;
  if (sorte >= p) return null;
  // Junco na várzea e no banhado (e de vez em quando na beira comum); taboa
  // só no chão encharcado do banhado, rente à água.
  const h = hash2(i, k, s + 8);
  if (umido > 0.3 && longe < 0.8 && colTaboa > 0.6 && altura < 0.08) {
    return { tipo: 'taboa', x, z, escala: 0.8 + 0.3 * tam, giro, naAgua: false, nivel: Number.NaN };
  }
  const junco = h < 0.12 + 0.5 * umido;
  return { tipo: junco ? 'junco' : 'ciperacea', x, z, escala: (junco ? 0.75 : 0.8) + 0.4 * tam, giro, naAgua: false, nivel: Number.NaN };
}
