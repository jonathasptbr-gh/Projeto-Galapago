/**
 * CAMADA DE FRUTO (item 2, F1) — pura e determinística.
 *
 * Três partes, reaproveitáveis pelo F2 (arbustos e chão), que só precisa de
 * fenologia nova em `dados/frutos.json` e de chamar `pontosDoFruto` com as
 * âncoras da planta dele:
 *
 * 1. **Fenologia** (`estadoDoFruto`): pela fração do ano e pelo sorteio do
 *    fruto, em que fase ele está — flor, verde, maduro, no chão ou nada —, o
 *    tamanho e a cor. Cada fruto tem um atraso próprio (±`espalhamento`), então
 *    a árvore floresce e amadurece aos poucos; parte das flores não vinga
 *    (`pega`) e parte do maduro some na árvore em vez de cair (`cai`).
 * 2. **Lugar** (`pontosDoFruto`): cada âncora da malha (ponta de galho) vira
 *    um cacho de `por_ancora` frutos no espaço da malha, que passa pela curva
 *    da árvore da beira (`curvarPonto`), pela escala de porte, pelo giro e pela
 *    posição — a mesma conta da instância da copa. Cada fruto guarda também o
 *    ponto no chão onde cai (sorteado em volta da projeção do galho) e se ali
 *    é água (o fruto que cai no rio some).
 * 3. **Buffers** (`preencherFrutos`): os pontos de um chunk e a fração do ano
 *    viram matrizes, cores e a base da árvore (para o vento da copa) só dos
 *    frutos visíveis — o desenho (`frutos_view.ts`) só copia.
 *
 * Nada aqui sabe de `three` nem de DOM; o sorteio é `hash2` da posição.
 */

import frutosJson from '../../../dados/frutos.json';
import calendarioJson from '../../../dados/calendario.json';
import registroFlora from '../../../dados/flora_especies.json';
import { hexParaRgb01, misturarRgb, type Rgb } from './cor';
import { hash2 } from './mapa/ruido';
import { clamp01, smoothstep } from './rng';
import { curvarPonto, type CurvaArvore } from './curva_arvore';
import { rigidezDaArvore } from './dobra_arvore';
import type { FormaF2 } from './flora_f2';
import { codigoDaPlanta } from './tomba_planta';

/** E3c: `podre` é o fruto comível no chão depois dos dias bons (faz mal leve). */
export type FaseFruto = 'nada' | 'flor' | 'verde' | 'maduro' | 'chao' | 'podre';
export type FormaFruto = 'redondo' | 'oval' | 'ourico' | 'pinha' | 'pera' | 'umbela' | 'cogumelo_largo' | 'cogumelo_alto' | 'prateleira';
/**
 * F2: as formas desenhadas com a malha de cogumelo (chapéu e pé, `frutos_view`)
 * em vez do icosaedro — uma instância à parte por chunk.
 */
export const FORMAS_COGUMELO: ReadonlySet<FormaFruto> = new Set(['cogumelo_largo', 'cogumelo_alto']);

export interface FenologiaFruto {
  fruto: string;
  forma: FormaFruto;
  /** Raio do fruto maduro, em unidades do mundo. */
  raio: number;
  /** F2: raio do tufo da flor (padrão: o maior entre o raio e 0,06; a baga miúda tem flor miúda). */
  raioFlor: number;
  porAncora: number;
  /** Raio do cacho em volta da âncora (unidades da malha). */
  cacho: number;
  /** Janela da flor (fração do ano) ou `null` (a conífera não floresce à vista). */
  flor: [number, number] | null;
  verde: number;
  maduro: number;
  queda: number;
  chaoAte: number;
  espalhamento: number;
  pega: number;
  cai: number;
  tamanhoVerde: number;
  corFlor: Rgb;
  corVerde: Rgb;
  corMaduro: Rgb;
  corChao: Rgb;
  /** E3c: árvore (fica metade dos frutos e é derrubável); a moita e o chão, não. */
  arvore: boolean;
  /** E3c: se come (comestível ou tóxico, pelo registro): só o comível apodrece. */
  comivel: boolean;
  /**
   * CAM1: o fruto nasce na COPA de uma árvore (a que a câmera deixa
   * transparente): toda espécie que não é moita (`f2` do registro) nem
   * cogumelo. Diferente de `arvore` (E3c), que deixa de fora conífera e tília.
   */
  naCopa: boolean;
}

interface FrutoJson {
  fruto: string; forma: string; raio: number; raio_flor?: number; por_ancora: number; cacho: number;
  flor: number[] | null; verde: number; maduro: number; queda: number; chao_ate: number;
  espalhamento: number; pega: number; cai: number; tamanho_verde: number;
  cor_flor: string; cor_verde: string; cor_maduro: string; cor_chao: string;
  arvore?: boolean;
}

/** O que a espécie da camada de fruto é para quem a come. */
export interface Comida {
  /** `comestivel`, `toxico` ou `nao_comestivel` (o scanner do registro). */
  scanner: string;
}

/** As comidas por espécie de fruto: árvores (F1), moitas e chão (F2), cogumelos. */
export const COMIDAS: Readonly<Record<string, Comida>> = (() => {
  const out: Record<string, Comida> = {};
  const reg = registroFlora as unknown as Record<string, unknown>;
  for (const grupo of ['especies', 'f2', 'cogumelos', 'serra', 'frias']) {
    const g = reg[grupo] as Record<string, { comida?: Comida }> | undefined;
    if (!g || typeof g !== 'object') continue;
    for (const [chave, e] of Object.entries(g)) {
      if (e && typeof e === 'object' && e.comida) out[chave] = { scanner: e.comida.scanner };
    }
  }
  return out;
})();

/** A fruta é algo que se come (comestível ou tóxico); a pinha não. */
export function seCome(especie: string): boolean {
  const c = COMIDAS[especie];
  return !!c && (c.scanner === 'comestivel' || c.scanner === 'toxico');
}

/** CAM1: as espécies que não crescem em copa de árvore (moitas F2 e cogumelos). */
const FORA_DA_COPA: ReadonlySet<string> = (() => {
  const reg = registroFlora as unknown as Record<string, unknown>;
  const out = new Set<string>();
  for (const grupo of ['f2', 'cogumelos', 'serra']) {
    const g = reg[grupo];
    if (g && typeof g === 'object') for (const chave of Object.keys(g)) out.add(chave);
  }
  return out;
})();

function lerFenologia(chave: string, j: FrutoJson): FenologiaFruto {
  return {
    arvore: j.arvore === true,
    naCopa: !FORA_DA_COPA.has(chave) && !j.forma.startsWith('cogumelo') && j.forma !== 'prateleira',
    comivel: seCome(chave),
    fruto: j.fruto,
    forma: j.forma as FormaFruto,
    raio: j.raio,
    raioFlor: j.raio_flor ?? Math.max(j.raio, 0.06),
    porAncora: j.por_ancora,
    cacho: j.cacho,
    flor: j.flor ? [j.flor[0], j.flor[1]] : null,
    verde: j.verde,
    maduro: j.maduro,
    queda: j.queda,
    chaoAte: j.chao_ate,
    espalhamento: j.espalhamento,
    pega: j.pega,
    cai: j.cai,
    tamanhoVerde: j.tamanho_verde,
    corFlor: hexParaRgb01(j.cor_flor),
    corVerde: hexParaRgb01(j.cor_verde),
    corMaduro: hexParaRgb01(j.cor_maduro),
    corChao: hexParaRgb01(j.cor_chao),
  };
}

const TABELA = (frutosJson as { especies: Record<string, FrutoJson> }).especies;
/** As espécies com fruto, numa ordem fixa (o índice vai no buffer). */
export const ESPECIES_FRUTO: readonly string[] = Object.keys(TABELA);
const FENOLOGIAS: readonly FenologiaFruto[] = ESPECIES_FRUTO.map((e) => lerFenologia(e, TABELA[e]));

// --- E3c: menos frutos, destaque, chão bom e podre -------------------------------

interface E3cJson {
  fracao_arvore: number;
  destaque: { saturacao: number; brilho: number; contorno: number };
  derruba: number[];
  raio_sopro_m: number;
  bom_dias: number[];
  podre_dias: number;
  /** E3d: duração (s reais) da queda animada do derrubado e o quique (fração da altura). */
  queda_s: number;
  quique: number;
  /** B42: todo fruto × `escala`; no chão × `chao_x` a mais e erguido `chao_sobe` u (acima da grama). */
  escala: number;
  chao_x: number;
  chao_sobe: number;
}
/** E3c (`dados/frutos.json`, bloco `e3c`). */
export const E3C: Readonly<E3cJson> = (frutosJson as unknown as { e3c: E3cJson }).e3c;

/** Dias de jogo num ano (o calendário: 4 meses de 28 dias). */
export const DIAS_POR_ANO: number = (() => {
  const e = (calendarioJson as { escala: { dias_por_mes: number; meses_por_ano: number } }).escala;
  return e.dias_por_mes * e.meses_por_ano;
})();

/**
 * E3c: os testes do operador (⚙ › MEDIÇÃO E TESTES). `maduros`: todo fruto que
 * vinga fica maduro na planta, fora do calendário (as quedas valem).
 */
export const FRUTOS_TESTE = { maduros: false };
/** Dias bons do comível no chão (de `bom_dias[0]` a `bom_dias[1]`), pelo sorteio do fruto. */
export function diasBons(h1: number, h3: number): number {
  const [a, b] = E3C.bom_dias;
  const t = (h1 * 13.7 + h3 * 7.1) % 1;
  return a + (b - a) * t;
}

/**
 * E3c: o comível no chão há `dias` dias de jogo — bom (`chao`) até `bom`
 * dias, depois `podre` por `podre_dias`, depois some (`null`).
 */
export function estadoNoChao(f: FenologiaFruto, dias: number, bom: number): EstadoFruto | null {
  if (!(dias >= 0)) return null;
  if (dias < bom) {
    return { fase: 'chao', tamanho: 1, cor: misturarRgb(f.corMaduro, f.corChao, 0.3 * suave(dias / bom)) };
  }
  const t = (dias - bom) / Math.max(1e-6, E3C.podre_dias);
  if (t >= 1) return null;
  // Podre: escurece além da cor do chão e murcha.
  return { fase: 'podre', tamanho: 1 - 0.4 * suave(t), cor: misturarRgb(f.corChao, [0.16, 0.12, 0.08], 0.35 + 0.4 * suave(t)) };
}

export function indiceDaEspecie(especie: string): number {
  return ESPECIES_FRUTO.indexOf(especie);
}
export function fenologiaDe(especie: string | number): FenologiaFruto | null {
  const i = typeof especie === 'number' ? especie : indiceDaEspecie(especie);
  return FENOLOGIAS[i] ?? null;
}

/** Fração do ano (0 = início da primavera) do estado do relógio (`Tempo.estado()`). */
export function fracaoDoAno(e: { diaNoAno: number; diasPorAno: number; hora: number }): number {
  const f = (e.diaNoAno + e.hora / 24) / Math.max(1, e.diasPorAno);
  return f - Math.floor(f);
}

export interface EstadoFruto {
  fase: FaseFruto;
  /** Multiplica o raio (0 = invisível). */
  tamanho: number;
  cor: Rgb;
}

const NADA: EstadoFruto = { fase: 'nada', tamanho: 0, cor: [0, 0, 0] };

/** A rampa suave 0..1, aparada fora da faixa. */
const suave = (t: number): number => smoothstep(0, 1, t);

/** Fase de um fruto pelo tempo `u` já descontado o atraso dele (pode passar de 1). */
function faseEm(f: FenologiaFruto, u: number, vinga: boolean, cai: boolean, queda: number, bom: number): EstadoFruto | null {
  if (f.flor && u >= f.flor[0] && u < f.flor[1]) {
    const t = (u - f.flor[0]) / (f.flor[1] - f.flor[0]);
    // A flor abre e murcha; a que vinga passa direto ao fruto verde pequeno.
    const abre = suave(t / 0.2), murcha = vinga ? 1 : 1 - suave((t - 0.75) / 0.25);
    return { fase: 'flor', tamanho: 0.85 * abre * murcha, cor: f.corFlor };
  }
  if (!vinga) return null;
  if (u >= f.verde && u < f.maduro) {
    const t = (u - f.verde) / (f.maduro - f.verde);
    return { fase: 'verde', tamanho: f.tamanhoVerde + (1 - f.tamanhoVerde) * suave(t / 0.85), cor: f.corVerde };
  }
  if (u >= f.maduro && u < queda) {
    const t = (u - f.maduro) / Math.max(1e-6, queda - f.maduro);
    // Vira de cor no começo; o que não cai murcha (comido, seco) no fim.
    const murcha = cai ? 1 : 1 - 0.6 * suave((t - 0.7) / 0.3);
    const vira = suave(t / 0.3);
    return { fase: 'maduro', tamanho: murcha, cor: misturarRgb(f.corVerde, f.corMaduro, vira) };
  }
  // E3c: o comível no chão fica bom uns dias, apodrece e some (não espera o `chao_ate`).
  if (cai && f.comivel && u >= queda) return estadoNoChao(f, (u - queda) * DIAS_POR_ANO, bom);
  if (cai && u >= queda && u < f.chaoAte) {
    const t = (u - queda) / Math.max(1e-6, f.chaoAte - queda);
    // No chão escurece e encolhe até sumir (apodrece, é comido, enterra).
    return { fase: 'chao', tamanho: 1 - 0.75 * suave((t - 0.55) / 0.45), cor: misturarRgb(f.corMaduro, f.corChao, suave(t / 0.5)) };
  }
  return null;
}

/**
 * O estado de um fruto na fração do ano `fracao`. `h1..h3` em [0, 1) são o
 * sorteio dele (atraso, vingar/cair, dia da queda).
 */
export function estadoDoFruto(f: FenologiaFruto, fracao: number, h1: number, h2: number, h3: number): EstadoFruto {
  let u = fracao - (h1 * 2 - 1) * f.espalhamento;
  u -= Math.floor(u);
  const vinga = h2 < f.pega;
  // Entre os que vingam, a fração `cai` vai ao chão (o sorteio é o mesmo h2, reescalado).
  const cai = vinga && h2 / f.pega < f.cai;
  const queda = f.queda + (h3 - 0.5) * 0.06;
  const bom = diasBons(h1, h3);
  return faseEm(f, u, vinga, cai, queda, bom) ?? faseEm(f, u + 1, vinga, cai, queda, bom) ?? NADA;
}

/**
 * E3c: as quedas fora do calendário (o fruto derrubado), por semente e lugar
 * do galho; `quando` dá a fração do ano em que caiu, ou `null`.
 * (`sim/derrubar.Quedas` é o registro da sessão.)
 */
export interface RegistroQuedas {
  readonly tamanho: number;
  quando(semente: number, x: number, z: number): number | null;
  /** A árvore foi cortada há pouco, com ele já no chão? */
  largado(semente: number, x: number, z: number, fracao: number): boolean;
  esquecer(semente: number, x: number, z: number): void;
}

/** Fases que contam como "fruto que ainda está no ciclo" (maduro ou no chão). */
const NO_CICLO: ReadonlySet<FaseFruto> = new Set<FaseFruto>(['maduro', 'chao', 'podre']);

/** Quanto o relógio pode voltar (dias) com o fruto derrubado ainda por cair (o azevinho fica 56 maduro no galho); além disso a queda é a do ano passado. */
const VOLTA_DIAS = 56;

/** Dias de jogo desde a fração `de` até `ate` (o ano dá a volta). */
export function diasDesde(de: number, ate: number): number {
  const d = (ate - de) % 1;
  return (d < 0 ? d + 1 : d) * DIAS_POR_ANO;
}

/**
 * E3c: o estado de AGORA de um fruto: o do calendário (ou maduro, no teste
 * `FRUTOS_TESTE.maduros`) e, se ele foi derrubado (`quedas`), o do chão desde a
 * queda — bom, podre ou sumido. O registro esquece a queda quando o fruto já
 * sumiu do chão e o calendário saiu do ciclo dele (no próximo ano ele cresce).
 */
export function estadoAgora(
  f: FenologiaFruto,
  fracao: number,
  semente: number,
  x: number,
  z: number,
  quedas?: RegistroQuedas | null,
): EstadoFruto {
  const [h1, h2, h3] = sorteiosDoFruto(semente);
  const e = FRUTOS_TESTE.maduros
    ? (h2 < f.pega ? { fase: 'maduro' as const, tamanho: 1, cor: f.corMaduro } : NADA)
    : estadoDoFruto(f, fracao, h1, h2, h3);
  if (!quedas || quedas.tamanho === 0) return e;
  const q = quedas.quando(semente, x, z);
  if (q === null) return e;
  const dias = diasDesde(q, fracao);
  // R26: o tempo voltou para antes da queda, e o fruto está no galho.
  if (dias > DIAS_POR_ANO - VOLTA_DIAS) return e;
  const chao = estadoNoChao(f, dias, diasBons(h1, h3));
  if (chao) return chao;
  if (!NO_CICLO.has(e.fase)) quedas.esquecer(semente, x, z);
  return NADA;
}

/**
 * E3d (operador, 2026-12-17): a QUEDA do fruto derrubado, em vez de aparecer
 * direto no chão. `t` é o progresso (0 no galho, 1 no chão); `galho` e
 * `chao` são os dois lugares (x, y, z). Cai com gravidade nos primeiros 65 %
 * (indo na horizontal até onde rola), quica uma vez (`quique` × a altura, até
 * 0,35 u) e assenta.
 */
export function posicaoNaQueda(
  t: number,
  galho: readonly [number, number, number],
  chao: readonly [number, number, number],
  quique: number = E3C.quique,
): [number, number, number] {
  const u = clamp01(t);
  const A = 0.65;
  const k = Math.min(1, u / A);
  const x = galho[0] + (chao[0] - galho[0]) * k;
  const z = galho[2] + (chao[2] - galho[2]) * k;
  const queda = Math.max(0, galho[1] - chao[1]);
  if (u < A) return [x, galho[1] - queda * k * k, z];
  const s = (u - A) / (1 - A);
  const h = Math.min(0.35, quique * queda);
  return [x, chao[1] + h * 4 * s * (1 - s), z];
}

// --- âncoras na casca da copa ---------------------------------------------------

/** Folhas além da âncora que ainda a escondem (o fruto fica na casca, não fora dela). */
const FOLHAS_POR_FORA = 3;
/** Raio do cilindro (unidades da malha) em que se contam as folhas à frente. */
const CILINDRO_CASCA = 0.45;
/** Quanto a âncora pode andar para fora, no máximo (unidades da malha). */
export const CASCA_MAX = 1.6;

/**
 * As âncoras da oficina ficam na ponta do galho, ~2 u do eixo, mas a copa de
 * cartões vai a ~3 u: o fruto ali some dentro das folhas. Cada âncora anda
 * para fora, na direção que sai do centro das folhas, até restarem só
 * `FOLHAS_POR_FORA` vértices de folha à frente dela (num cilindro estreito):
 * é a casca da copa, onde o fruto se vê. Feito uma vez por malha ao carregar.
 */
export function ancoraNaCasca(
  ancoras: readonly (readonly number[])[],
  folhas: ArrayLike<number>,
): number[][] {
  let cx = 0, cy = 0, cz = 0;
  const nv = Math.floor(folhas.length / 3);
  for (let i = 0; i < nv * 3; i += 3) { cx += folhas[i]; cy += folhas[i + 1]; cz += folhas[i + 2]; }
  if (nv) { cx /= nv; cy /= nv; cz /= nv; }
  const saida: number[][] = [];
  const frente: number[] = [];
  for (const a of ancoras) {
    let ux = a[0] - cx, uy = a[1] - cy, uz = a[2] - cz;
    // Para fora e um pouco para cima: o fruto aparece na borda da copa vista do alto.
    const lh = Math.hypot(ux, uz);
    if (lh < 1e-6) { saida.push([a[0], a[1], a[2]]); continue; }
    uy = Math.max(uy, 0);
    const l = Math.hypot(ux, uy, uz);
    ux /= l; uy /= l; uz /= l;
    frente.length = 0;
    for (let i = 0; i < nv * 3; i += 3) {
      const dx = folhas[i] - a[0], dy = folhas[i + 1] - a[1], dz = folhas[i + 2] - a[2];
      const s = dx * ux + dy * uy + dz * uz;
      if (s <= 0) continue;
      const px = dx - ux * s, py = dy - uy * s, pz = dz - uz * s;
      if (px * px + py * py + pz * pz < CILINDRO_CASCA * CILINDRO_CASCA) frente.push(s);
    }
    frente.sort((p, q) => q - p);
    const t = frente.length > FOLHAS_POR_FORA ? Math.min(CASCA_MAX, frente[FOLHAS_POR_FORA]) : 0;
    saida.push([a[0] + ux * t, a[1] + uy * t, a[2] + uz * t]);
  }
  return saida;
}

/**
 * As âncoras de fruto do asset (`meta.ancoras` do `flora_f1.json`, por nome
 * `Macieira_0`), já na casca da copa `Folhas_<nome>` dele.
 */
export function ancorasDoAsset(
  ancoras: Readonly<Record<string, readonly (readonly number[])[]>>,
  malhas: Readonly<Record<string, { v?: ArrayLike<number> }>>,
): Record<string, number[][]> {
  const out: Record<string, number[][]> = {};
  for (const nome of Object.keys(ancoras).sort()) {
    const folhas = malhas[`Folhas_${nome}`]?.v;
    // A copa resumida (sem vértices) já traz as âncoras na casca (`tools/flora/copa_resumo.mjs`).
    out[nome] = folhas?.length ? ancoraNaCasca(ancoras[nome], folhas) : ancoras[nome].map((a) => [a[0], a[1], a[2]]);
  }
  return out;
}

// --- lugar dos frutos -------------------------------------------------------

/** Floats por fruto no buffer de pontos. */
export const PASSO_FRUTO = 15;
/*
 * Layout de um fruto (15 floats):
 *  0..2  ponto no galho (mundo)     3..5  ponto no chão (mundo; y = chão)
 *  6..8  base da árvore (mundo)     9     vento (B50): rigidez da árvore; negativo, o código da moita (R2, `codigoDaPlanta`); 0, parado
 *  10    índice da espécie          11    semente inteira do fruto (gera h1..h3)
 *  12..14  R53: o centro da vara dele a partir da base (mundo), na moita de vara; zero nos outros
 * O y do chão é NaN quando o fruto cairia na água (ele some em vez de cair).
 */

export interface ArvoreComFruto {
  especie: string;
  /** Âncoras no espaço da malha (as do `flora_f1.json`, por variante); na moita de vara, com o centro da vara (Mx, My, Mz) no fim. */
  ancoras: readonly (readonly number[])[];
  x: number;
  y: number;
  z: number;
  giro: number;
  /** Escala da instância (largura, altura, largura). */
  escala: readonly [number, number, number];
  /** `[dx, dz, ângulo, −encaixe]` da copa da árvore curvada da beira (L5/T2b: só translada), ou nada. */
  curva?: readonly [number, number, number, number];
  /** F2: a forma da moita, que balança com o vento das plantas baixas (R2, `sim/tomba_planta`), não com o da árvore. */
  planta?: FormaF2;
  /** O fruto não balança (a copa do tronco caído). */
  parado?: boolean;
}

/** O centro da vara de uma âncora (os três últimos números dela) no mundo, a partir da base da moita; sem vara, zero. */
function hasteNoMundo(a: readonly number[], cos: number, sen: number, [sx, sy, sz]: readonly [number, number, number]): [number, number, number] {
  if (a.length < 6) return [0, 0, 0];
  const x = a[3] * sx, z = a[5] * sz;
  return [x * cos + z * sen, a[4] * sy, z * cos - x * sen];
}

const SAL_FRUTO = 0x5f7a;
/** Raio (mundo) em que o fruto pode rolar ao cair, além da projeção do galho. */
export const ROLA_NO_CHAO = 0.45;

/**
 * Os frutos de uma árvore, empilhados em `saida` (PASSO_FRUTO floats cada).
 * `chao(x, z)` dá a altura do chão; `agua(x, z)`, se o ponto é água. Devolve
 * quantos frutos entraram.
 */
export function pontosDoFruto(
  arv: ArvoreComFruto,
  chao: (x: number, z: number) => number,
  agua: ((x: number, z: number) => boolean) | null,
  saida: number[],
): number {
  const fen = fenologiaDe(arv.especie);
  if (!fen || !arv.ancoras.length) return 0;
  const ie = indiceDaEspecie(arv.especie);
  const curva: CurvaArvore | null = arv.curva && arv.curva[2] > 0
    ? { dx: arv.curva[0], dz: arv.curva[1], angulo: arv.curva[2], comprimento: arv.curva[3] }
    : null;
  const c = Math.cos(arv.giro), s = Math.sin(arv.giro);
  const [sx, sy, sz] = arv.escala;
  // Semente da árvore pela posição (a mesma árvore, os mesmos frutos).
  const qx = Math.floor(arv.x * 16), qz = Math.floor(arv.z * 16);
  // E3c: na árvore fica só a fração `fracao_arvore` dos frutos (sorteio fixo por fruto).
  const fica = fen.arvore ? E3C.fracao_arvore : 1;
  let n = 0;
  for (let a = 0; a < arv.ancoras.length; a++) {
    const p = arv.ancoras[a];
    for (let k = 0; k < fen.porAncora; k++) {
      const sal = SAL_FRUTO + a * 97 + k * 13;
      if (fica < 1 && hash2(qx, qz, sal + 6) >= fica) continue;
      // Cacho: um ponto numa bola achatada em volta da ponta, puxado para baixo
      // (o fruto pende do galho).
      const ang = hash2(qx, qz, sal) * Math.PI * 2;
      const r = fen.cacho * Math.sqrt(hash2(qx, qz, sal + 1));
      const dy = -fen.cacho * (0.15 + 0.6 * hash2(qx, qz, sal + 2));
      const local: [number, number, number] = [p[0] + Math.cos(ang) * r, p[1] + dy, p[2] + Math.sin(ang) * r];
      const q = curva ? curvarPonto(local, curva) : local;
      // Escala, giro em Y (a mesma rotação de `comporGiroY`) e posição.
      const lx = q[0] * sx, ly = q[1] * sy, lz = q[2] * sz;
      const gx = arv.x + lx * c + lz * s;
      const gy = arv.y + ly;
      const gz = arv.z - lx * s + lz * c;
      const angC = hash2(qx, qz, sal + 3) * Math.PI * 2;
      const rc = ROLA_NO_CHAO * Math.sqrt(hash2(qx, qz, sal + 4));
      const cx = gx + Math.cos(angC) * rc, cz = gz + Math.sin(angC) * rc;
      const naAgua = agua ? agua(cx, cz) : false;
      saida.push(
        gx, gy, gz,
        cx, naAgua ? NaN : chao(cx, cz), cz,
        arv.x, arv.y, arv.z, arv.parado ? 0 : arv.planta ? codigoDaPlanta(arv.planta, sy) : rigidezDaArvore(sx, sy),
        ie, Math.floor(hash2(qx, qz, sal + 5) * 0x7fffff),
        ...hasteNoMundo(p, c, s, arv.escala),
      );
      n++;
    }
  }
  return n;
}

/**
 * F2: um tufo de `n` cogumelos (espécie `especie`) em volta de `(cx, cz)`,
 * até `raio` u, no chão. Nascem e murcham no lugar: o ponto "no galho" é o
 * próprio chão, sem vento (escala do vento 0) e sem queda. Onde `pega` diz não, o pé falta. Devolve quantos.
 */
export function pontosDoCogumelo(
  especie: string,
  cx: number,
  cz: number,
  n: number,
  raio: number,
  chao: (x: number, z: number) => number,
  saida: number[],
  pega?: (x: number, z: number) => boolean,
): number {
  const ie = indiceDaEspecie(especie);
  if (ie < 0) return 0;
  let postos = 0;
  const qx = Math.floor(cx * 16), qz = Math.floor(cz * 16);
  for (let k = 0; k < n; k++) {
    const sal = SAL_FRUTO + 7001 + k * 17;
    const ang = hash2(qx, qz, sal) * Math.PI * 2;
    const r = raio * Math.sqrt(hash2(qx, qz, sal + 1));
    const x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r;
    if (pega && !pega(x, z)) continue;
    postos++;
    const y = chao(x, z) - 0.01;
    saida.push(x, y, z, x, y, z, x, y, z, 0, ie, Math.floor(hash2(qx, qz, sal + 5) * 0x7fffff), 0, 0, 0);
  }
  return postos;
}

/** Os três sorteios de um fruto a partir da semente guardada no buffer. */
export function sorteiosDoFruto(semente: number): [number, number, number] {
  const s = semente | 0;
  return [hash2(s, 1, SAL_FRUTO), hash2(s, 2, SAL_FRUTO), hash2(s, 3, SAL_FRUTO)];
}

// --- buffers do desenho ---------------------------------------------------------

/** Proporção (x, y, z) do sólido por forma: a bolota é oval, a pinha comprida, a pera alongada. */
export const PROPORCAO: Readonly<Record<FormaFruto, Rgb>> = {
  redondo: [1, 1, 1],
  oval: [0.85, 1.3, 0.85],
  ourico: [1.05, 0.95, 1.05],
  pinha: [0.8, 1.55, 0.8],
  // T2: a pera, mais comprida que a maçã e mais gorda que a bolota.
  pera: [0.9, 1.35, 0.9],
  // F2: a umbela da cenoura-selvagem (disco), os cogumelos (a malha de chapéu
  // e pé: o boleto atarracado, o mata-moscas alto) e a prateleira do ostra.
  umbela: [1.4, 0.4, 1.4],
  cogumelo_largo: [1.05, 0.85, 1.05],
  cogumelo_alto: [0.9, 1.35, 0.9],
  prateleira: [1.4, 0.4, 1.1],
};

export interface BuffersFruto {
  /** 16 floats por instância (coluna a coluna, como o `instanceMatrix`). */
  matrizes: Float32Array;
  /** RGB por instância. */
  cores: Float32Array;
  /** Base da árvore e a rigidez dela × o balanço (B50; 0 = no chão, sem vento). */
  bases: Float32Array;
  /** R53: o centro da vara do fruto a partir da base (mundo); zero fora da moita de vara. */
  hastes: Float32Array;
  /** Aceso (1): o alvo do ícone. */
  destaques: Float32Array;
  /**
   * CAM1: 1 = o fruto está no galho de uma ÁRVORE (`naCopa`) e some junto
   * com a copa na transparência da câmera (o cone de `oclusao_view`); 0 = no
   * chão, caindo, numa moita ou cogumelo (esses não ficam transparentes).
   */
  oclusoes: Float32Array;
}

/**
 * CAM1: o fruto acompanha a transparência da copa? Só o que está no galho de
 * uma árvore (a copa da árvore é a que o cone da câmera deixa transparente);
 * o caído, o que está caindo e o da moita ficam como estão.
 */
export function frutoSegueCopa(naCopa: boolean, noChao: boolean): boolean {
  return naCopa && !noChao;
}

export function novosBuffersFruto(capacidade: number): BuffersFruto {
  return {
    matrizes: new Float32Array(capacidade * 16),
    cores: new Float32Array(capacidade * 3),
    bases: new Float32Array(capacidade * 4),
    hastes: new Float32Array(capacidade * 3),
    destaques: new Float32Array(capacidade),
    oclusoes: new Float32Array(capacidade),
  };
}

/**
 * O fruto no galho (semente `s`) queimou, com `resta` (0..1) da copa ou do
 * arbusto dele? Cada um some num ponto da queima e volta no mesmo da rebrota,
 * antes de a folhagem acabar.
 */
export function frutoQueimado(resta: number, s: number): boolean {
  return resta < 0.6 + 0.35 * hash2(s, 0, SAL_FRUTO + 7);
}

/** O fruto nasce num galho que o fogo leva (o cogumelo, não)? */
const frutoDoGalho = (fen: FenologiaFruto): boolean => !FORMAS_COGUMELO.has(fen.forma);

/** O galho de um fruto (base da planta e semente dele) queimou? `naCopa` falso: é arbusto. */
export type GalhoQueimado = (baseX: number, baseZ: number, semente: number, naCopa: boolean) => boolean;

/** O fruto em `o` foi com o galho, queimado ou cortado? O derrubado e o que já estava no chão ficam; o que cairia depois, não. */
export function foiComOGalho(pontos: ArrayLike<number>, o: number, fen: FenologiaFruto, fase: FaseFruto, fracao: number, queimado: GalhoQueimado | null | undefined, quedas: RegistroQuedas | null | undefined): boolean {
  const s = pontos[o + 11] | 0;
  if (!queimado || !frutoDoGalho(fen) || !queimado(pontos[o + 6], pontos[o + 8], s, fen.naCopa)) return false;
  const x = pontos[o], z = pontos[o + 2], fica = !!quedas && (quedas.largado(s, x, z, fracao) || quedas.quando(s, x, z) !== null);
  return !fica || (fase !== 'chao' && fase !== 'podre');
}

/** Contagem por fase, para teste e medição. */
export type ContagemFases = Record<FaseFruto, number>;

/**
 * Escreve em `buf` só os frutos visíveis em `fracao` (fração do ano) e
 * devolve quantos são. `contagem`, se vier, soma por fase.
 */
export function preencherFrutos(
  pontos: Float32Array | readonly number[],
  fracao: number,
  buf: BuffersFruto,
  contagem?: ContagemFases,
  /** F2: só os cogumelos (`true`), só o resto (`false`) ou tudo (ausente). */
  cogumelos?: boolean,
  /** E3c: os derrubados (o estado do chão desde a queda). */
  quedas?: RegistroQuedas | null,
  /** E3d: o progresso (0–1) da queda animada do fruto derrubado agora, ou `null` (já no chão). */
  caindo?: ((semente: number, x: number, z: number) => number | null) | null,
  /** O fogo ou o corte levou o galho: o fruto que está nele não aparece (`foiComOGalho`). */
  queimado?: GalhoQueimado | null,
  /** O comido some do desenho. */
  comido?: ((semente: number, x: number, z: number, fase: FaseFruto) => boolean) | null,
  /** O alvo do ícone: só ele acende. */
  aceso?: ((semente: number, x: number, z: number) => boolean) | null,
): number {
  let n = 0;
  const total = Math.floor(pontos.length / PASSO_FRUTO);
  for (let i = 0; i < total; i++) {
    const o = i * PASSO_FRUTO;
    const fen = FENOLOGIAS[pontos[o + 10]];
    if (!fen) continue;
    if (cogumelos !== undefined && FORMAS_COGUMELO.has(fen.forma) !== cogumelos) continue;
    const e = estadoAgora(fen, fracao, pontos[o + 11] | 0, pontos[o], pontos[o + 2], quedas);
    if (contagem) contagem[e.fase]++;
    if (e.fase === 'nada' || e.tamanho <= 0.02) continue;
    const noChao = e.fase === 'chao' || e.fase === 'podre';
    if (noChao && !Number.isFinite(pontos[o + 4])) continue; // caiu na água
    if (foiComOGalho(pontos, o, fen, e.fase, fracao, queimado, quedas)) continue;
    if (comido?.(pontos[o + 11] | 0, pontos[o], pontos[o + 2], e.fase)) continue;
    const flor = e.fase === 'flor';
    // A flor é um tufo claro do tamanho de um fruto médio, achatado.
    const b42 = !flor;
    const r = (flor ? fen.raioFlor : fen.raio) * e.tamanho * (b42 ? E3C.escala * (noChao ? E3C.chao_x : 1) : 1);
    const prop = flor ? ([1.1, 0.7, 1.1] as Rgb) : PROPORCAO[fen.forma];
    let x = noChao ? pontos[o + 3] : pontos[o];
    // No chão o fruto deita meio afundado (a pinha deitada fica baixa).
    let y = noChao ? pontos[o + 4] + r * 0.55 + (b42 ? E3C.chao_sobe : 0) : pontos[o + 1];
    let z = noChao ? pontos[o + 5] : pontos[o + 2];
    // E3d: o derrubado ainda caindo do galho.
    const q = noChao && caindo ? caindo(pontos[o + 11] | 0, pontos[o], pontos[o + 2]) : null;
    if (q !== null) [x, y, z] = posicaoNaQueda(q, [pontos[o], pontos[o + 1], pontos[o + 2]], [x, y, z]);
    const m = n * 16;
    const ex = r * prop[0], ez = r * prop[2];
    const ey = noChao && fen.forma === 'pinha' ? r * 0.8 : r * prop[1];
    buf.matrizes[m] = ex; buf.matrizes[m + 1] = 0; buf.matrizes[m + 2] = 0; buf.matrizes[m + 3] = 0;
    buf.matrizes[m + 4] = 0; buf.matrizes[m + 5] = ey; buf.matrizes[m + 6] = 0; buf.matrizes[m + 7] = 0;
    buf.matrizes[m + 8] = 0; buf.matrizes[m + 9] = 0; buf.matrizes[m + 10] = ez; buf.matrizes[m + 11] = 0;
    buf.matrizes[m + 12] = x; buf.matrizes[m + 13] = y; buf.matrizes[m + 14] = z; buf.matrizes[m + 15] = 1;
    buf.cores[n * 3] = e.cor[0];
    buf.cores[n * 3 + 1] = e.cor[1];
    buf.cores[n * 3 + 2] = e.cor[2];
    buf.bases[n * 4] = pontos[o + 6];
    buf.bases[n * 4 + 1] = pontos[o + 7];
    buf.bases[n * 4 + 2] = pontos[o + 8];
    buf.bases[n * 4 + 3] = noChao ? 0 : pontos[o + 9];
    for (let k = 0; k < 3; k++) buf.hastes[n * 3 + k] = pontos[o + 12 + k];
    buf.destaques[n] = aceso?.(pontos[o + 11] | 0, pontos[o], pontos[o + 2]) ? 1 : 0;
    buf.oclusoes[n] = frutoSegueCopa(fen.naCopa, noChao) ? 1 : 0;
    n++;
  }
  return n;
}

/** @soTeste contador zerado para os testes somarem fases da fenologia. */
export function contagemVazia(): ContagemFases {
  return { nada: 0, flor: 0, verde: 0, maduro: 0, chao: 0, podre: 0 };
}
