/**
 * VEGETAÇÃO DA BEIRA (N3, núcleo da F3, 2026-12-13; N3b, mesma data) — onde
 * nascem a ciperácea, o junco, a taboa e o nenúfar.
 *
 * A zonação natural, da terra para a água: capim alto (a grama da CB2) e
 * ciperáceas na beira baixa → junco em MOLHOS densos rente à água e no raso
 * (várzea, banhado, beira do lago e a beira mansa do rio), poucas taboas →
 * nenúfar no remanso e no lago, mais fundo → nada no meio da correnteza. É
 * essa faixa de plantas que borra a linha d'água.
 *
 * Regras (todas de `aguaEm` e `margemVivaEm`, puras, por posição de mundo):
 *
 * - **Na água parada** (o lago, os dedos e as poças da várzea, `AguaFixa.poca`):
 *   junco até `RASO_JUNCO` de fundo, em colônias que fecham a área; a taboa só
 *   no miolo das colônias dela (`TABOA_COLONIA`), mais no banhado e na várzea.
 * - **Na beira mansa do rio** (N3b): rio de `declive` ≤ `DECLIVE_JUNCO`, rente
 *   à beira (`corrente` ≤ `CORRENTE_JUNCO`) e raso: junco, sem taboa. No meio
 *   da correnteza (e em todo rio mais rápido), nada na água.
 * - **Nenúfar** de `NENUFAR_MIN` a `NENUFAR_MAX` de fundo e a ≥
 *   `NENUFAR_DA_BEIRA` da linha d'água, no lago, na poça funda e no remanso
 *   (margem de dentro da curva de rio lento).
 * - **Na terra**, até `ALCANCE_TERRA` da beira e no máximo `ALTURA_TERRA`
 *   acima da água, em qualquer rio ou lago: junco rente à água, ciperácea
 *   atrás dele (misturados). Nada no barranco, no banco de cascalho, na lama
 *   com causa à vista nem em volta do olho d'água (ele tem as plantas dele).
 *
 * O ponto do junco e da ciperácea é um MOLHO: `cartoesDaBeira` o abre em
 * 3–6 cartões cruzados (a camada `beira` da grama, `grama_lote`), e os molhos
 * vizinhos (a `PASSO_BEIRA`) se fecham numa touceira contínua. O nenúfar é
 * um cartão PLANO na mesma camada, deitado no nível da água (o shader sobe
 * ele com a cheia). Só a taboa, poucas, continua malha da flora
 * (`sim/beira_malha`).
 *
 * As plantas vêm em colônias (ruído de ~4–7 u), como na natureza, não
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
  /** Escala da touceira (1 = a malha ou o molho padrão). */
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
/** Fundo máximo do raso do junco e da taboa (u). N3b: 0,24 → 0,3 (o molho sai da água). */
export const RASO_JUNCO = 0.3;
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
/**
 * N3b, beira mansa do rio: até este declive o rio é "de pouca correnteza" e
 * a beira dele ganha junco na água. Medido (semente 42, janela do
 * `--lobo 131,190`, pontos de rio a ≤ 0,8 u da beira): ~55% têm declive
 * < 0,005 e ~20% ficam entre 0,005 e 0,015.
 */
export const DECLIVE_JUNCO = 0.015;
/** N3b: fração da correnteza da seção (`corrente`) até onde o junco entra no rio (rente à beira). */
export const CORRENTE_JUNCO = 0.45;
/** N3b: a taboa só no miolo das colônias dela (ruído > isto); poucas, entre os juncos. */
export const TABOA_COLONIA = 0.64;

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

/** N3b: beira mansa do rio (pouca correnteza, rente à margem), onde o junco entra na água. */
export function beiraMansa(agua: { tipo: string; declive: number; corrente?: number }): boolean {
  return agua.tipo === 'rio' && agua.declive <= DECLIVE_JUNCO && (agua.corrente ?? 1) <= CORRENTE_JUNCO;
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
  // em manchas menores (~4 u).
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
    }
    // Junco (e pouca taboa) no raso parado; só junco na beira mansa do rio.
    if (fundo > RASO_JUNCO) return null;
    const mansa = !parada && beiraMansa(agua);
    if (!parada && !mansa) return null;
    const umido = Math.max(mv.banhado, mv.varzea, (agua.poca ?? 0));
    // Molhos densos: na colônia quase todo ponto tem o seu (fecha a área); a
    // colônia do rio é um pouco mais rala que a da água parada.
    const col = mansa ? rampa(0.2, 0.36, colBeira) : rampa(0.08, 0.26, colBeira - 0.12 * umido);
    const p = (0.85 + 0.15 * umido) * col * (1 - 0.5 * rampa(RASO_JUNCO * 0.6, RASO_JUNCO, fundo));
    if (sorte >= p) return null;
    const taboa = !mansa && colTaboa > TABOA_COLONIA - 0.06 * umido && hash2(i, k, s + 8) < 0.45;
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
  const perto = 1 - rampa(0.6, ALCANCE_TERRA, longe);
  const baixo = 1 - rampa(ALTURA_TERRA * 0.5, ALTURA_TERRA, altura);
  const col = rampa(0.05, 0.22, colBeira);
  const p = (0.9 + 0.1 * umido) * perto * baixo * col;
  if (sorte >= p) return null;
  // Junco rente à água (e na várzea e no banhado), ciperácea atrás dele; taboa
  // só no chão encharcado do banhado, rente à água, no miolo da colônia.
  const h = hash2(i, k, s + 8);
  if (umido > 0.3 && longe < 0.8 && colTaboa > TABOA_COLONIA && altura < 0.08 && h < 0.35) {
    return { tipo: 'taboa', x, z, escala: 0.8 + 0.3 * tam, giro, naAgua: false, nivel: Number.NaN };
  }
  const junco = h < 0.25 + 0.45 * (1 - rampa(0.3, 1.1, longe)) + 0.3 * umido;
  return { tipo: junco ? 'junco' : 'ciperacea', x, z, escala: (junco ? 0.85 : 0.8) + 0.35 * tam, giro, naAgua: false, nivel: Number.NaN };
}

/** Tipo do cartão da beira (a coluna do atlas: `grama_textura.texturaBeira`). */
export const CARTAO_JUNCO = 0;
export const CARTAO_CIPERACEA = 1;
/** Nenúfar: cartão plano na água (o shader deita o cartão com tipo ≥ 2); com e sem flor. */
export const CARTAO_NENUFAR = 2;
export const CARTAO_NENUFAR_FLOR = 3;
/** Lado do cartão do nenúfar (u, × escala) e quantos têm flor. */
export const NENUFAR_LADO: readonly [number, number] = [0.8, 1.1];
export const NENUFAR_COM_FLOR = 0.3;
/** Quanto o nenúfar boia acima do nível fixo (a lâmina desenhada fica ~1 cm acima e ondula). */
export const NENUFAR_BOIA = 0.04;

/** Um cartão cruzado de um molho de junco ou ciperácea (a camada `beira` da grama). */
export interface CartaoBeira {
  x: number;
  z: number;
  giro: number;
  largura: number;
  altura: number;
  /** `CARTAO_JUNCO` ou `CARTAO_CIPERACEA`. */
  tipo: number;
  /** Variação de tom por cartão, 0..1. */
  tom: number;
  /** Nenúfar: o nível da água onde ele boia (`NaN` nos que fincam no chão). */
  nivel: number;
}

/** Raio do molho (u, × escala): os molhos vizinhos a `PASSO_BEIRA` se fecham. */
export const MOLHO_RAIO = 0.34;
/** Junco: cartões por molho, largura e altura (u, × escala). */
export const JUNCO_CARTOES: readonly [number, number] = [4, 6];
export const JUNCO_LARGURA: readonly [number, number] = [0.5, 0.66];
export const JUNCO_ALTURA: readonly [number, number] = [1.1, 1.45];
/** Ciperácea: mais baixa e mais larga, as umbelas acima das folhas. */
export const CIPERACEA_CARTOES: readonly [number, number] = [3, 4];
export const CIPERACEA_LARGURA: readonly [number, number] = [0.6, 0.78];
export const CIPERACEA_ALTURA: readonly [number, number] = [0.85, 1.05];

const S_MOLHO = 72011;

/**
 * Abre cada junco e ciperácea em cartões e dá ao nenúfar o seu cartão plano
 * (a taboa é ignorada: é malha da flora). Puro: o sorteio
 * sai da posição da planta, então o molho é o mesmo em qualquer chunk.
 */
export function cartoesDaBeira(plantas: readonly PlantaBeira[]): CartaoBeira[] {
  const out: CartaoBeira[] = [];
  for (const p of plantas) {
    const qx = Math.floor(p.x * 64), qz = Math.floor(p.z * 64);
    if (p.tipo === 'nenufar') {
      const lado = (NENUFAR_LADO[0] + (NENUFAR_LADO[1] - NENUFAR_LADO[0]) * hash2(qx, qz, S_MOLHO + 6)) * p.escala;
      const tom = hash2(qx, qz, S_MOLHO + 5);
      out.push({
        x: p.x, z: p.z, giro: p.giro, largura: lado, altura: 1,
        tipo: hash2(qx, qz, S_MOLHO + 7) < NENUFAR_COM_FLOR ? CARTAO_NENUFAR_FLOR : CARTAO_NENUFAR,
        tom,
        // Um pouco de altura sorteada: dois nenúfares que se tocam não piscam.
        nivel: p.nivel + NENUFAR_BOIA + 0.008 * tom,
      });
      continue;
    }
    if (p.tipo !== 'junco' && p.tipo !== 'ciperacea') continue;
    const junco = p.tipo === 'junco';
    const [n0, n1] = junco ? JUNCO_CARTOES : CIPERACEA_CARTOES;
    const [w0, w1] = junco ? JUNCO_LARGURA : CIPERACEA_LARGURA;
    const [h0, h1] = junco ? JUNCO_ALTURA : CIPERACEA_ALTURA;
    const n = n0 + Math.floor(hash2(qx, qz, S_MOLHO) * (n1 - n0 + 1));
    for (let j = 0; j < n; j++) {
      const a = hash2(qx + j * 31, qz, S_MOLHO + 1) * Math.PI * 2;
      // O primeiro cartão no centro; os outros num anel desencontrado.
      const r = j === 0 ? 0 : MOLHO_RAIO * p.escala * Math.sqrt(0.25 + 0.75 * hash2(qx, qz + j * 17, S_MOLHO + 2));
      const u = hash2(qx + j * 7, qz + j * 13, S_MOLHO + 3);
      const v = hash2(qx - j * 11, qz + j * 5, S_MOLHO + 4);
      // O miolo do molho é mais alto que a borda (a touceira arredonda).
      const miolo = j === 0 ? 1 : 0.85 + 0.15 * (1 - r / (MOLHO_RAIO * p.escala));
      out.push({
        x: p.x + Math.cos(a) * r,
        z: p.z + Math.sin(a) * r,
        giro: p.giro + a + j * 1.1,
        largura: (w0 + (w1 - w0) * u) * p.escala,
        altura: (h0 + (h1 - h0) * v) * p.escala * miolo,
        tipo: junco ? CARTAO_JUNCO : CARTAO_CIPERACEA,
        tom: hash2(qx + j, qz - j, S_MOLHO + 5),
        nivel: Number.NaN,
      });
    }
  }
  return out;
}
