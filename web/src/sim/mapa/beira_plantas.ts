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
 *   com causa à vista, na rocha da laje (B26, `rochaDaLaje`) nem em volta do olho d'água (ele tem as
 *   plantas dele).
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

import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';
import { aguaEm, ondaAltaEm, margemVivaEm, rochaDaLaje, type BaseRelevo } from './hidrografia';
import { AVANCO_MAX } from '../beira_viva';
import { altitudeDeBorda, elevacao, mataDaAltitude, mataDaUmidade, ruidoBordaU, serraDoClima, umidade } from './campo';
import { coberturaDoChao, secaDaMontanha, serraDaCobertura } from './cobertura_montanha';
import { bordaDaMontanha, pesoDaMontanha } from './montanha';
import { baseJogo } from './relevo';
import { naAguaBrava } from './cachoeiras';
import { BEIRA_EXTRA, MOITA_MATA, camadasExtras } from '../chao_mata';
import { entre } from '../microfauna';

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
  /**
   * R5b (pedido na 0.1.77): junco — o nível da água em volta do molho (no raso, o
   * dele; na borda da terra, o da linha d'água mais perto). A sombra do
   * facho deita na superfície quando o pé está submerso.
   */
  agua?: number;
  /**
   * R14b: arbusto — a distância (u) da linha d'água. A grama da beira cresce
   * perto da água (`margem_grama`, CB2): a mancha de contato da moita sobe com
   * ela para não ficar coberta.
   */
  longe?: number;
  /** FL1: arbusto da camada a mais da beira (`sim/chao_mata`): menor, também na mata. */
  fl1?: boolean;
  /** FL1c: a moita de esconder longe da água (`moitasDaMata`), em touceira. */
  mata?: boolean;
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

/**
 * R6: quanto o ponto é de MATA pelo clima, 0..1 — o peso da floresta de
 * `campo.pesosBioma` sem a margem (que cobre toda beira): a umidade e a
 * altitude com o ruído de borda, sem a serra. A beira de um rio que corta a
 * floresta dá ~1; a de um rio no campo, ~0.
 */
export function mataEm(x: number, z: number, semente: number): number {
  // No alto da montanha a secura já responde, sem ler a rocha (dezenas de ms a frio).
  if (mataDaUmidade(umidadeNaBorda(x, z, elevacao(x, z, semente), semente)) === 0) return 0;
  return climaEm(x, z, semente).mata;
}

/** A umidade do clima com o ruído de borda e a secura do alto da montanha. */
function umidadeNaBorda(x: number, z: number, h: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  return umidade(x, z, h, semente) + ruidoBordaU(x, z, semente) - (peso > 0 ? secaDaMontanha(baseJogo(x, z, semente), peso) : 0);
}

/** Mata e serra (0..1) do ponto, como em `pesosBioma` (sem a água). */
export function climaEm(x: number, z: number, semente: number): { mata: number; serra: number } {
  const h = elevacao(x, z, semente);
  const borda = altitudeDeBorda(x, z, h, semente);
  const peso = pesoDaMontanha(x, z, semente);
  // Na montanha, pelo maciço liso: quem pergunta (a beira, a grama alta) está em chão manso.
  const altura = peso > 0 ? baseJogo(x, z, semente) : 0;
  const bordaH = peso > 0 ? bordaDaMontanha(borda, peso, serraDaCobertura(coberturaDoChao(x, z, semente, altura, 0))) : borda;
  const bordaU = umidadeNaBorda(x, z, h, semente);
  const serra = serraDoClima(bordaH);
  return { mata: (1 - serra) * mataDaUmidade(bordaU) * mataDaAltitude(bordaH), serra };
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

/**
 * As plantas da beira com o ponto dentro do retângulo `[x0, x1) × [z0, z1)`.
 * `soJunco`: só os juncos, os mesmos — o ponto longe demais da linha d'água
 * (ou fundo demais) para ser junco sai antes da receita da margem.
 */
export function plantasDaBeira(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo, soJunco = false,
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
      const p = plantaNoPonto(x, z, i, k, s, semente, base, clima, soJunco);
      if (p && (!soJunco || p.tipo === 'junco')) out.push(p);
    }
  }
  return out;
}

function plantaNoPonto(
  x: number, z: number, i: number, k: number, s: number, semente: number, base: BaseRelevo,
  clima: Map<number, { mata: number; serra: number }>, soJunco: boolean,
): PlantaBeira | null {
  const { chao, agua, borda } = aguaEm(x, z, semente, base);
  if (!(borda > -ALCANCE_CANDIDATO)) return null;
  if (soJunco && (agua && borda > 0 ? agua.nivel - chao > RASO_JUNCO : -borda > Math.max(JUNCO_TERRA, AVANCO_MAX))) return null;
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
    const q = clamp01(p);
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
    if (fundo <= 0.005 || fundo > AGRIAO_FUNDO || naAguaBrava(x, z, semente)) return null;
    if (tenta(sorte, 0.7 * smoothstep(0.3, 0.5, ruidoValor(x / 3, z / 3, s + 9))) !== 'boia') return null;
    return boia('agriao', 0.8 + 0.4 * tam, agua.nivel);
  }
  if (agua && borda > 0) {
    const fundo = agua.nivel - chao;
    if (fundo <= 0.005 || naAguaBrava(x, z, semente)) return null;
    // R6: o que sobra da água rente à beira de mata: folhas boiando.
    const folhas = (): PlantaBeira | null => {
      if (borda > FOLHAS_DA_BEIRA || (agua.corrente ?? 1) > FOLHAS_CORRENTE) return null;
      const mata = climaNaGrade(clima, x, z, semente).mata;
      if (mata < MATA_FOLHAS) return null;
      const p = 0.55 * smoothstep(MATA_FOLHAS, 0.75, mata) * smoothstep(0.3, 0.55, ruidoValor(x / 3.5, z / 3.5, s + 10)) *
        (1 - smoothstep(FOLHAS_DA_BEIRA * 0.6, FOLHAS_DA_BEIRA, borda));
      if (tenta(hash2(i, k, s + 11), p) !== 'boia') return null;
      return boia('folhas', 0.75 + 0.5 * tam, agua.nivel);
    };
    const parada = aguaParada(agua);
    // Nenúfar: lago, poça funda e remanso; colônia no ruído.
    const noRemanso = !parada && remanso(agua, mv.curva);
    const fundoMin = noRemanso ? NENUFAR_MIN_REMANSO : NENUFAR_MIN;
    if (fundo >= fundoMin && fundo <= NENUFAR_MAX && borda >= (noRemanso ? NENUFAR_DA_BEIRA_REMANSO : NENUFAR_DA_BEIRA) &&
      (parada || noRemanso)) {
      const col = noRemanso ? smoothstep(0.3, 0.5, colNenufar) : smoothstep(0.5, 0.68, colNenufar);
      const p = 0.75 * col * smoothstep(fundoMin, fundoMin + 0.1, fundo);
      const t = tenta(sorte, p);
      if (t === 'boia') return boia('nenufar', 0.8 + 0.45 * tam, agua.nivel);
      if (t === 'vazio') return null;
    }
    // R6: agrião na água rasa que corre (riacho, rio de declive médio), rente
    // à beira, em colônias; mistura com o junco na beira mansa.
    if (!parada && agua.tipo === 'rio' && fundo <= AGRIAO_FUNDO && agua.declive >= AGRIAO_DECLIVE_MIN &&
      (agua.corrente ?? 1) <= AGRIAO_CORRENTE && (agua.turvo ?? 0) < 0.3) {
      const col = smoothstep(0.42, 0.6, ruidoValor(x / 3, z / 3, s + 9));
      const p = 0.8 * col * (1 - smoothstep(AGRIAO_CORRENTE * 0.6, AGRIAO_CORRENTE, agua.corrente ?? 1));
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
    const col = mansa ? smoothstep(0.2, 0.36, colBeira) : smoothstep(0.08, 0.26, colBeira - 0.12 * umido);
    // B26: o leito de laje é rocha — o junco precisa de solo (B5).
    const p = (0.85 + 0.15 * umido) * col * (1 - 0.5 * smoothstep(RASO_JUNCO * 0.6, RASO_JUNCO, fundo)) * (1 - smoothstep(0.15, 0.6, mv.laje));
    if (sorte >= p) return folhas();
    const taboa = !mansa && colTaboa > TABOA_COLONIA - 0.06 * umido && hash2(i, k, s + 8) < 0.45;
    return { tipo: taboa ? 'taboa' : 'junco', x, z, escala: (taboa ? 0.85 : 0.8) + 0.35 * tam, giro, naAgua: true, nivel: agua.nivel, agua: agua.nivel };
  }
  // Terra: a beira baixa, fora do barranco, do cascalho e da lama à vista.
  if (!Number.isFinite(mv.nivel)) return null;
  const altura = chao - mv.nivel;
  const longe = -borda;
  if (mv.lama >= 0.45 && altura < 0.14) return null;
  // B26 (lote L11): na laje a margem é rocha lavada (a faixa que o chão pinta):
  // nada da beira nasce nela; atrás, no solo, rareia ao sair da rocha.
  const rocha = rochaDaLaje(mv.laje, longe, x, z, semente);
  if (rocha > 0.5) return null;
  // R6: atrás da faixa baixa (ou no alto do barranco), a linha de arbustos
  // do rio no campo aberto.
  const arbusto = (): PlantaBeira | null => {
    if (longe < ARBUSTO_DE || altura > ARBUSTO_ALTURA || mv.cascalho > 0.2 || mv.banhado > 0.3) return null;
    if (mv.barranco > 0.4 && longe < 1.4) return null;
    const c = climaNaGrade(clima, x, z, semente);
    if (c.serra > 0.5) return null;
    const ruido = ruidoValor(x / 5, z / 5, s + 13);
    const faixa = smoothstep(ARBUSTO_DE, 1.5, longe) * (1 - smoothstep(ALCANCE_ARBUSTO - 1, ALCANCE_ARBUSTO, longe));
    const campo = (1 - smoothstep(0.1, MATA_CAMPO, c.mata)) * (1 - smoothstep(0.2, 0.5, c.serra));
    if (c.mata <= MATA_CAMPO) {
      // Moitas que se fecham e abrem ao longo do rio (colônia de ~5 u), mais
      // densas no meio da faixa.
      const col = smoothstep(0.26, 0.42, ruido);
      const p = 0.9 * campo * col * faixa * (1 - 2 * rocha);
      if (hash2(i, k, s + 14) < p) return { tipo: 'arbusto', x, z, escala: 0.8 + 0.45 * tam, giro, naAgua: false, nivel: Number.NaN, longe };
    }
    // FL1 (`sim/chao_mata`): a moita a mais, menor, numa colônia mais larga,
    // no campo e na beira da mata; no 1× não há camada (a beira de antes).
    const camadas = camadasExtras();
    if (!camadas) return null;
    const lugar = Math.max(campo, BEIRA_EXTRA.naMata * smoothstep(0.1, MATA_CAMPO, c.mata) * (1 - smoothstep(0.2, 0.5, c.serra)));
    const p = BEIRA_EXTRA.chance * lugar * smoothstep(BEIRA_EXTRA.colonia[0], BEIRA_EXTRA.colonia[1], ruido) * faixa * (1 - 2 * rocha);
    for (let n = 1; n <= camadas; n++) {
      if (hash2(i, k, s + 40 + n) >= p) continue;
      const [a, b] = BEIRA_EXTRA.escala;
      return { tipo: 'arbusto', x, z, escala: a + (b - a) * hash2(i, k, s + 50 + n), giro, naAgua: false, nivel: Number.NaN, longe, fl1: true };
    }
    return null;
  };
  if (longe > ALCANCE_TERRA || altura > ALTURA_TERRA || mv.barranco > 0.4 || mv.cascalho > 0.2) return arbusto();
  const umido = Math.max(mv.banhado, mv.varzea);
  // Mais perto da água e mais baixo = mais planta; a colônia alterna com o capim.
  const perto = 1 - smoothstep(0.6, ALCANCE_TERRA, longe);
  const baixo = 1 - smoothstep(ALTURA_TERRA * 0.5, ALTURA_TERRA, altura);
  const col = smoothstep(0.05, 0.22, colBeira);
  const p = (0.9 + 0.1 * umido) * perto * baixo * col * (1 - 2 * rocha);
  if (sorte >= p) return arbusto();
  // Junco rente à água (e na várzea e no banhado), ciperácea atrás dele; taboa
  // só no chão encharcado do banhado, rente à água, no miolo da colônia.
  // B5 (lote L3): o junco e a taboa precisam de água — na terra só na
  // borda, rente à linha d'água e quase no nível dela; atrás, a ciperácea.
  const h = hash2(i, k, s + 8);
  // R7: a faixa que a crista da ondulação molha (`ondaAltaEm`) é do junco;
  // a borda vai até ela (no mínimo `JUNCO_TERRA`) e, sob ela, só junco.
  const molhada = longe <= AVANCO_MAX && longe < ondaAltaEm(x, z, semente, base);
  const naBorda = altura <= JUNCO_TERRA_ALTURA && (longe <= JUNCO_TERRA || molhada);
  if (molhada && !naBorda) return null;
  if (naBorda && umido > 0.3 && colTaboa > TABOA_COLONIA && altura < 0.08 && h < 0.35) {
    return { tipo: 'taboa', x, z, escala: 0.8 + 0.3 * tam, giro, naAgua: false, nivel: Number.NaN };
  }
  const junco = naBorda && (molhada || h < 0.55 + 0.45 * umido);
  return {
    tipo: junco ? 'junco' : 'ciperacea', x, z, escala: (junco ? 0.85 : 0.8) + 0.35 * tam, giro, naAgua: false, nivel: Number.NaN,
    ...(junco ? { agua: mv.nivel } : {}),
  };
}

// --- FL1c, B87: a moita de esconder na mata e no campo --------------------------

/** Sal das touceiras da mata (por camada: + 1000 × camada). */
const S_MOITA_MATA = 91019;

/**
 * FL1c e B87 (`sim/chao_mata.MOITA_MATA`): as moitas da beira longe da água,
 * em touceiras com clareiras entre elas (de 3 a 6 na mata, de 2 a 5 no campo e
 * na borda da mata), com o ponto no retângulo
 * `[x0, x1) × [z0, z1)`. Puro e de mundo: a touceira é a mesma em qualquer
 * chunk (a célula da grade sorteia o centro, e cada moita é emitida pelo
 * retângulo onde o PONTO dela cai). `bordaEm` é a distância com sinal à linha
 * d'água (negativa na terra; `relevo.aguaComBordaEm`); `ocupado`, onde a
 * moita não nasce (as clareiras e o miolo do monte de grama alta). Nada no 1×.
 */
export function moitasDaMata(
  x0: number, z0: number, x1: number, z1: number, semente: number, bordaEm: (x: number, z: number) => number,
  camadas = camadasExtras(), ocupado: (x: number, z: number) => boolean = () => false,
  /** LC5: quantas vezes a chance da touceira vale no lugar (a mata em zonas). */
  vezes?: (x: number, z: number) => number,
): PlantaBeira[] {
  const out: PlantaBeira[] = [];
  if (camadas <= 0) return out;
  const M = MOITA_MATA;
  const G = M.grade;
  // A touceira passa da célula até o anel máximo × o maior tamanho (+ o raio da moita).
  const alcance = M.anel[1] * M.escala[1] + 1;
  const clima = new Map<number, { mata: number; serra: number }>();
  const foraDaSerra = (x: number, z: number): boolean => climaNaGrade(clima, x, z, semente).serra <= M.serraMax;
  for (let c = 1; c <= camadas; c++) {
    const desl = c === 1 ? 0 : G / 2;
    const s = (S_MOITA_MATA + 1000 * c + semente) | 0;
    const i0 = Math.floor((x0 - alcance - desl) / G), i1 = Math.floor((x1 + alcance - desl) / G);
    const k0 = Math.floor((z0 - alcance - desl) / G), k1 = Math.floor((z1 + alcance - desl) / G);
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        const sorte = hash2(i, k, s);
        if (!vezes && sorte >= M.chance) continue;
        const cx = desl + (i + M.centro + hash2(i, k, s + 1) * (1 - 2 * M.centro)) * G;
        const cz = desl + (k + M.centro + hash2(i, k, s + 2) * (1 - 2 * M.centro)) * G;
        // Toda a touceira longe do retângulo: nada a emitir.
        if (cx + alcance < x0 || cx - alcance >= x1 || cz + alcance < z0 || cz - alcance >= z1) continue;
        // B87: a mata tem mais touceiras, e maiores; o campo e a borda da mata, menos.
        const naMata = climaNaGrade(clima, cx, cz, semente).mata >= M.mataMin;
        const cheia = vezes ? vezes(cx, cz) : 1;
        if (sorte >= (naMata ? M.chance : M.chanceAberto) * cheia) continue;
        if (elevacao(cx, cz, semente) <= 0 || !foraDaSerra(cx, cz)) continue;
        const [n0, n1] = naMata ? M.porTouceira : M.porTouceiraAberto;
        const n = n0 + Math.min(n1 - n0, Math.floor(hash2(i, k, s + 3) * (n1 - n0 + 1))) + (cheia > 1.05 ? 2 : 0);
        const a0 = hash2(i, k, s + 4) * Math.PI * 2;
        for (let j = 0; j < n; j++) {
          // A do meio (j = 0) fica no centro, a maior; as outras num anel em
          // volta, uma por setor (encostadas: a touceira fecha).
          const [e0, e1] = j === 0 ? M.escalaMeio : M.escala;
          const escala = e0 + (e1 - e0) * hash2(i * 7 + j, k * 5 - j, s + 5);
          let x = cx, z = cz;
          if (j > 0) {
            const a = a0 + ((j - 1) / (n - 1)) * Math.PI * 2 + (hash2(i + j * 31, k, s + 6) - 0.5) * (Math.PI / (n - 1));
            const r = (M.anel[0] + (M.anel[1] - M.anel[0]) * hash2(i, k + j * 17, s + 7)) * Math.max(0.6, escala);
            x = cx + Math.cos(a) * r;
            z = cz + Math.sin(a) * r;
          }
          if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
          if (j > 0 && !foraDaSerra(x, z)) continue;
          if (!(bordaEm(x, z) <= -M.longeAgua) || ocupado(x, z)) continue;
          const giro = hash2(i * 3 + j, k, s + 8) * Math.PI * 2;
          out.push({ tipo: 'arbusto', x, z, escala, giro, naAgua: false, nivel: Number.NaN, fl1: true, mata: true });
        }
      }
    }
  }
  return out;
}

/**
 * Colunas do atlas da beira (`grama_textura.texturaBeira`): junco, ciperácea,
 * nenúfar, nenúfar com flor, agrião, folhas caídas (planos, vistos de cima),
 * tufo da moita e tufo com flores.
 */
export const BEIRA_COLUNAS = 8;
/** Tipo do cartão da beira (a coluna do atlas: `grama_textura.texturaBeira`). */
export const CARTAO_JUNCO = 0;
export const CARTAO_CIPERACEA = 1;
/** Nenúfar: cartão plano na água (o shader deita os tipos 2 a 5, `cartaoPlano`); com e sem flor. */
export const CARTAO_NENUFAR = 2;
export const CARTAO_NENUFAR_FLOR = 3;
/** Lado do cartão do nenúfar (u, × escala) e quantos têm flor. */
export const NENUFAR_LADO: readonly [number, number] = [0.8, 1.1];
export const NENUFAR_COM_FLOR = 0.3;
/** Quanto o nenúfar boia acima do nível fixo (a lâmina desenhada fica ~1 cm acima e ondula). */
export const NENUFAR_BOIA = 0.04;
/**
 * R6: agrião (tapete plano que boia), folhas caídas (planas, boiando) e os
 * arbustos da beira do campo (dois tufos por cartão; um com flores miúdas).
 * Planos: tipos 2 a 5 (`cartaoPlano`); em pé: 0 e 1; tufos: 6 e 7.
 */
export const CARTAO_AGRIAO = 4;
export const CARTAO_FOLHAS = 5;
export const CARTAO_ARBUSTO = 6;
/** FL1c: o tom do cartão da moita da mata vai somado disto (o tom é 0–1; `grama_view` tira). */
export const TOM_MOITA_MATA = 2;
export const CARTAO_ARBUSTO_FLOR = 7;
/**
 * O cartão deita no nível da água (nenúfar, agrião, folhas)?
 * @soTeste separa os cartões deitados na água para conferir o nível deles.
 */
export function cartaoPlano(tipo: number): boolean {
  return tipo >= CARTAO_NENUFAR && tipo <= CARTAO_FOLHAS;
}
/** Lado do tapete de agrião e da mancha de folhas (u, × escala). */
export const AGRIAO_LADO: readonly [number, number] = [0.6, 0.9];
export const FOLHAS_LADO: readonly [number, number] = [0.5, 0.8];
/**
 * R62: a moita é um domo de TUFOS de folhas, como as copas: três anéis de
 * cartões presos no mundo, cada um virado para um lado, em volta de um miolo
 * escuro que olha para a câmera e tapa os vãos. Cada anel: quantos tufos, a
 * distância ao pé e a altura do centro do tufo (u, × escala).
 */
export const MOITA_ANEIS = {
  cima: { tufos: 3, raio: [0.1, 0.22], altura: [0.72, 0.86] },
  meio: { tufos: 5, raio: [0.3, 0.42], altura: [0.46, 0.6] },
  baixo: { tufos: 6, raio: [0.4, 0.54], altura: [0.2, 0.32] },
  miolo: { tufos: 2, raio: [0, 0.12], altura: [0.34, 0.5] },
} as const;
/** O lado do tufo (u, × escala), um por moita. */
export const TUFO_LADO: readonly [number, number] = [0.54, 0.62];
/** O tufo do miolo é maior que os de fora tanto: é ele que tapa os vãos e quem se esconde. */
export const MIOLO_LADO = 1.3;
/** Quanto o tufo do chão é maior que o lado da moita, e quanto ele perde por altura (em lados). */
export const TUFO_AFINA: readonly [number, number] = [1.1, 0.15];
/** O lado do tufo cujo centro está a `altura` do chão, na moita de lado `largura` (a conta do shader da beira). */
export const ladoDoTufo = (largura: number, altura: number): number => largura * (TUFO_AFINA[0] - TUFO_AFINA[1] * (altura / largura));
export const ARBUSTO_COM_FLOR = 0.3;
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
  /** B2/R6b: o cartão que boia deita na superfície (dy/dx, dy/dz do nível; `grama_lote` inclina a matriz). */
  inclina?: readonly [number, number];
  /**
   * B12 (lote L7): junco — para onde e quanto o cartão pende: o topo sai
   * (dx, dz) por unidade de altura (seno do ângulo × o rumo). O mesmo em todo
   * o molho; `grama_lote` inclina o eixo y da matriz.
   */
  pende?: readonly [number, number];
  /**
   * L7: junco — a instância são DOIS planos do mesmo molho: o segundo vai
   * codificado aqui (`codificaPar`, relativo ao primeiro; `planoDoPar`
   * decodifica). O shader (`grama_view`, coluna 0) faz a mesma conta de
   * `quadrosDoJunco`. R62: no arbusto, é o segundo tufo da moita (`tufosDoCartao`),
   * com `ang` no rumo que sai do pé dela.
   */
  par?: number;
  /** R5b: junco — o nível da água em volta do molho (`PlantaBeira.agua`); ausente sem água perto. */
  agua?: number;
}

/** L7: o segundo plano da instância de junco, no espaço local do primeiro (× a largura). */
export interface PlanoPar {
  lx: number;
  lz: number;
  /** Ângulo (rad) do eixo do segundo plano no espaço local: a direção dele é (cos, 0, sen). */
  ang: number;
  /** Altura relativa à do primeiro (0: não há segundo plano). */
  alt: number;
  /** R62: na moita, 0 é o miolo, que olha para a câmera; de 1 a 7, a posição dos dois cartões, presos no mundo. */
  pose?: number;
}

const quant = (v: number, de: number, ate: number, passos: number): number =>
  Math.max(0, Math.min(passos, Math.round(((v - de) / (ate - de)) * passos)));

/**
 * L7: codifica o segundo plano num número inteiro exato em float32
 * (1 + lx + 32·lz + 1024·ângulo + 65536·altura + 2²¹·pose; 5, 5, 6, 5 e 3 bits). `null`:
 * a instância tem um plano só.
 */
export function codificaPar(p: PlanoPar | null): number {
  if (!p) return 1 + quant(0, -PAR_DESLOCA, PAR_DESLOCA, 31) * 33;
  const qx = quant(p.lx, -PAR_DESLOCA, PAR_DESLOCA, 31);
  const qz = quant(p.lz, -PAR_DESLOCA, PAR_DESLOCA, 31);
  const qa = Math.round((((p.ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 64) % 64;
  const qh = 1 + quant(p.alt, PAR_ALTURA[0], PAR_ALTURA[1], 30);
  return 1 + qx + 32 * qz + 1024 * qa + 65536 * qh + 2097152 * (p.pose ?? 0);
}

/** L7: decodifica o canal b do junco (a mesma conta do shader da beira). */
export function planoDoPar(codigo: number): PlanoPar {
  let k = Math.round(codigo) - 1;
  const qx = k % 32; k = Math.floor(k / 32);
  const qz = k % 32; k = Math.floor(k / 32);
  const qa = k % 64; k = Math.floor(k / 64);
  const qh = k % 32, pose = Math.floor(k / 32);
  return {
    lx: -PAR_DESLOCA + (2 * PAR_DESLOCA * qx) / 31,
    lz: -PAR_DESLOCA + (2 * PAR_DESLOCA * qz) / 31,
    ang: (qa / 64) * 2 * Math.PI,
    alt: qh === 0 ? 0 : PAR_ALTURA[0] + ((PAR_ALTURA[1] - PAR_ALTURA[0]) * (qh - 1)) / 30,
    pose,
  };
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
/**
 * B13/B15 (lote L7): cada ponto de junco é uma touceira de `JUNCO_MOLHOS`
 * molhos, e cada molho tem 3 ou 4 PLANOS (`JUNCO_PLANOS`), como a moita da
 * R6b: o centro de cada plano deslocado no molho (até `JUNCO_ESPALHA` × o
 * raio), eixos repartidos em volta (giros espalhados, não um par no mesmo
 * eixo), alturas diferentes e sobreposição permitida. B23 (lote L12): o
 * cartão passou a 8 hastes com vão (`grama_textura.JUNCO_HASTES`), e a
 * touceira a 5 molhos (eram 3) — a densidade de hastes por área do juncal
 * fica perto da do L7 pela sobreposição dos molhos, não por hastes coladas.
 */
export const JUNCO_MOLHOS = 5;
export const JUNCO_PLANOS: readonly [number, number] = [3, 4];
/** L7: até onde o centro de um plano sai do centro do molho (× o raio do molho da touceira). */
export const JUNCO_ESPALHA = 0.32;
/** Junco: largura do plano e altura do molho (u, × escala); os outros planos a 72–98% da altura. */
export const JUNCO_LARGURA: readonly [number, number] = [0.45, 0.6];
export const JUNCO_ALTURA: readonly [number, number] = [1.1, 1.45];
/**
 * B12 (lote L7): o junco pende PARELHO, como a grama — o rumo vem de um
 * campo de ruído largo (`JUNCO_RUMO_ESCALA` u), o mesmo para todos os planos
 * do molho e quase o mesmo para os molhos vizinhos (± `JUNCO_RUMO_VARIA`
 * rad por molho); o quanto pende (rad) fica em `JUNCO_PENDE`.
 */
export const JUNCO_RUMO_ESCALA = 24;
export const JUNCO_RUMO_VARIA = 0.12;
export const JUNCO_PENDE: readonly [number, number] = [0.06, 0.15];
/**
 * B14 (lote L7): o pé do junco fica enterrado tanto (u) abaixo do chão, em
 * todo o comprimento da base, com a base inclinada pela encosta
 * (`grama_lote`): o corte reto do cartão some no solo e as hastes saem dele
 * uma a uma. A altura do cartão cresce o mesmo, então a parte à vista não muda.
 */
export const JUNCO_ENTERRA = 0.07;
/**
 * L7: o segundo plano de uma instância de junco vai codificado no canal b do
 * `instanceColor` (`codificaPar`), relativo ao primeiro, em unidades da
 * largura: deslocamento (lx, lz) em ±`PAR_DESLOCA`, ângulo em 64 passos e
 * altura relativa em `PAR_ALTURA` (código 0 de altura: sem segundo plano —
 * o molho de 3 planos). O shader (`grama_view`) decodifica igual.
 */
export const PAR_DESLOCA = 1.2;
export const PAR_ALTURA: readonly [number, number] = [0.5, 1.5];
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
      // B7 (lote L3): um tapete só, no centro do ponto — o segundo, a
      // 0,18 u, colava os raminhos de um nos do outro. O contorno já é
      // solto (raminhos).
      const alcance = agriao ? ALCANCE_DESENHO.agriao : ALCANCE_DESENHO.folhas;
      const lado = (l0 + (l1 - l0) * hash2(qx, qz, S_MOLHO + 6)) * p.escala;
      const ocupa = alcance * lado;
      // B3: o tapete inteiro cabe no raio livre da vaga.
      const k = p.raio !== undefined && ocupa > p.raio ? p.raio / ocupa : 1;
      const tom = hash2(qx, qz, S_MOLHO + 5);
      out.push({
        x: p.x,
        z: p.z,
        giro: p.giro,
        largura: lado * k,
        altura: 1,
        tipo: agriao ? CARTAO_AGRIAO : CARTAO_FOLHAS,
        tom,
        nivel: p.nivel + AGRIAO_BOIA + 0.006 * tom,
        inclina: p.inclina,
      });
      continue;
    }
    if (p.tipo === 'arbusto') {
      moitaEmTufos(p, qx, qz, out);
      continue;
    }
    if (p.tipo === 'junco') {
      juncoEmMolhos(p, qx, qz, out);
      continue;
    }
    if (p.tipo !== 'ciperacea') continue;
    // A ciperácea é touceira fechada: cartões em X sorteados em volta do miolo.
    const [n0, n1] = CIPERACEA_CARTOES;
    const [w0, w1] = CIPERACEA_LARGURA;
    const [h0, h1] = CIPERACEA_ALTURA;
    const n = n0 + Math.floor(hash2(qx, qz, S_MOLHO) * (n1 - n0 + 1));
    const raio = MOLHO_RAIO * p.escala;
    for (let j = 0; j < n; j++) {
      const a = hash2(qx + j * 31, qz, S_MOLHO + 1) * Math.PI * 2;
      // O primeiro cartão no centro; os outros num anel desencontrado.
      const h = hash2(qx, qz + j * 17, S_MOLHO + 2);
      const r = j === 0 ? 0 : raio * Math.sqrt(0.25 + 0.75 * h);
      const u = hash2(qx + j * 7, qz + j * 13, S_MOLHO + 3);
      const v = hash2(qx - j * 11, qz + j * 5, S_MOLHO + 4);
      // O miolo do molho é mais alto que a borda (a touceira arredonda).
      const miolo = j === 0 ? 1 : 0.85 + 0.15 * (1 - r / raio);
      out.push({
        x: p.x + Math.cos(a) * r,
        z: p.z + Math.sin(a) * r,
        giro: p.giro + a + j * 1.1,
        largura: (w0 + (w1 - w0) * u) * p.escala,
        altura: (h0 + (h1 - h0) * v) * p.escala * miolo,
        tipo: CARTAO_CIPERACEA,
        tom: hash2(qx + j, qz - j, S_MOLHO + 5),
        nivel: Number.NaN,
      });
    }
  }
  return out;
}

/** R62: um tufo da moita: o centro (xz de mundo e altura sobre o chão) e o rumo (rad) que sai do pé dela. */
export interface TufoDaMoita {
  x: number;
  z: number;
  altura: number;
  rumo: number;
}

/**
 * R62: a moita em tufos (`MOITA_ANEIS`), dois por instância, do alto para o
 * chão: o de cima tapa e poupa o de baixo. O x local da instância aponta para
 * fora da moita (é a luz do tufo); a altura da matriz é a do centro dele.
 */
function moitaEmTufos(p: PlantaBeira, qx: number, qz: number, out: CartaoBeira[]): void {
  const sorte = (k: number, j = 0): number => hash2(qx + j * 23, qz - j * 19, S_MOLHO + 40 + k);
  const a0 = sorte(0) * Math.PI * 2;
  let j = 0;
  const anel = ({ tufos: n, raio, altura }: (typeof MOITA_ANEIS)[keyof typeof MOITA_ANEIS]): TufoDaMoita[] => {
    const vira = a0 + j;
    return Array.from({ length: n }, (_, i) => {
      j++;
      const rumo = vira + ((i + 0.5 * (sorte(2, j) - 0.5)) / n) * Math.PI * 2;
      const r = entre(raio, sorte(3, j)) * p.escala;
      return { x: p.x + Math.cos(rumo) * r, z: p.z + Math.sin(rumo) * r, altura: entre(altura, sorte(4, j)) * p.escala, rumo };
    });
  };
  const { cima, meio, baixo, miolo } = MOITA_ANEIS;
  const tufos = [...anel(cima), ...anel(meio), ...anel(baixo), ...anel(miolo)], fora = tufos.length - miolo.tufos;
  const lado = entre(TUFO_LADO, sorte(5)) * p.escala;
  const tipo = hash2(qx, qz, S_MOLHO + 10) < ARBUSTO_COM_FLOR ? CARTAO_ARBUSTO_FLOR : CARTAO_ARBUSTO;
  for (let i = 0; i < tufos.length; i += 2) {
    const a = tufos[i], b = tufos[i + 1], giro = -a.rumo;
    const cs = Math.cos(giro), sn = Math.sin(giro), dx = b.x - a.x, dz = b.z - a.z;
    const largura = i < fora ? lado : lado * MIOLO_LADO;
    out.push({
      x: a.x, z: a.z, giro, largura, altura: a.altura, tipo,
      // FL1c: a moita da mata leva o tom + `TOM_MOITA_MATA` (o shader tira; a etapa da GPU a acha por ele).
      tom: sorte(7, i) + (p.mata ? TOM_MOITA_MATA : 0),
      nivel: Number.NaN,
      par: codificaPar({ lx: (dx * cs - dz * sn) / largura, lz: (dx * sn + dz * cs) / largura, ang: b.rumo - a.rumo, alt: b.altura / a.altura, pose: i < fora ? 1 + ((i / 2) * 3) % 7 : 0 }),
    });
  }
}

/** R62: os dois tufos de um cartão da moita, no mundo: a conta do shader da beira. */
export function tufosDoCartao(c: CartaoBeira): TufoDaMoita[] {
  const q = planoDoPar(c.par ?? 0), cs = Math.cos(c.giro), sn = Math.sin(c.giro);
  return [
    { x: c.x, z: c.z, altura: c.altura, rumo: -c.giro },
    {
      x: c.x + c.largura * (q.lx * cs + q.lz * sn), z: c.z + c.largura * (-q.lx * sn + q.lz * cs),
      altura: c.altura * q.alt, rumo: q.ang - c.giro,
    },
  ];
}

/** L7: um plano de junco antes de ir para a instância (centro, giro e altura à vista). */
interface PlanoJunco {
  x: number;
  z: number;
  giro: number;
  altura: number;
}

/**
 * L7 (B12, B13, B15): a touceira de junco — `JUNCO_MOLHOS` molhos em volta
 * do ponto, cada um com 3 ou 4 planos de eixos repartidos (giros em volta
 * de meia volta, com folga), centros deslocados e alturas diferentes; os
 * planos podem se cruzar. Dois planos por instância (o segundo em `par`);
 * o molho de 3 planos tem uma instância de um plano só. Todo o molho pende
 * para o mesmo lado, o rumo da região (`rumoDoJunco`).
 */
function juncoEmMolhos(p: PlantaBeira, qx: number, qz: number, out: CartaoBeira[]): void {
  // B5: o molho da terra (na borda) abre menos — não invade a terra firme.
  const raio = (p.naAgua ? MOLHO_RAIO_JUNCO : MOLHO_RAIO_JUNCO_TERRA) * p.escala;
  const a0 = hash2(qx, qz, S_MOLHO + 1) * Math.PI * 2;
  for (let m = 0; m < JUNCO_MOLHOS; m++) {
    const sorte = (k: number, j = 0): number => hash2(qx + m * 37 + j * 13, qz - m * 41 + j * 7, S_MOLHO + 20 + k);
    // O primeiro molho perto do ponto; os outros em setores, mais longe.
    const am = a0 + (m / JUNCO_MOLHOS) * Math.PI * 2 + (sorte(0) - 0.5) * (Math.PI / JUNCO_MOLHOS);
    const rm = raio * (m === 0 ? 0.25 * sorte(1) : 0.4 + 0.3 * sorte(1));
    const mx = p.x + Math.cos(am) * rm, mz = p.z + Math.sin(am) * rm;
    const n = JUNCO_PLANOS[0] + Math.floor(sorte(2) * (JUNCO_PLANOS[1] - JUNCO_PLANOS[0] + 1));
    const largura = (JUNCO_LARGURA[0] + (JUNCO_LARGURA[1] - JUNCO_LARGURA[0]) * sorte(3)) * p.escala;
    const alto = (JUNCO_ALTURA[0] + (JUNCO_ALTURA[1] - JUNCO_ALTURA[0]) * sorte(4)) * p.escala * (m === 0 ? 1 : 0.9);
    const g0 = sorte(5) * Math.PI * 2;
    const pende = penderDoJunco(mx, mz, sorte(6), sorte(7));
    const planos: PlanoJunco[] = [];
    for (let j = 0; j < n; j++) {
      const ap = sorte(8, j) * Math.PI * 2;
      // O primeiro plano no pé do molho (como o miolo da moita); os outros em volta.
      const rp = j === 0 ? 0 : raio * JUNCO_ESPALHA * Math.sqrt(0.2 + 0.8 * sorte(9, j));
      planos.push({
        x: mx + Math.cos(ap) * rp,
        z: mz + Math.sin(ap) * rp,
        // Eixos repartidos em meia volta (o cartão vale o mesmo girado de π), com folga.
        giro: g0 + (j / n) * Math.PI + (sorte(10, j) - 0.5) * (0.7 * Math.PI / n) + (sorte(11, j) < 0.5 ? 0 : Math.PI),
        altura: alto * (j === 0 ? 1 : 0.72 + 0.26 * sorte(12, j)),
      });
    }
    for (let j = 0; j < n; j += 2) {
      const a = planos[j];
      const b = j + 1 < n ? planos[j + 1] : null;
      const cs = Math.cos(a.giro), sn = Math.sin(a.giro);
      const par = b
        ? codificaPar({
          lx: ((b.x - a.x) * cs - (b.z - a.z) * sn) / largura,
          lz: ((b.x - a.x) * sn + (b.z - a.z) * cs) / largura,
          ang: a.giro - b.giro,
          alt: (b.altura + JUNCO_ENTERRA) / (a.altura + JUNCO_ENTERRA),
        })
        : codificaPar(null);
      out.push({
        x: a.x, z: a.z, giro: a.giro, largura, altura: a.altura,
        tipo: CARTAO_JUNCO,
        tom: sorte(13, j),
        nivel: Number.NaN,
        pende,
        par,
        ...(p.agua !== undefined && Number.isFinite(p.agua) ? { agua: p.agua } : {}),
      });
    }
  }
}

/**
 * B12 (lote L7): o rumo (rad) para onde o junco pende em (x, z) — um campo
 * de ruído largo, então molhos vizinhos pendem quase igual e a região tem o
 * seu rumo, como a grama penteada pelo vento de sempre.
 */
export function rumoDoJunco(x: number, z: number): number {
  return 2 * Math.PI * ruidoValor(x / JUNCO_RUMO_ESCALA, z / JUNCO_RUMO_ESCALA, S_MOLHO + 30);
}

/** B12: o quanto e para onde o molho em (x, z) pende: (dx, dz) do topo por unidade de altura. */
function penderDoJunco(x: number, z: number, h1: number, h2: number): readonly [number, number] {
  const rumo = rumoDoJunco(x, z) + (h1 - 0.5) * 2 * JUNCO_RUMO_VARIA;
  const k = ruidoValor(x / 10, z / 10, S_MOLHO + 31);
  const ang = JUNCO_PENDE[0] + (JUNCO_PENDE[1] - JUNCO_PENDE[0]) * clamp01(0.75 * k + 0.25 * h2);
  return [Math.sin(ang) * Math.cos(rumo), Math.sin(ang) * Math.sin(rumo)];
}

/**
 * A base de cada quadrado de um cartão em pé, em xz de mundo: `[a0, a1]` o
 * quadrado em x local e o outro — o z local no par em X (ciperácea)
 * ou, no junco (L7), o segundo plano do molho decodificado de
 * `par` (nenhum, se a instância tem um plano só). É a conta do shader da beira.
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
  const q = planoDoPar(c.par);
  if (q.alt === 0) return [a];
  const pc = Math.cos(q.ang), ps = Math.sin(q.ang);
  return [a, [mundo(q.lx - 0.5 * pc, q.lz - 0.5 * ps), mundo(q.lx + 0.5 * pc, q.lz + 0.5 * ps)]];
}
