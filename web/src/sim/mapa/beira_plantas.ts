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
 *   acima da água, em qualquer rio ou lago: junco só na borda (B5,
 *   `JUNCO_TERRA`: ele precisa de água), ciperácea atrás dele. Nada no barranco, no banco de cascalho, na lama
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
import { elevacao, ruidoBordaH, ruidoBordaU, umidade } from './campo';

/**
 * R6 (resto da F3 e beira de mata, 2026-12-13): três tipos novos, todos
 * cartões da camada `beira` (nenhuma malha nova):
 *
 * - **agrião**: tapete plano de folhinhas redondas na água rasa que CORRE
 *   (riacho e rio de declive médio, rente à margem) e em volta do olho d'água;
 *   boia no nível como o nenúfar. Nada no meio da correnteza.
 * - **folhas**: folhas caídas boiando rente à beira do rio e da água parada
 *   onde a mata chega na água (`mataEm`), rareando no campo.
 * - **arbusto**: a faixa de arbustos ao longo do rio em CAMPO ABERTO (mata
 *   ciliar baixa: o rio se vê de longe pela linha de moitas), de 0,9 a
 *   `ALCANCE_ARBUSTO` u da água, em moitas que se fecham e abrem (colônias),
 *   fora do barranco, do cascalho, da descida de lama e da serra.
 */
export type TipoPlantaBeira = 'ciperacea' | 'junco' | 'taboa' | 'nenufar' | 'agriao' | 'folhas' | 'arbusto';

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
  /**
   * B3 (lote L2): o que boia (nenúfar, agrião, folhas) — raio livre da vaga
   * (u): até onde o desenho pode ir sem encostar no vizinho que boia.
   */
  raio?: number;
  /**
   * B2 e R6b (lote L2): o que boia — inclinação do nível da água no ponto
   * (dy/dx, dy/dz): o cartão deita na superfície, não na horizontal.
   */
  inclina?: readonly [number, number];
}

/** Grade dos candidatos (u). */
export const PASSO_BEIRA = 0.7;
/** Até onde a vegetação da beira entra na terra (u da linha d'água). */
export const ALCANCE_TERRA = 1.6;
/** Altura máxima do chão acima da água para a vegetação da beira (u). */
export const ALTURA_TERRA = 0.4;
/**
 * B5 (lote L3): junco (e taboa) na terra só até aqui da linha d'água (u) e
 * no máximo `JUNCO_TERRA_ALTURA` acima do nível — a borda encharcada. O
 * molho da terra abre num raio menor (`MOLHO_RAIO_JUNCO_TERRA`): nenhum
 * cartão passa de ~0,7 u da água.
 */
export const JUNCO_TERRA = 0.35;
export const JUNCO_TERRA_ALTURA = 0.12;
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

/** R6, agrião: fundo máximo (u) e faixa de declive da água que corre. */
export const AGRIAO_FUNDO = 0.18;
export const AGRIAO_DECLIVE_MIN = 0.006;
/** R6: fração da correnteza da seção até onde o agrião entra (rente à beira). */
export const AGRIAO_CORRENTE = 0.5;
/** R6, folhas boiando: até onde da linha d'água (u) e quanta correnteza aceitam. */
export const FOLHAS_DA_BEIRA = 1.3;
export const FOLHAS_CORRENTE = 0.6;
/** R6: a partir de quanta mata (`mataEm`) a beira é "de mata" (folhas na água). */
export const MATA_FOLHAS = 0.3;
/** R6: até quanta mata a beira é "campo aberto" (faixa de arbustos). */
export const MATA_CAMPO = 0.35;
/** R6, arbustos: faixa da terra (u da linha d'água) e altura máxima acima da água. */
export const ARBUSTO_DE = 0.7;
export const ALCANCE_ARBUSTO = 3.4;
export const ARBUSTO_ALTURA = 1.6;
/** Até onde da água os candidatos são lidos (a faixa mais larga, a dos arbustos). */
const ALCANCE_CANDIDATO = Math.max(ALCANCE_TERRA, ALCANCE_ARBUSTO);

const S_BEIRA = 71933;

/**
 * B3 (lote L2, 2026-12-13): o que boia não se cobre. As plantas que boiam
 * (nenúfar, agrião, folhas) só nascem na VAGA: a grade de candidatos é
 * agrupada em quadras de `VAGA_CELULAS` × `VAGA_CELULAS` células e uma só
 * célula de cada quadra (sorteada) pode ter planta que boia. O raio livre da
 * vaga é a metade da distância ao ponto da vaga vizinha mais próxima (as 8
 * quadras em volta) × `BOIA_FOLGA`: como r1 + r2 ≤ d para qualquer par, dois
 * cartões que boiam nunca se sobrepõem. A conta usa só as posições sorteadas
 * (não pergunta ao vizinho se ele boia), então sai igual em qualquer chunk.
 * Quadra a duas de distância fica a ≥ 1,61 u, mais que 2 × `BOIA_RAIO_MAX`.
 */
export const VAGA_CELULAS = 2;
/** Fração da meia-distância ao vizinho que o desenho pode ocupar (a folga entre os dois). */
export const BOIA_FOLGA = 0.94;
/** Raio máximo do que boia (u) e o mínimo abaixo do qual a vaga fica vazia. */
export const BOIA_RAIO_MAX = 0.75;
export const BOIA_RAIO_MIN = 0.22;
/** Raio mínimo (u) das amostras do nível para a inclinação do que boia. */
export const BOIA_PASSO_NIVEL = 0.3;
/** Inclinação máxima do cartão que boia (dy/dx): corredeira e confluência não viram parede. */
export const BOIA_INCLINA_MAX = 0.15;

/** Posição sorteada do candidato da célula `(i, k)`. */
function pontoDaCelula(i: number, k: number, s: number): [number, number] {
  return [(i + 0.15 + 0.7 * hash2(i, k, s)) * PASSO_BEIRA, (k + 0.15 + 0.7 * hash2(i, k, s + 1)) * PASSO_BEIRA];
}

/** A célula da vaga da quadra `(qi, qk)`. */
function celulaDaVaga(qi: number, qk: number, s: number): [number, number] {
  const n = VAGA_CELULAS * VAGA_CELULAS;
  const j = Math.min(n - 1, Math.floor(hash2(qi, qk, s + 20) * n));
  return [qi * VAGA_CELULAS + (j % VAGA_CELULAS), qk * VAGA_CELULAS + Math.floor(j / VAGA_CELULAS)];
}

/**
 * B3: raio livre (u) da planta que boia na célula `(i, k)` da grade de
 * `PASSO_BEIRA`, ou 0 se a célula não é a vaga da quadra dela. `s` é a
 * semente da beira (`S_BEIRA + semente`).
 */
export function raioDaVaga(i: number, k: number, s: number): number {
  const qi = Math.floor(i / VAGA_CELULAS), qk = Math.floor(k / VAGA_CELULAS);
  const [vi, vk] = celulaDaVaga(qi, qk, s);
  if (vi !== i || vk !== k) return 0;
  const [x, z] = pontoDaCelula(i, k, s);
  let d2 = Infinity;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      if (a === 0 && b === 0) continue;
      const [ni, nk] = celulaDaVaga(qi + a, qk + b, s);
      const [nx, nz] = pontoDaCelula(ni, nk, s);
      d2 = Math.min(d2, (nx - x) * (nx - x) + (nz - z) * (nz - z));
    }
  }
  return Math.min(BOIA_RAIO_MAX, 0.5 * Math.sqrt(d2) * BOIA_FOLGA);
}

/**
 * B2/R6b: inclinação do nível da água em `(x, z)` (dy/dx, dy/dz): o plano
 * pelo centro que melhor passa (mínimos quadrados) pelo nível de `aguaEm` em
 * 8 pontos a `raio` u em volta — a escala do próprio cartão; os pontos secos
 * ficam de fora. No lago dá 0; no rio, o declive no sentido da correnteza — é
 * o nível que a lâmina desenha (`margem_chunk.laminaDoCampo`).
 */
export function inclinacaoDoNivel(
  x: number, z: number, nivel: number, semente: number, base: BaseRelevo, raio = BOIA_PASSO_NIVEL,
): [number, number] {
  let sxx = 0, sxz = 0, szz = 0, sxy = 0, szy = 0;
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2;
    const dx = Math.cos(a) * raio, dz = Math.sin(a) * raio;
    const n = aguaEm(x + dx, z + dz, semente, base).agua?.nivel;
    if (n === undefined || !Number.isFinite(n)) continue;
    const dy = n - nivel;
    sxx += dx * dx; sxz += dx * dz; szz += dz * dz; sxy += dx * dy; szy += dz * dy;
  }
  const det = sxx * szz - sxz * sxz;
  // Poucos pontos com água (ou todos numa linha): só o eixo que dá para ler.
  let gx = 0, gz = 0;
  if (det > 1e-6 * raio * raio * raio * raio) {
    gx = (sxy * szz - szy * sxz) / det;
    gz = (szy * sxx - sxy * sxz) / det;
  } else if (sxx + szz > 0) {
    const g = (sxy + szy) / (sxx + szz);
    gx = g * (sxx > 0 ? 1 : 0);
    gz = g * (szz > 0 ? 1 : 0);
  }
  const m = Math.hypot(gx, gz);
  if (m > BOIA_INCLINA_MAX) {
    gx *= BOIA_INCLINA_MAX / m;
    gz *= BOIA_INCLINA_MAX / m;
  }
  return [gx, gz];
}

function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * R6: quanto o ponto é de MATA pelo clima, 0..1 — o peso da floresta de
 * `campo.pesosBioma` sem a margem (que cobre toda beira): a umidade e a
 * altitude com o ruído de borda, sem a serra. A beira de um rio que corta a
 * floresta dá ~1; a de um rio no campo, ~0.
 */
export function mataEm(x: number, z: number, semente: number): number {
  return climaEm(x, z, semente).mata;
}

/** Mata e serra (0..1) do ponto, como em `pesosBioma` (sem a água). */
function climaEm(x: number, z: number, semente: number): { mata: number; serra: number } {
  const h = elevacao(x, z, semente);
  const bordaH = h + ruidoBordaH(x, z, semente);
  const bordaU = umidade(x, z, h, semente) + ruidoBordaU(x, z, semente);
  const serra = smooth(0.48, 0.64, bordaH);
  return { mata: (1 - serra) * smooth(0.54, 0.68, bordaU) * smooth(0.7, 0.52, bordaH), serra };
}

/**
 * O clima numa grade de 2 u (o ruído de borda tem ~2,6 u): os pontos da
 * mesma célula dividem a conta. A célula é de mundo, então o valor é o
 * mesmo em qualquer chunk.
 */
const PASSO_CLIMA = 2;
function climaNaGrade(memo: Map<number, { mata: number; serra: number }>, x: number, z: number, semente: number) {
  const gi = Math.floor(x / PASSO_CLIMA), gk = Math.floor(z / PASSO_CLIMA);
  const chave = gi * 1048576 + gk;
  let c = memo.get(chave);
  if (!c) {
    c = climaEm((gi + 0.5) * PASSO_CLIMA, (gk + 0.5) * PASSO_CLIMA, semente);
    memo.set(chave, c);
  }
  return c;
}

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
  const clima = new Map<number, { mata: number; serra: number }>();
  for (let i = i0; i < i1; i++) {
    for (let k = k0; k < k1; k++) {
      const [x, z] = pontoDaCelula(i, k, s);
      if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
      const p = plantaNoPonto(x, z, i, k, s, semente, base, clima);
      if (p) out.push(p);
    }
  }
  return out;
}

function plantaNoPonto(
  x: number, z: number, i: number, k: number, s: number, semente: number, base: BaseRelevo,
  clima: Map<number, { mata: number; serra: number }>,
): PlantaBeira | null {
  const { chao, agua, borda } = aguaEm(x, z, semente, base);
  if (!(borda > -ALCANCE_CANDIDATO)) return null;
  const sorte = hash2(i, k, s + 2);
  const giro = hash2(i, k, s + 3) * Math.PI * 2;
  const tam = hash2(i, k, s + 4);
  // Colônias: taboa (~7 u) e nenúfar (~6 u) em manchas; o junco e a ciperácea
  // em manchas menores (~4 u).
  const colTaboa = ruidoValor(x / 7, z / 7, s + 5);
  const colNenufar = ruidoValor(x / 6, z / 6, s + 6);
  const colBeira = ruidoValor(x / 4, z / 4, s + 7);
  const mv = margemVivaEm(x, z, semente, base);
  // B3: o que boia só nasce na vaga da quadra (raio livre > 0). A vaga leva a
  // chance da quadra inteira, 1 − (1 − p)⁴ (a colônia ocupa a mesma área); a
  // célula fora da vaga que teria planta que boia fica vazia (água aberta).
  let raioVaga = -1;
  const vaga = (): number => (raioVaga < 0 ? (raioVaga = raioDaVaga(i, k, s)) : raioVaga);
  const tenta = (u: number, p: number): 'boia' | 'vazio' | 'segue' => {
    const q = Math.min(1, Math.max(0, p));
    if (vaga() > 0) return u < 1 - Math.pow(1 - q, VAGA_CELULAS * VAGA_CELULAS) ? 'boia' : 'segue';
    return u < q ? 'vazio' : 'segue';
  };
  const boia = (tipo: TipoPlantaBeira, escala: number, nivel: number): PlantaBeira | null => {
    const raio = vaga();
    if (raio < BOIA_RAIO_MIN) return null;
    return { tipo, x, z, escala, giro, naAgua: true, nivel, raio, inclina: inclinacaoDoNivel(x, z, nivel, semente, base, Math.max(BOIA_PASSO_NIVEL, raio * 0.8)) };
  };
  // R6: o olho d'água ganha agrião no raso em volta (a água que brota corre
  // limpa); a terra dele tem as plantas dele (A8b).
  if (mv.nascente > 0.35) {
    if (!agua || borda <= 0) return null;
    const fundo = agua.nivel - chao;
    if (fundo <= 0.005 || fundo > AGRIAO_FUNDO) return null;
    if (tenta(sorte, 0.7 * rampa(0.3, 0.5, ruidoValor(x / 3, z / 3, s + 9))) !== 'boia') return null;
    return boia('agriao', 0.8 + 0.4 * tam, agua.nivel);
  }
  if (agua && borda > 0) {
    const fundo = agua.nivel - chao;
    if (fundo <= 0.005) return null;
    // R6: o que sobra da água rente à beira de mata: folhas boiando.
    const folhas = (): PlantaBeira | null => {
      if (borda > FOLHAS_DA_BEIRA || (agua.corrente ?? 1) > FOLHAS_CORRENTE) return null;
      const mata = climaNaGrade(clima, x, z, semente).mata;
      if (mata < MATA_FOLHAS) return null;
      const p = 0.55 * rampa(MATA_FOLHAS, 0.75, mata) * rampa(0.3, 0.55, ruidoValor(x / 3.5, z / 3.5, s + 10)) *
        (1 - rampa(FOLHAS_DA_BEIRA * 0.6, FOLHAS_DA_BEIRA, borda));
      if (tenta(hash2(i, k, s + 11), p) !== 'boia') return null;
      return boia('folhas', 0.75 + 0.5 * tam, agua.nivel);
    };
    const parada = aguaParada(agua);
    // Nenúfar: lago, poça funda e remanso; colônia no ruído.
    const noRemanso = !parada && remanso(agua, mv.curva);
    const fundoMin = noRemanso ? NENUFAR_MIN_REMANSO : NENUFAR_MIN;
    if (fundo >= fundoMin && fundo <= NENUFAR_MAX && borda >= (noRemanso ? NENUFAR_DA_BEIRA_REMANSO : NENUFAR_DA_BEIRA) &&
      (parada || noRemanso)) {
      const col = noRemanso ? rampa(0.3, 0.5, colNenufar) : rampa(0.5, 0.68, colNenufar);
      const p = 0.75 * col * rampa(fundoMin, fundoMin + 0.1, fundo);
      const t = tenta(sorte, p);
      if (t === 'boia') return boia('nenufar', 0.8 + 0.45 * tam, agua.nivel);
      if (t === 'vazio') return null;
    }
    // R6: agrião na água rasa que corre (riacho, rio de declive médio), rente
    // à beira, em colônias; mistura com o junco na beira mansa.
    if (!parada && agua.tipo === 'rio' && fundo <= AGRIAO_FUNDO && agua.declive >= AGRIAO_DECLIVE_MIN &&
      (agua.corrente ?? 1) <= AGRIAO_CORRENTE && (agua.turvo ?? 0) < 0.3) {
      const col = rampa(0.42, 0.6, ruidoValor(x / 3, z / 3, s + 9));
      const p = 0.8 * col * (1 - rampa(AGRIAO_CORRENTE * 0.6, AGRIAO_CORRENTE, agua.corrente ?? 1));
      const t = tenta(hash2(i, k, s + 12), p);
      if (t === 'boia') return boia('agriao', 0.8 + 0.4 * tam, agua.nivel);
      if (t === 'vazio') return null;
    }
    // Junco (e pouca taboa) no raso parado; só junco na beira mansa do rio.
    if (fundo > RASO_JUNCO) return folhas();
    const mansa = !parada && beiraMansa(agua);
    if (!parada && !mansa) return folhas();
    const umido = Math.max(mv.banhado, mv.varzea, (agua.poca ?? 0));
    // Molhos densos: na colônia quase todo ponto tem o seu (fecha a área); a
    // colônia do rio é um pouco mais rala que a da água parada.
    const col = mansa ? rampa(0.2, 0.36, colBeira) : rampa(0.08, 0.26, colBeira - 0.12 * umido);
    const p = (0.85 + 0.15 * umido) * col * (1 - 0.5 * rampa(RASO_JUNCO * 0.6, RASO_JUNCO, fundo));
    if (sorte >= p) return folhas();
    const taboa = !mansa && colTaboa > TABOA_COLONIA - 0.06 * umido && hash2(i, k, s + 8) < 0.45;
    return { tipo: taboa ? 'taboa' : 'junco', x, z, escala: (taboa ? 0.85 : 0.8) + 0.35 * tam, giro, naAgua: true, nivel: agua.nivel };
  }
  // Terra: a beira baixa, fora do barranco, do cascalho e da lama à vista.
  if (!Number.isFinite(mv.nivel)) return null;
  const altura = chao - mv.nivel;
  const longe = -borda;
  if (mv.lama >= 0.45 && altura < 0.14) return null;
  // R6: atrás da faixa baixa (ou no alto do barranco), a linha de arbustos
  // do rio no campo aberto.
  const arbusto = (): PlantaBeira | null => {
    if (longe < ARBUSTO_DE || altura > ARBUSTO_ALTURA || mv.cascalho > 0.2 || mv.banhado > 0.3) return null;
    if (mv.barranco > 0.4 && longe < 1.4) return null;
    const c = climaNaGrade(clima, x, z, semente);
    if (c.mata > MATA_CAMPO || c.serra > 0.5) return null;
    const campo = (1 - rampa(0.1, MATA_CAMPO, c.mata)) * (1 - rampa(0.2, 0.5, c.serra));
    // Moitas que se fecham e abrem ao longo do rio (colônia de ~5 u), mais
    // densas no meio da faixa.
    const col = rampa(0.26, 0.42, ruidoValor(x / 5, z / 5, s + 13));
    const faixa = rampa(ARBUSTO_DE, 1.5, longe) * (1 - rampa(ALCANCE_ARBUSTO - 1, ALCANCE_ARBUSTO, longe));
    const p = 0.9 * campo * col * faixa;
    if (hash2(i, k, s + 14) >= p) return null;
    return { tipo: 'arbusto', x, z, escala: 0.8 + 0.45 * tam, giro, naAgua: false, nivel: Number.NaN };
  };
  if (longe > ALCANCE_TERRA || altura > ALTURA_TERRA || mv.barranco > 0.4 || mv.cascalho > 0.2) return arbusto();
  const umido = Math.max(mv.banhado, mv.varzea);
  // Mais perto da água e mais baixo = mais planta; a colônia alterna com o capim.
  const perto = 1 - rampa(0.6, ALCANCE_TERRA, longe);
  const baixo = 1 - rampa(ALTURA_TERRA * 0.5, ALTURA_TERRA, altura);
  const col = rampa(0.05, 0.22, colBeira);
  const p = (0.9 + 0.1 * umido) * perto * baixo * col;
  if (sorte >= p) return arbusto();
  // Junco rente à água (e na várzea e no banhado), ciperácea atrás dele; taboa
  // só no chão encharcado do banhado, rente à água, no miolo da colônia.
  // B5 (lote L3): o junco e a taboa precisam de água — na terra só na
  // borda, rente à linha d'água e quase no nível dela; atrás, a ciperácea.
  const h = hash2(i, k, s + 8);
  const naBorda = longe <= JUNCO_TERRA && altura <= JUNCO_TERRA_ALTURA;
  if (naBorda && umido > 0.3 && colTaboa > TABOA_COLONIA && altura < 0.08 && h < 0.35) {
    return { tipo: 'taboa', x, z, escala: 0.8 + 0.3 * tam, giro, naAgua: false, nivel: Number.NaN };
  }
  const junco = naBorda && h < 0.55 + 0.45 * umido;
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
/**
 * R6: agrião (tapete plano que boia), folhas caídas (planas, boiando) e os
 * arbustos da beira do campo (cartão cruzado em pé; um com flores miúdas).
 * Planos: tipos 2 a 5 (`cartaoPlano`); em pé: 0, 1, 6 e 7.
 */
export const CARTAO_AGRIAO = 4;
export const CARTAO_FOLHAS = 5;
export const CARTAO_ARBUSTO = 6;
export const CARTAO_ARBUSTO_FLOR = 7;
/** O cartão deita no nível da água (nenúfar, agrião, folhas)? */
export function cartaoPlano(tipo: number): boolean {
  return tipo >= CARTAO_NENUFAR && tipo <= CARTAO_FOLHAS;
}
/** Lado do tapete de agrião e da mancha de folhas (u, × escala). */
export const AGRIAO_LADO: readonly [number, number] = [0.6, 0.9];
export const FOLHAS_LADO: readonly [number, number] = [0.5, 0.8];
/** Arbusto: cartões por moita, largura e altura (u, × escala); a fração com flor. */
export const ARBUSTO_CARTOES: readonly [number, number] = [5, 7];
/** R6b: painéis menores (eram 1,15–1,55 com 1–2 por moita), juntos fecham a mesma moita. */
export const ARBUSTO_LARGURA: readonly [number, number] = [0.8, 1.1];
/** R6b: o centro de cada painel fora do miolo, a esta distância (u, × escala). */
export const ARBUSTO_ANEL: readonly [number, number] = [0.22, 0.48];
/** Passa do capim alto da beira (×2,2 rente à água, CB2) e cabe na esfera do balde (1,8 u). */
export const ARBUSTO_ALTURA_CARTAO: readonly [number, number] = [1.0, 1.4];
export const ARBUSTO_COM_FLOR = 0.3;
/** Lado da copa deitada do arbusto (× a largura do cartão do miolo). */
export const ARBUSTO_COPA = 0.85;
/**
 * B3: até onde o desenho de cada cartão plano vai do centro, em frações do
 * lado (`grama_textura.texturaBeira`): as folhas do nenúfar e o tapete do
 * agrião param na borda do quadrado (~0,5); as folhas caídas passam um pouco
 * na diagonal.
 */
export const ALCANCE_DESENHO = { nenufar: 0.5, agriao: 0.53, folhas: 0.56 } as const;
/** Altura do agrião e das folhas acima do nível (abaixo do nenúfar, que cobre se encostar). */
export const AGRIAO_BOIA = 0.035;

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
  /**
   * R6: copa do arbusto — o cartão deita a esta altura (u) acima do chão,
   * com o desenho do arbusto visto de cima (a câmera alta vê a moita pelo
   * topo; os cartões em pé sozinhos liam como um X fino).
   */
  tampa?: number;
  /** B2/R6b: o cartão que boia deita na superfície (dy/dx, dy/dz do nível; `grama_lote` inclina a matriz). */
  inclina?: readonly [number, number];
  /**
   * B8 (lote L3): tombo do cartão em pé (rad, em volta do eixo x local: o
   * topo vai para a frente ou para trás do plano; `grama_lote.compor`).
   */
  tombo?: number;
  /**
   * B8: junco — a instância são DOIS cartões soltos, não o par em X: o
   * segundo quadrado sai `PAR_AFASTA` × a largura à frente do primeiro (e
   * `PAR_DESLIZA` de lado), girado deste ângulo (rad) em relação a ele.
   * O shader (`grama_view`, coluna 0) faz a mesma conta de `quadrosDoJunco`.
   */
  par?: number;
}

/** Raio do molho (u, × escala): os molhos vizinhos a `PASSO_BEIRA` se fecham. */
export const MOLHO_RAIO = 0.34;
/**
 * B4: raio do molho do junco (u, × escala): os cartões ficam a 60–100% dele,
 * um por setor, e os molhos vizinhos (a `PASSO_BEIRA`) se sobrepõem.
 */
export const MOLHO_RAIO_JUNCO = 0.5;
/** B5 (lote L3): o molho de junco na terra (só na borda) abre neste raio (u, × escala). */
export const MOLHO_RAIO_JUNCO_TERRA = 0.28;
/** Junco: cartões por molho, largura e altura (u, × escala). */
export const JUNCO_CARTOES: readonly [number, number] = [4, 6];
/** B8 (lote L3): cartões mais estreitos (eram 0,5–0,66), cada instância com dois (`par`). */
export const JUNCO_LARGURA: readonly [number, number] = [0.4, 0.54];
/**
 * B8: o segundo cartão da instância de junco — afastado à frente do
 * primeiro (× a largura) e deslizado de lado, girado ±`JUNCO_PAR` rad. Com
 * `PAR_AFASTA` > 0,5 · sen(máx do giro) os dois nunca se cruzam.
 */
export const PAR_AFASTA = 0.45;
export const PAR_DESLIZA = 0.2;
export const JUNCO_PAR: readonly [number, number] = [0.15, 0.95];
/** B8: tombo do cartão de junco (rad, sinal sorteado): 3–15° para a frente ou para trás. */
export const JUNCO_TOMBO: readonly [number, number] = [0.05, 0.26];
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
      // B3: o desenho (raio ≈ metade do lado) cabe no raio livre da vaga.
      const lado = Math.min(
        (NENUFAR_LADO[0] + (NENUFAR_LADO[1] - NENUFAR_LADO[0]) * hash2(qx, qz, S_MOLHO + 6)) * p.escala,
        (p.raio ?? Infinity) / ALCANCE_DESENHO.nenufar,
      );
      const tom = hash2(qx, qz, S_MOLHO + 5);
      out.push({
        x: p.x, z: p.z, giro: p.giro, largura: lado, altura: 1,
        tipo: hash2(qx, qz, S_MOLHO + 7) < NENUFAR_COM_FLOR ? CARTAO_NENUFAR_FLOR : CARTAO_NENUFAR,
        tom,
        // Um pouco de altura sorteada: dois nenúfares que se tocam não piscam.
        nivel: p.nivel + NENUFAR_BOIA + 0.008 * tom,
        inclina: p.inclina,
      });
      continue;
    }
    if (p.tipo === 'agriao' || p.tipo === 'folhas') {
      // Um tapete (ou mancha de folhas) por ponto.
      const agriao = p.tipo === 'agriao';
      const [l0, l1] = agriao ? AGRIAO_LADO : FOLHAS_LADO;
      // B7 (lote L3): um tapete só — o segundo, a 0,18 u, colava os
      // raminhos de um nos do outro. O contorno já é solto (raminhos).
      const n = 1;
      const alcance = agriao ? ALCANCE_DESENHO.agriao : ALCANCE_DESENHO.folhas;
      const partes: { r: number; a: number; lado: number }[] = [];
      let ocupa = 0;
      for (let j = 0; j < n; j++) {
        const a = hash2(qx + j * 29, qz, S_MOLHO + 8) * Math.PI * 2;
        const r = j === 0 ? 0 : 0.18 * p.escala;
        const lado = (l0 + (l1 - l0) * hash2(qx, qz + j * 3, S_MOLHO + 6)) * p.escala * (j === 0 ? 1 : 0.7);
        partes.push({ r, a, lado });
        ocupa = Math.max(ocupa, r + alcance * lado);
      }
      // B3: o tapete inteiro (os dois cartões) cabe no raio livre da vaga.
      const k = p.raio !== undefined && ocupa > p.raio ? p.raio / ocupa : 1;
      const [gx, gz] = p.inclina ?? [0, 0];
      for (let j = 0; j < n; j++) {
        const { r, a, lado } = partes[j];
        const tom = hash2(qx + j, qz, S_MOLHO + 5);
        const dx = Math.cos(a) * r * k, dz = Math.sin(a) * r * k;
        out.push({
          x: p.x + dx,
          z: p.z + dz,
          giro: p.giro + j * 2.1,
          largura: lado * k,
          altura: 1,
          tipo: agriao ? CARTAO_AGRIAO : CARTAO_FOLHAS,
          tom,
          // O segundo tapete segue o nível onde está (o rio desce).
          nivel: p.nivel + gx * dx + gz * dz + AGRIAO_BOIA + 0.006 * tom + 0.002 * j,
          inclina: p.inclina,
        });
      }
      continue;
    }
    if (p.tipo === 'arbusto') {
      const n = ARBUSTO_CARTOES[0] + Math.floor(hash2(qx, qz, S_MOLHO + 9) * (ARBUSTO_CARTOES[1] - ARBUSTO_CARTOES[0] + 1));
      const flor = hash2(qx, qz, S_MOLHO + 10) < ARBUSTO_COM_FLOR;
      const primeiro = out.length;
      // R6b: muitos painéis vazados, cada um com o seu CENTRO deslocado num
      // anel (um por setor, como o molho do junco) e o seu giro: a moita tem
      // volume de qualquer ângulo, não um X. O miolo é o mais alto.
      const a0 = hash2(qx, qz, S_MOLHO + 11) * Math.PI * 2;
      for (let j = 0; j < n; j++) {
        const a = a0 + (j / n) * Math.PI * 2 + (hash2(qx + j * 23, qz, S_MOLHO + 11) - 0.5) * (Math.PI / n);
        const r = (j === 0 ? 0.06 : ARBUSTO_ANEL[0] + (ARBUSTO_ANEL[1] - ARBUSTO_ANEL[0]) * hash2(qx, qz + j * 19, S_MOLHO + 14)) * p.escala;
        out.push({
          x: p.x + Math.cos(a) * r,
          z: p.z + Math.sin(a) * r,
          giro: p.giro + hash2(qx + j * 5, qz - j, S_MOLHO + 15) * Math.PI,
          largura: (ARBUSTO_LARGURA[0] + (ARBUSTO_LARGURA[1] - ARBUSTO_LARGURA[0]) * hash2(qx + j, qz, S_MOLHO + 12)) * p.escala,
          altura: (ARBUSTO_ALTURA_CARTAO[0] + (ARBUSTO_ALTURA_CARTAO[1] - ARBUSTO_ALTURA_CARTAO[0]) *
            hash2(qx, qz + j, S_MOLHO + 13)) * p.escala * (j === 0 ? 1 : 0.7 + 0.2 * hash2(qx - j, qz, S_MOLHO + 16)),
          tipo: flor ? CARTAO_ARBUSTO_FLOR : CARTAO_ARBUSTO,
          tom: hash2(qx - j, qz + j, S_MOLHO + 5),
          nivel: Number.NaN,
        });
      }
      // As copas deitadas (a câmera alta vê a moita pelo topo): a do miolo a
      // ~70% da altura e uma segunda, deslocada e mais baixa, a ~50%.
      const m = out[primeiro];
      out.push({ ...m, giro: m.giro + 0.7, largura: m.largura * ARBUSTO_COPA, altura: 1, tampa: m.altura * 0.7 });
      const b = out[primeiro + 1 + Math.floor(hash2(qx, qz, S_MOLHO + 17) * (n - 1))];
      out.push({ ...b, giro: b.giro + 1.9, largura: b.largura * ARBUSTO_COPA, altura: 1, tampa: m.altura * 0.5 });
      continue;
    }
    if (p.tipo !== 'junco' && p.tipo !== 'ciperacea') continue;
    const junco = p.tipo === 'junco';
    const [n0, n1] = junco ? JUNCO_CARTOES : CIPERACEA_CARTOES;
    const [w0, w1] = junco ? JUNCO_LARGURA : CIPERACEA_LARGURA;
    const [h0, h1] = junco ? JUNCO_ALTURA : CIPERACEA_ALTURA;
    const n = n0 + Math.floor(hash2(qx, qz, S_MOLHO) * (n1 - n0 + 1));
    // B4 (lote L2): no junco os cartões se espalham num anel largo, cada um no
    // seu setor (ângulos repartidos, não sorteados soltos): os indivíduos do
    // molho ficam espaçados e o juncal fecha pela sobreposição dos molhos
    // vizinhos, como na grama. A ciperácea continua touceira fechada.
    // B5: o molho da terra (na borda) abre menos — não invade a terra firme.
    const raio = (junco ? (p.naAgua ? MOLHO_RAIO_JUNCO : MOLHO_RAIO_JUNCO_TERRA) : MOLHO_RAIO) * p.escala;
    const a0 = hash2(qx, qz, S_MOLHO + 1) * Math.PI * 2;
    for (let j = 0; j < n; j++) {
      const a = junco
        ? a0 + ((j - 1) / Math.max(1, n - 1)) * Math.PI * 2 + (hash2(qx + j * 31, qz, S_MOLHO + 1) - 0.5) * (Math.PI / n)
        : hash2(qx + j * 31, qz, S_MOLHO + 1) * Math.PI * 2;
      // O primeiro cartão no centro; os outros num anel desencontrado.
      const h = hash2(qx, qz + j * 17, S_MOLHO + 2);
      const r = j === 0 ? 0 : raio * (junco ? 0.6 + 0.4 * h : Math.sqrt(0.25 + 0.75 * h));
      const u = hash2(qx + j * 7, qz + j * 13, S_MOLHO + 3);
      const v = hash2(qx - j * 11, qz + j * 5, S_MOLHO + 4);
      // O miolo do molho é mais alto que a borda (a touceira arredonda).
      const miolo = j === 0 ? 1 : 0.85 + 0.15 * (1 - r / raio);
      const c: CartaoBeira = {
        x: p.x + Math.cos(a) * r,
        z: p.z + Math.sin(a) * r,
        giro: p.giro + a + j * 1.1,
        largura: (w0 + (w1 - w0) * u) * p.escala,
        altura: (h0 + (h1 - h0) * v) * p.escala * miolo,
        tipo: junco ? CARTAO_JUNCO : CARTAO_CIPERACEA,
        tom: hash2(qx + j, qz - j, S_MOLHO + 5),
        nivel: Number.NaN,
      };
      if (junco) {
        // B8 (lote L3): giro sorteado solto (antes preso ao setor do anel),
        // tombo para a frente ou para trás e o segundo cartão solto (`par`):
        // nenhum X marcado, e de qualquer ângulo os cartões variam.
        const sorte = (k: number): number => hash2(qx + j * 37, qz - j * 41, S_MOLHO + 20 + k);
        c.giro = sorte(0) * Math.PI * 2;
        c.tombo = (sorte(1) < 0.5 ? -1 : 1) * (JUNCO_TOMBO[0] + (JUNCO_TOMBO[1] - JUNCO_TOMBO[0]) * sorte(2));
        c.par = (sorte(3) < 0.5 ? -1 : 1) * (JUNCO_PAR[0] + (JUNCO_PAR[1] - JUNCO_PAR[0]) * sorte(4));
      }
      out.push(c);
    }
  }
  return out;
}

/**
 * B8 (lote L3): a base de cada quadrado de um cartão em pé, em xz de mundo
 * (sem o tombo, que gira os dois juntos): `[a0, a1]` o quadrado em x local e
 * `[b0, b1]` o outro — o z local no par em X (ciperácea, arbusto) ou, no
 * junco com `par`, o segundo cartão solto. É a conta do shader da beira.
 */
export function quadrosDoJunco(c: CartaoBeira): [number, number][][] {
  const cs = Math.cos(c.giro), sn = Math.sin(c.giro);
  // Local (lx, lz) × largura → mundo: x local vai para (cos, −sen), z local para (sen, cos).
  const mundo = (lx: number, lz: number): [number, number] => [
    c.x + c.largura * (lx * cs + lz * sn),
    c.z + c.largura * (-lx * sn + lz * cs),
  ];
  const a = [mundo(-0.5, 0), mundo(0.5, 0)];
  if (c.par === undefined) return [a, [mundo(0, -0.5), mundo(0, 0.5)]];
  const pc = Math.cos(c.par), ps = Math.sin(c.par);
  return [a, [mundo(PAR_DESLIZA - 0.5 * pc, PAR_AFASTA - 0.5 * ps), mundo(PAR_DESLIZA + 0.5 * pc, PAR_AFASTA + 0.5 * ps)]];
}
