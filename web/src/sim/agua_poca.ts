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
import { MARGEM_MAX, obraDistanciaMargem } from './agua_margem';
import { clamp01, smoothstep } from './rng';

/**
 * Profundidade (u) onde a linha d'água da poça é desenhada. A7b: 3 → 6 mm — a
 * película da chuva (chão molhado, que a umidade já escurece) não vira lâmina
 * d'água, e a beira da poça não pisca com a película indo e vindo no limiar.
 */
export const LIMIAR_MARGEM_POCA = 0.006;
/** Piso de profundidade (u) no cálculo da velocidade: película não vira jato. */
export const PROF_FLUXO_MIN = 0.02;
/**
 * A7b (operador: "não precisa ser tão dinâmico"): a velocidade desenhada é
 * esta fração de vazão ÷ profundidade; a poça parada vai até
 * `VEL_GRADE_PARADA` e a água branca só no escorrimento bem rápido.
 */
export const FATOR_VEL_GRADE = 0.5;
/** Abaixo disto (u/s, já com o fator) a água da grade conta como parada (marolas, sem riscos). */
export const VEL_GRADE_PARADA = 0.1;
/** Escorrimento rápido vira água branca de `CORREDEIRA_GRADE_INICIO` a `…_CHEIA`. */
export const CORREDEIRA_GRADE_INICIO = 1.2;
export const CORREDEIRA_GRADE_CHEIA = 1.6;
/** Teto da corredeira da grade (a película é rasa: menos branca que um rio). */
export const CORREDEIRA_GRADE_MAX = 0.6;

/** Água que conta como empoçada (beira pelo plano do nível), pela célula mais funda ao lado. */
export const EMPOCADA_INICIO = 0.02;
export const EMPOCADA_CHEIA = 0.08;

/** Profundidade que o vértice fora da malha tem no desfoque da margem (seco de fato). */
export const SECO_FORA = -0.1;

/** 0..1: o quanto a água em volta do vértice é empoçada (pela célula mais funda ao lado). */
export function pesoEmpocada(profMax: number): number {
  return smoothstep(EMPOCADA_INICIO, EMPOCADA_CHEIA, profMax);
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
  /** A7b: o desfoque age sobre a profundidade limitada a ±|SECO_FORA| e só o desvio volta. */
  const base = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = prof[i];
    // Seco (sem água ou fora da malha) entra no máximo em SECO_FORA: um 0 ali
    // puxaria a beira da água empoçada para fora no desfoque. A7b: e a água
    // entra no máximo em −SECO_FORA — a funda (rio, cratera cheia, 0,3–0,8 u)
    // contra a margem seca empurrava a linha d'água ~1 u para a terra (o rio
    // solto parecia transbordar); limitada dos dois lados, a travessia fica
    // no lugar e só a escada da grade arredonda.
    a[i] = Number.isFinite(p) && p > LIMIAR_MARGEM_POCA
      ? Math.min(p, -SECO_FORA)
      : Math.min(Number.isFinite(p) ? p : SECO_FORA, SECO_FORA);
    base[i] = a[i];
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
    const w = clamp01(peso[i]);
    if (!Number.isFinite(p)) out[i] = Number.NaN;
    // Molhado: só o desvio do desfoque volta (a profundidade funda fica).
    else if (p > LIMIAR_MARGEM_POCA) out[i] = p + (a[i] - base[i]) * w;
    else out[i] = p + (a[i] - p) * w;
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
 * A7f: raio (células) em volta do rio/lago da cheia onde a beira da lâmina
 * da grade segue o PLANO do nível. A A7e transborda até ~2 células.
 */
export const RAIO_ZONA_CHEIA = 2;
/**
 * A7f: na zona da cheia a lâmina não desce a menos disto (u) acima do chão
 * fino: a casca de lama da beira (A8c: até ~4 cm, mais torrões de ~2,5 cm,
 * descontada a subida da lâmina com a lama da chuva) ficava por
 * cima da água e a interseção por profundidade recortava a beira em dentes.
 * Onde ela encosta no chão a cobertura já é zero (a margem decide a beira).
 */
export const BEIRA_CHEIA = 0.05;

/** A7f: folga (u) acima do nível do rio vizinho com que a célula ainda conta como cheia. */
export const TOLERANCIA_NIVEL_CHEIA = 0.01;

/**
 * A7f: zona da cheia numa grade `largura × altura`: em cada célula a até
 * `raio` (Chebyshev) de uma célula de `rios` (os da cheia), o MAIOR nível
 * (`nivelDe`) desses rios; `-Infinity` fora da zona. Uma célula molhada da
 * zona é da cheia se o nível dela não passa deste mais a tolerância — a
 * película da chuva no barranco, mais alta, fica de fora.
 */
export function zonaDaCheia(
  rios: Iterable<number>, nivelDe: (i: number) => number,
  largura: number, altura: number, raio = RAIO_ZONA_CHEIA,
): Float32Array {
  const zona = new Float32Array(largura * altura).fill(-Infinity);
  for (const i of rios) {
    const n = nivelDe(i);
    if (!Number.isFinite(n)) continue;
    const x = i % largura, z = Math.floor(i / largura);
    for (let dz = -raio; dz <= raio; dz++) {
      const nz = z + dz;
      if (nz < 0 || nz >= altura) continue;
      for (let dx = -raio; dx <= raio; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= largura) continue;
        const j = nz * largura + nx;
        if (n > zona[j]) zona[j] = n;
      }
    }
  }
  return zona;
}

/** Até onde (u) da beira a água que saiu do rio ou do lago ainda tem a cor deles; dali em diante, a da poça. */
export const COR_DO_RIO_NA_TERRA: readonly [number, number] = [1, 4];

/** Quanto (u) além da célula de rio mais perto as outras ainda entram na cor da terra: só com a mais perto, ela trocava de cor inteira de uma célula à vizinha. */
const JUNTA_CORES = 1.5;

/** A cor (lodo, folhas) da água num ponto da grade e quanto (0..1) ela vale contra a da poça. */
export interface CorDoRio { tinta: readonly [lodo: number, folhas: number]; peso: number }

/**
 * A cor da água do rio e do lago na grade `largura × altura`, também onde ela sai do leito e cobre a terra: na célula de rio
 * (`ehRio`), a dela (`corDe`); na de terra, a das de rio mais perto; no ponto, a mistura das células em volta. Cada célula
 * se conta uma vez, quando alguém a lê.
 */
export function campoDaCorDoRio(
  ehRio: (x: number, z: number) => boolean, largura: number, altura: number, corDe: (x: number, z: number) => readonly [number, number],
): { em(x: number, z: number): CorDoRio } {
  const [cheia, fim] = COR_DO_RIO_NA_TERRA, raio = fim + 0.5, n = Math.ceil(raio + JUNTA_CORES);
  const rio = new Uint8Array(largura * altura), pesos = new Float32Array(largura * altura).fill(-1), cores = new Float32Array(2 * largura * altura), pronta = new Uint8Array(largura * altura);
  for (let z = 0; z < altura; z++) for (let x = 0; x < largura; x++) rio[z * largura + x] = ehRio(x, z) ? 1 : 0;
  const doRio = (i: number): void => {
    if (pronta[i]) return;
    pronta[i] = 1;
    cores.set(corDe(i % largura, Math.floor(i / largura)), 2 * i);
  };
  const celula = (i: number): void => {
    if (rio[i]) {
      pesos[i] = 1;
      return doRio(i);
    }
    const cx = i % largura, cz = Math.floor(i / largura), achadas: [i: number, d: number][] = [];
    let perto = raio;
    for (let z = Math.max(0, cz - n); z <= Math.min(altura - 1, cz + n); z++) for (let x = Math.max(0, cx - n); x <= Math.min(largura - 1, cx + n); x++) {
      if (!rio[z * largura + x]) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (d >= perto + JUNTA_CORES) continue;
      achadas.push([z * largura + x, d]);
      perto = Math.min(perto, d);
    }
    // Do centro da célula à beira dela vai meia unidade.
    pesos[i] = 1 - smoothstep(cheia, fim, perto - 0.5);
    if (!(pesos[i] > 0)) return;
    let soma = 0, lodo = 0, folhas = 0;
    for (const [k, d] of achadas) {
      const w = Math.max(0, perto + JUNTA_CORES - d) ** 2;
      if (!(w > 0)) continue;
      doRio(k);
      lodo += w * cores[2 * k];
      folhas += w * cores[2 * k + 1];
      soma += w;
    }
    cores[2 * i] = lodo / soma;
    cores[2 * i + 1] = folhas / soma;
  };
  return {
    em(x: number, z: number): CorDoRio {
      const fx = Math.min(largura - 1, Math.max(0, x - 0.5)), fz = Math.min(altura - 1, Math.max(0, z - 0.5)), x0 = Math.floor(fx), z0 = Math.floor(fz);
      let peso = 0, lodo = 0, folhas = 0;
      for (let k = 0; k < 4; k++) {
        const w = (k & 1 ? fx - x0 : 1 - fx + x0) * (k >> 1 ? fz - z0 : 1 - fz + z0);
        if (!(w > 0)) continue;
        const i = (z0 + (k >> 1)) * largura + x0 + (k & 1);
        if (pesos[i] < 0) celula(i);
        peso += w * pesos[i];
        lodo += w * pesos[i] * cores[2 * i];
        folhas += w * pesos[i] * cores[2 * i + 1];
      }
      return { tinta: peso > 0 ? [lodo / peso, folhas / peso] : [0, 0], peso };
    },
  };
}

/** A7f: a célula com nível `nivel` é água da cheia na zona de nível máximo `nivelZona`? */
export function celulaDaCheia(nivel: number, nivelZona: number): boolean {
  return Number.isFinite(nivelZona) && nivel <= nivelZona + TOLERANCIA_NIVEL_CHEIA;
}

/**
 * A7f: profundidade da margem na zona da cheia. A água que transborda tem o
 * nível do rio, mas é rasa (1–10 cm) na célula: o `profundidadePlana` limita
 * o plano a 2× a interpolação e pesa pela célula mais funda, e onde o chão
 * fino desce abaixo do nível a beira parava no desenho das células de 1 u.
 * Na cheia (`peso` = `pesoCheia`) vale também o plano inteiro, `nivel −
 * chão` com o chão fino — o maior dos dois: a faixa que a simulação alagou
 * continua alagada e o baixio junto dela enche até o nível.
 */
export function profundidadeCheia(nivel: number, chao: number, pocaPlana: number, peso: number): number {
  const w = clamp01(peso);
  if (!(w > 0) || !Number.isFinite(nivel - chao)) return pocaPlana;
  return Math.max(pocaPlana, pocaPlana + (nivel - chao - pocaPlana) * w);
}

/** B59: faixa (u) água adentro em que a cobertura da grade vai de 1 à da mistura com a lâmina fixa. */
export const FAIXA_COBERTURA_CHEIA = 0.75;

/**
 * B59: cobertura da lâmina da grade junto do rio, em qualquer nível. A `mistura`
 * (`pesoCheia` junto da água fixa) é a troca entre as duas lâminas e só vale
 * onde a fixa desenha. Fora do contorno dela (`borda` ≤ 0) não há nada por
 * baixo: com a mistura ali, a terra alagada ao lado do rio aparecia seca
 * entre ele e a água de fora.
 */
export function coberturaNaCheia(mistura: number, borda: number): number {
  return Math.max(mistura, 1 - clamp01(borda / FAIXA_COBERTURA_CHEIA));
}

/**
 * Fluxo visual da água de grade no ponto: `[dirX, dirZ, velocidade, corredeira]`,
 * no mesmo formato do `fluxoVisual` da água fixa (atributo `fluxoAgua`).
 * `fx, fz` é a vazão interpolada (`Agua.fluxo`), `prof` a profundidade ali.
 */
export function fluxoVisualGrade(fx: number, fz: number, prof: number): [number, number, number, number] {
  const q = Math.hypot(fx, fz);
  if (!(q > 1e-6) || !Number.isFinite(prof)) return [0, 0, 0, 0];
  const v = FATOR_VEL_GRADE * q / Math.max(prof, PROF_FLUXO_MIN);
  if (v < VEL_GRADE_PARADA) return [0, 0, 0, 0];
  const vel = Math.min(CORRENTEZA_MAX, v);
  const corr = smoothstep(CORREDEIRA_GRADE_INICIO, CORREDEIRA_GRADE_CHEIA, vel) * CORREDEIRA_GRADE_MAX;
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
  const w = clamp01(pesoA);
  const vx = a[0] * a[2] * w + b[0] * b[2] * (1 - w);
  const vz = a[1] * a[2] * w + b[1] * b[2] * (1 - w);
  const v = Math.hypot(vx, vz);
  const corr = a[3] * w + b[3] * (1 - w);
  return v > 1e-6 ? [vx / v, vz / v, v, corr] : [0, 0, 0, corr];
}

/**
 * Margem d'água da lâmina da grade numa treliça `lado × linhas` (passo
 * `passo` u), em pedaços (AC19, `obraDistanciaMargem`). `prof[i]` é a
 * profundidade visual do vértice; `NaN` marca um vértice fora da malha (seco,
 * sem vizinho molhado). Positiva na água, negativa em terra, grampeada em
 * ±`maximo`.
 */
export function* obraMargemDaGrade(
  prof: ArrayLike<number>,
  lado: number,
  linhas: number,
  passo: number,
  limiar = LIMIAR_MARGEM_POCA,
  maximo = MARGEM_MAX,
): Generator<void, Float32Array, void> {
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
  yield;
  return yield* obraDistanciaMargem(nivel, chao, lado, linhas, passo, maximo);
}

/**
 * A7b: tempo (s) com que a profundidade DESENHADA segue a da simulação. A
 * chuva molha 1/9 da área por passo (um pulso por célula a cada 0,3 s) e a
 * película liga e desliga perto do limiar: desenhada direto, a borda da poça
 * piscava e se deformava a cada refazer da malha.
 */
export const TAU_PROF_VISUAL = 0.8;
/** Diferença (u) abaixo da qual a profundidade visual encosta na da simulação. */
export const ENCOSTA_PROF_VISUAL = 1e-4;

/**
 * Aproxima `visual` de `alvo` por `dt` segundos (relaxação exponencial de
 * constante `tau`); as células `fixas` (rio/mar fixo, nível constante) copiam
 * direto. Devolve quantas células mudaram (0 = já igual, nada a refazer).
 */
export function relaxarProfundidade(
  visual: Float32Array, alvo: ArrayLike<number>, dt: number,
  fixas?: { has(i: number): boolean }, tau = TAU_PROF_VISUAL,
): number {
  const k = dt > 0 && Number.isFinite(dt) ? 1 - Math.exp(-dt / Math.max(tau, 1e-3)) : 0;
  let mudou = 0;
  for (let i = 0; i < visual.length; i++) {
    const a = alvo[i], v = visual[i];
    if (v === a) continue;
    mudou++;
    if (fixas?.has(i)) { visual[i] = a; continue; }
    let n = v + (a - v) * k;
    if (Math.abs(a - n) < ENCOSTA_PROF_VISUAL) n = a;
    visual[i] = n;
  }
  return mudou;
}
