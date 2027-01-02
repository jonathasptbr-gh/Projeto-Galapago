import { A_MAIS_MAX, pertoNaVista, tetoNaVista } from './sim/vista_larga';
import * as THREE from 'three';
import { comAguaPlana } from './agua_plana';
import {
  DEFS_MICRO, Microfauna, alturaNoVoo, defsPeixeRio, type Bicho, type ContextoMicro, type CorrenteMicro, type EspecieMicro, type ExtraMicro,
  type JogadorMicro, type MundoMicro,
} from './sim/microfauna';
import { luzDaAgua } from './agua_relevo_view';
import { GLSL_LUZ_DOS_ELEMENTOS, LUZ_DOS_ELEMENTOS, comLuzDaNoite, comSombraDaNoite } from './luz_dos_elementos';
import { subirAte } from './subir_atributo';
import { VIDA_EPICENTRO, type EpicentroAgua } from './sim/agua_fluidez';
import { GLSL_BICHO_ANIMA, anel, desenharRato, facesDoIcosaedro, novaMalhaBicho, poseDoBicho, viradoParaFora, COMPRIMENTO_BICHO, type Estacao } from './bichos_forma';
import { clamp01, smoothstep } from './sim/rng';
import { virarPara } from './sim/angulos';
import type { V3 } from './sim/v3';
import { debate, sobeNoTombo, virarNoTombo } from './tombo_view';

/**
 * MICROFAUNA (E3d): o desenho e a ligação. A regra é `sim/microfauna.ts`.
 * Cenário barato, em QUATRO chamadas com teto (o pool da sim tem no máximo
 * `populacao.max` bichos):
 * - **pontos** (`THREE.Points`): a nuvem de insetos (sempre pontos, 7 por
 *   nuvem) e, de longe (além de `desenho.perto_m`), o bicho miúdo vira um ponto;
 * - **formas** (`InstancedMesh` de UMA malha com quatro desenhos): o corpo
 *   mínimo (icosaedro, com a proporção e a cor da espécie), o **pássaro**
 *   (corpo, cabeça com bico, cauda e asas que abrem, batem, planam e fecham;
 *   a cabeça vira e bica), o **sapo** (corpo achatado, olhos e pernas que
 *   esticam no pulo) e o **rato** (`bichos_forma.desenharRato`, R18e). Cada
 *   instância mostra só o desenho dela (os outros triângulos colapsam num
 *   ponto no vértice): nenhuma chamada a mais. O pássaro, o sapo e o rato
 *   ficam em forma a qualquer distância;
 * - **buracos** (`InstancedMesh` de um disco escuro): a toca do rato;
 * - **água** (`microfauna-agua`, B51): o peixe (a sombra no leito e o
 *   corpo, logo abaixo da superfície), desenhado DEPOIS da lâmina (`ORDEM_AGUA_MICRO`).
 * Sem sombra projetada, sem textura.
 *
 * B51b: o anel na água saiu desta vista (era um quad claro que piscava por
 * cima de peixes que não se viam): a fuga, o arranque do peixe e o mergulho
 * do sapo viram **ondas da água** (`ondas`, epicentros isotrópicos), a
 * ondulação do próprio shader da lâmina, no mesmo rastro dela. O peixe ganhou o tamanho real (22–30 cm), o
 * dorso escuro quase opaco, a sombra no leito e a cauda que ondula; o sapo
 * fica na lama aberta da margem (`sim.lamaDoSapo`).
 *
 * B51c: o peixe é 3D (`geometriaDaAgua`, na mesma chamada da água) com o
 * gingado no vértice, e o nado é contínuo (`passoDoPeixe`: mola, fase da
 * cauda somada, avanço do arranque somado); entra e sai aos poucos. O sapo
 * ganhou forma de sapo (olhos saltados, pernas dobradas em Z, braços).
 *
 * Tamanho de leitura: a câmera é ortográfica; o pássaro, o sapo e o peixe
 * têm o tamanho real ou o piso de leitura (`PISO_LEITURA`), o maior. R18d
 * (operador: "tamanho de longe"): o piso não muda mais com a altura da
 * câmera — o tamanho que tinham com a câmera no alto vale também de perto.
 */

export interface MundoMicroView extends MundoMicro {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
  /** Quanto (m) a cheia subiu os rios e os lagos agora. */
  cheia?(): number;
}

export interface MicrofaunaView {
  /** Um quadro. R18: `extra` traz os abalos e o vento que leva os voadores. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicroView, extra?: ExtraMicro): void;
  /** Botão de teste: rato, pássaro, sapo e peixe em volta dela. */
  chamar(x: number, z: number, m: MundoMicroView): number;
  /** B51b: as ondulações dos bichos na água (no relógio `agora` da água), para o shader da lâmina. */
  ondas(agora: number): EpicentroAgua[];
  /** O chão mudou (cratera, aterro, troca de janela): relê a altura dos bichos parados e dos buracos no próximo quadro. */
  chaoMudou(): void;
  readonly sim: Microfauna;
  estado(): Record<string, unknown>;
}

/** Forma (meio-eixos, m) e cor de cada espécie; `alto` é a altura do corpo acima do chão. */
const FORMA: Record<EspecieMicro, { e: [number, number, number]; cor: number; alto: number }> = {
  insetos: { e: [0.03, 0.03, 0.03], cor: 0x26261e, alto: 0.6 },
  cigarra: { e: [0.08, 0.05, 0.05], cor: 0x3d4a24, alto: 1.1 },
  rato: { e: [0.15, 0.08, 0.08], cor: 0x6e6258, alto: 0.07 },
  // R18b: no chão, pousa no alto do capim (o cartão da grama tem 0,34 m × a altura do lugar,
  // `superficie.json`; medido na captura: a 0,14, 0,28 e 0,4 m o capim ainda o cobria); dentro dele sumia.
  passaro: { e: [0.12, 0.09, 0.08], cor: 0x8a5a36, alto: 0.5 },
  sapo: { e: [0.12, 0.085, 0.11], cor: 0x6a9a2a, alto: 0 },
  peixe: { e: [0.2, 0.055, 0.07], cor: 0xb8c2c8, alto: -0.07 },
};

const MAX = tetoNaVista(DEFS_MICRO.populacao.max, DEFS_MICRO.populacao.raio_m, A_MAIS_MAX);
const PONTOS_NUVEM = 7;
const MAX_PONTOS = MAX * PONTOS_NUVEM;
const MAX_BURACOS = 32;
/** R18: a nuvem de insetos desfeita abre até (1 + isto) × o raio. */
export const NUVEM_ABRE = 5;

/**
 * B51b: o PISO de leitura (m) de cada bicho. R18d: fixo, o mesmo com a câmera
 * no alto e de perto (antes descia com a altura da câmera). No tamanho
 * real, com a câmera no alto, o sapo de 11 cm dava 4–5 px de tela (medido na
 * captura do jogo): "do tamanho de pixels". Com o piso, ele não encolhe na
 * tela abaixo de ~11 px de comprimento (pássaro ~22, peixe ~17, a 844 px de
 * altura; o pássaro pousado, visto de cima com as asas fechadas, é uma gota
 * estreita e pede mais: a 0,42 m ainda dava ~6 px de largura). Com a
 * câmera no mais baixo (6 m) o mesmo tamanho fica ~3,1× maior na tela.
 */
export const PISO_LEITURA = { sapo: 0.28, passaro: 0.5, peixe: 0.46, rato: 0.36 } as const;
/** B51b/R18d: o comprimento desenhado (m): o real ou o piso de leitura, o maior — não depende da câmera. */
export function tamanhoDeLeitura(real: number, piso: number): number {
  return Math.max(real, piso);
}

/** B51: depois da lâmina (3) e da faixa do junco (4). */
export const ORDEM_AGUA_MICRO = 5;
/** B51/B51b: silhueta, sombra e arranque; os números da leitura sob a água. */
export const AGUA_MICRO = {
  /** B51c: o comprimento real do peixe (m): 26 a 35 cm pela fase (era 22–30: "um pouco maiores"); a sombra tem `largura` × o comprimento. */
  peixeMin: 0.26,
  peixeVar: 0.09,
  largura: 0.5,
  /** B51c: o dorso do peixe 3D fica `fundo` abaixo da superfície; o centro desce mais `dorso` × o comprimento. */
  dorso: 0.13,
  /** Abaixo da superfície (m): o dorso do peixe; a sombra fica no leito, um pouco mais funda e deslocada. */
  fundo: 0.012,
  sombraFundo: 0.06,
  sombraDesloc: [0.05, 0.07] as const,
  /** Opacidade da silhueta (o peixe nada no raso) e da sombra. */
  alfaPeixe: 0.9,
  alfaSombra: 0.38,
  /** O nado em volta da casa (m) e a volta (s). */
  raioNado: 0.35,
  voltaNado: 9,
  /** Arranque: a cada 5–9 s, 0,5 s mais rápido, com o flanco claro e uma onda na água. */
  arranqueMin: 5,
  arranqueVar: 4,
  arranqueS: 0.5,
  /** Janela (s) do anel no ciclo do arranque e do pulinho (a onda nasce no começo dela). */
  anelS: 1.3,
} as const;
/** B51b: a força das ondas (epicentros) — fuga e mergulho mais fortes que o arranque. */
export const ONDA_MICRO = { fuga: 0.55, mergulho: 0.5, arranque: 0.3, pulinho: 0.3, max: 4, arranqueAte: 10 } as const;
const TIPO = { peixe: 0, sombra: 1 } as const;
/** Teto da chamada da água: um corpo e uma sombra por bicho. */
const MAX_AGUA = MAX * 2;

/**
 * B51: o arranque do peixe no instante `t` (s): `u` 0–1 dentro do arranque
 * (−1 fora) e a idade do anel do último arranque (s; `Infinity` sem anel).
 */
export function arranqueDoPeixe(t: number, fase: number): { u: number; anel: number } {
  const P = AGUA_MICRO.arranqueMin + AGUA_MICRO.arranqueVar * fase;
  const c = (((t + fase * 37) % P) + P) % P;
  return { u: c < AGUA_MICRO.arranqueS ? c / AGUA_MICRO.arranqueS : -1, anel: c < AGUA_MICRO.anelS ? c : Infinity };
}

/**
 * B51c: o quanto o arranque já levou o peixe adiante na volta (rad),
 * CONTÍNUO: cada arranque soma `ARRANQUE_AVANCO` e fica somado (no B51b o
 * avanço voltava a zero 1,3 s depois — o peixe saltava para trás: o "corte").
 */
export const ARRANQUE_AVANCO = 2.2;
export function avancoDoArranque(t: number, fase: number): number {
  const P = AGUA_MICRO.arranqueMin + AGUA_MICRO.arranqueVar * fase;
  const s = t + fase * 37, n = Math.floor(s / P), c = s - n * P;
  const u = c < AGUA_MICRO.arranqueS ? Math.sin((c / AGUA_MICRO.arranqueS) * Math.PI * 0.5) : 1;
  return ARRANQUE_AVANCO * (n + u);
}

/** B51c: o nado do peixe (números do movimento desenhado; a regra continua na sim). */
export const NADO = {
  /** A mola que leva o peixe desenhado até o ponto da volta (ω, 1/s) e o teto de velocidade (m/s): livre e na fuga. */
  mola: 3.2, molaFuga: 7, vMax: 1.7, vMaxFuga: 3.8,
  /** Virada máxima (rad/s) e a curva do corpo por rad/s de virada (unidades da malha). */
  virada: 4.5, curva: 0.03, curvaMax: 0.12,
  /** Batida da cauda (Hz): parado e por comprimento de corpo por segundo; teto. */
  hzBase: 1.1, hzPorCorpo: 1.6, hzMax: 5.5,
  /** Amplitude: parado e o ganho até `ampCorpos` corpos/s. */
  ampBase: 0.6, ampGanho: 1.0, ampCorpos: 4,
  /** Entra (s) e sai (s) aos poucos; descendo `fundoSai` m enquanto some. */
  entraS: 1.4, saiS: 0.9, fundoSai: 0.07,
  /**
   * R25: chegando ao esconderijo (a `desceM` m dele) desce rumo ao fundo, até
   * `desceAte` da lâmina (no máximo `desceMax` m; no fundo do lago, `desceNoLago`), a `desceMs` m/s; só some
   * depois de entrar no feixe (a `dentroM` m do ponto).
   */
  desceM: 3, desceAte: 0.6, desceMax: 0.4, desceNoLago: 1, desceMs: 0.6, dentroM: 0.25,
} as const;

/** B51c: o peixe desenhado (posição, velocidade, rumo, fase da cauda, entrar/sair). */
export interface PeixeDesenhado {
  x: number; z: number; vx: number; vz: number; rumo: number; giro: number;
  fase: number; amp: number; curva: number; alfa: number; flanco: number;
  faseB: number; real: number;
  /** A superfície da água (m, mundo) onde ele está (a última lida). */
  sup: number;
  /** R25: quanto (m) desceu da superfície rumo ao fundo. */
  desce: number;
  /** O golpe que ele levou. */
  golpe: Bicho['golpe'];
}

/**
 * B51c: um passo do peixe desenhado rumo ao ponto `(px, pz)`; `alvoAlfa` 1 à vista, 0 sumindo.
 * B51d: `contra` é a corrente forte em que ele fica parado: o corpo vira de frente para ela (não
 * para onde anda) e a cauda bate como quem nada na velocidade da água.
 */
export function passoDoPeixe(
  p: PeixeDesenhado, dt: number, px: number, pz: number, fuga: boolean, alvoAlfa: number, alvoFlanco: number,
  contra: CorrenteMicro | null = null,
): void {
  // Passos de no máximo 1/30 s: a mola fica estável com o quadro longo.
  const n = Math.max(1, Math.ceil(dt / (1 / 30)));
  const h = dt / n;
  const w = fuga ? NADO.molaFuga : NADO.mola, vMax = fuga ? NADO.vMaxFuga : NADO.vMax;
  for (let i = 0; i < n; i++) {
    p.vx += (w * w * (px - p.x) - 2 * w * p.vx) * h;
    p.vz += (w * w * (pz - p.z) - 2 * w * p.vz) * h;
    const v = Math.hypot(p.vx, p.vz);
    if (v > vMax) {
      p.vx *= vMax / v;
      p.vz *= vMax / v;
    }
    p.x += p.vx * h;
    p.z += p.vz * h;
  }
  const v = Math.hypot(p.vx, p.vz);
  // O rumo segue a velocidade com virada limitada (parado, fica como está); B51d: na corrente forte, de frente para ela.
  // (longe do lugar, voltando do esconderijo, ele ainda nada para onde vai)
  const naCorrente = !!contra && !fuga && contra.v > 0 && Math.hypot(px - p.x, pz - p.z) < 0.6;
  let giro = 0;
  if ((v > 0.02 || naCorrente) && dt > 0) {
    let d = (naCorrente ? Math.atan2(-contra!.z, -contra!.x) : Math.atan2(p.vz, p.vx)) - p.rumo;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const lim = NADO.virada * dt * (naCorrente ? 0.5 : Math.min(1, v / 0.15));
    const g = Math.max(-lim, Math.min(lim, d));
    p.rumo += g;
    giro = g / dt;
  }
  const k = Math.min(1, dt * 5);
  p.giro += (giro - p.giro) * k;
  p.curva = Math.max(-NADO.curvaMax, Math.min(NADO.curvaMax, p.giro * NADO.curva));
  // A cauda: a fase SOMA (frequência pela velocidade), nunca salta.
  const corpos = (naCorrente ? Math.max(v, contra!.v * 0.6) : v) / Math.max(0.05, p.real);
  const hz = Math.min(NADO.hzMax, NADO.hzBase + NADO.hzPorCorpo * corpos);
  p.fase = (p.fase + dt * hz * Math.PI * 2) % (Math.PI * 2000);
  const alvoAmp = NADO.ampBase + NADO.ampGanho * Math.min(1, corpos / NADO.ampCorpos);
  p.amp += (alvoAmp - p.amp) * Math.min(1, dt * 3);
  p.alfa += Math.max(-dt / NADO.saiS, Math.min(dt / NADO.entraS, alvoAlfa - p.alfa));
  p.flanco += (alvoFlanco - p.flanco) * Math.min(1, dt * 10);
}

/** B51: o pulinho do sapo parado (a cada 6–9 s, 0,35 s no ar): `u` 0–1 no ar e a idade do anel da queda (s). */
export function pulinhoDoSapo(t: number, fase: number): { u: number; anel: number } {
  const P = 6 + 3 * fase, AR = 0.35;
  const c = (((t + fase * 53) % P) + P) % P;
  return { u: c < AR ? c / AR : -1, anel: c >= AR && c - AR < AGUA_MICRO.anelS ? c - AR : Infinity };
}

// ---------------------------------------------------------------------------
// A malha única das formas (corpo mínimo, pássaro, sapo e rato).

/** O desenho de cada instância (`aPose.x`). */
export const DESENHO = { ico: 0, passaro: 1, sapo: 2, rato: 3 } as const;
/** As partes da malha (`aParte`): qual desenho e o que se mexe. */
const PARTE = { ico: 0, corpo: 1, cabeca: 2, asaE: 3, asaD: 4, sapo: 5, pernas: 6, rato: 7, ratoMove: 8 } as const;
/** O tom de cada face (`aTom`): de onde vem a cor. */
const TOM = { dorso: 0, ventre: 1, asa: 2, ombro: 3, escuro: 4, peito: 5, cabeca: 6, cobertura: 7 } as const;
/** Onde fica a mancha de cor (`aCorC.w`). */
const MANCHA = { cabeca: 0, peito: 1, ombro: 2 } as const;
/** Altura do corpo do pássaro acima do pé (unidades da malha, comprimento ~0,93). */
const Y_AVE = 0.13;
/** O eixo da asa (y, z), em unidades da malha. */
const ASA_Y = 0.11 + Y_AVE, ASA_Z = 0.08;
/**
 * R28: a ASA tem braço e mão. O braço vai do ombro ao punho, curto e largo; a
 * mão, do punho à ponta fina, com as penas longas. O punho (x, z) é a dobra
 * do meio: batendo, a mão se estende na descida e, na subida, cai e recua.
 */
const PUNHO: [number, number] = [0.13, 0.25];
/** R28: quanto a mão recua (rad) por radiano que ela cai. */
const MAO_RECUA = 0.75;
/**
 * R18d: o pivô do pescoço fica DENTRO do corpo (antes, em [0,2; 0,25], a
 * cabeça girava solta na frente do peito e descolava na bicada). O pescoço
 * (malha da cabeça) nasce num anel em volta do pivô: gira quase nada ali e
 * acompanha a cabeça na ponta, então ela segue presa ao corpo.
 */
export const PESCOCO: [number, number] = [0.12, 0.06 + Y_AVE];
/** R18d: o raio do anel da base do pescoço (malha), em volta do pivô. */
export const PESCOCO_BASE = 0.035;
/**
 * R18d: a bicada se divide entre o corpo, que inclina para a frente em volta
 * dos pés, e a cabeça, que desce no pescoço — a soma é o ângulo da bicada.
 */
export const BICADA = { corpo: 0.45, cabeca: 0.55 } as const;
/** R18d: os ângulos (rad) do corpo (inclina à frente) e da cabeça (no pescoço) para uma bicada de `bica` rad. */
export function divisaoDaBicada(bica: number): { corpo: number; cabeca: number } {
  return { corpo: bica * BICADA.corpo, cabeca: bica * BICADA.cabeca };
}
/**
 * R18d: um ponto da malha da cabeça (inclui o pescoço) depois da bicada e da
 * virada (eixo z, depois y, em volta do pivô `PESCOCO`). Espelho do GLSL de
 * `microGira`.
 * @soTeste cópia em TS da conta do shader; `tests/glsl_formas.test.ts` a compara com ele.
 */
export function pontoDaCabeca(p: readonly [number, number, number], bicaCabeca: number, vira: number): [number, number, number] {
  const [px, py] = PESCOCO;
  const x = p[0] - px, y = p[1] - py, z = p[2];
  const c = Math.cos(bicaCabeca), s = Math.sin(bicaCabeca);
  const x1 = x * c + y * s, y1 = -x * s + y * c;
  const c2 = Math.cos(vira), s2 = Math.sin(vira);
  return [px + x1 * c2 + z * s2, py + y1, -x1 * s2 + z * c2];
}
/** Comprimento da malha do pássaro (bico à cauda) e do sapo (focinho ao fim), para a escala real. */
export const COMPRIMENTO_MALHA = { passaro: 0.93, sapo: 0.82 } as const;

/** R18e: o rato (`bichos_forma.desenharRato`, focinho à ponta da cauda): cores do dorso, do ventre e da pele (orelha, pata, cauda). */
export const RATO = { real: 0.3, dorso: 0x6e6258, ventre: 0xcdbfa8, pele: 0xc4978a } as const;

/** Monta a malha não indexada: posição, posição alternativa (asa fechada, perna esticada), parte, tom e osso (na asa, quanto é da mão). */
export function geometriaDasFormas(): THREE.BufferGeometry {
  const pos: number[] = [], alt: number[] = [], parte: number[] = [], tom: number[] = [], ossos: number[] = [];
  /** Um triângulo voltado para fora de `centro`; `fa` = a posição alternativa de cada vértice; `mao` = o peso da mão. */
  const tri = (a: V3, b: V3, c: V3, centro: V3, p: number, t: number, fa?: [V3, V3, V3], mao: [number, number, number] = [0, 0, 0]): void => {
    const fora = viradoParaFora(a, b, c, centro);
    const vs: V3[] = fora ? [a, b, c] : [a, c, b];
    const ms = fora ? mao : [mao[0], mao[2], mao[1]];
    const fs: V3[] = fa ? (fora ? fa : [fa[0], fa[2], fa[1]]) : vs;
    for (let k = 0; k < 3; k++) {
      pos.push(...vs[k]);
      alt.push(...fs[k]);
      parte.push(p);
      tom.push(t);
      ossos.push(ms[k], 0, 0, 0);
    }
  };
  /** Bipirâmide: anel (pontos em volta do eixo x) ligado à ponta da frente e à de trás; `tomDe` por aresta do anel. */
  const bipiramide = (anel: V3[], frente: V3, tras: V3, p: number, tomDe: (i: number, frente: boolean) => number): void => {
    const c: V3 = [0, 0, 0];
    for (const q of anel) for (let k = 0; k < 3; k++) c[k] += q[k] / anel.length;
    for (let i = 0; i < anel.length; i++) {
      const a = anel[i], b = anel[(i + 1) % anel.length];
      tri(frente, a, b, c, p, tomDe(i, true));
      tri(tras, b, a, c, p, tomDe(i, false));
    }
  };

  for (const [a, b, c] of facesDoIcosaedro()) tri(a, b, c, [0, 0, 0], PARTE.ico, TOM.dorso);

  // Pássaro: +x à frente, y para cima, o pé em y = 0.
  const Y = Y_AVE;
  // Anel do corpo: topo, cima-esq., baixo-esq., ventre, baixo-dir., cima-dir.
  // Corpo cheio (visto de cima, pousado, é o que se lê: a gota fina sumia de longe).
  const anelCorpo: V3[] = [[0, 0.15 + Y, 0], [0, 0.08 + Y, 0.15], [0, -0.07 + Y, 0.13], [0, -0.12 + Y, 0], [0, -0.07 + Y, -0.13], [0, 0.08 + Y, -0.15]];
  bipiramide(anelCorpo, [0.24, 0.04 + Y, 0], [-0.3, 0.03 + Y, 0], PARTE.corpo, (i, frente) => {
    if (i === 0 || i === 5) return TOM.dorso;
    if (i === 1 || i === 4) return TOM.dorso;
    return frente ? TOM.peito : TOM.ventre;
  });
  // Cabeça (gira no pescoço) com o bico.
  const hx = 0.27, hy = 0.17 + Y;
  const anelCab: V3[] = [[hx, hy + 0.07, 0], [hx, hy, 0.06], [hx, hy - 0.05, 0], [hx, hy, -0.06]];
  bipiramide(anelCab, [hx + 0.07, hy, 0], [hx - 0.08, hy + 0.01, 0], PARTE.cabeca, (i) => (i === 0 || i === 3 ? TOM.cabeca : TOM.ventre));
  const bx = 0.325, bico: V3 = [0.43, hy - 0.005, 0];
  const base: V3[] = [[bx, hy + 0.012, 0], [bx, hy - 0.015, 0.018], [bx, hy - 0.015, -0.018]];
  for (let i = 0; i < 3; i++) tri(base[i], base[(i + 1) % 3], bico, [bx - 0.02, hy, 0], PARTE.cabeca, TOM.escuro);
  // R18d: o pescoço, um tronco de pirâmide da base (dentro do corpo, em volta do pivô) até a nuca e
  // a garganta: a base quase não se move na bicada e a ponta vai com a cabeça.
  const [px0, py0] = PESCOCO, rb = PESCOCO_BASE;
  const basePesc: V3[] = [[px0, py0 + rb, 0], [px0, py0, rb], [px0, py0 - rb, 0], [px0, py0, -rb]];
  const topoPesc: V3[] = [[hx - 0.03, hy + 0.045, 0], [hx - 0.01, hy, 0.045], [hx + 0.01, hy - 0.045, 0], [hx - 0.01, hy, -0.045]];
  const meioPesc: V3 = [(px0 + hx) / 2 - 0.01, (py0 + hy) / 2, 0];
  for (let i = 0; i < 4; i++) {
    const i2 = (i + 1) % 4, t = i === 0 || i === 3 ? TOM.cabeca : TOM.ventre;
    tri(basePesc[i], basePesc[i2], topoPesc[i2], meioPesc, PARTE.cabeca, t);
    tri(basePesc[i], topoPesc[i2], topoPesc[i], meioPesc, PARTE.cabeca, t);
  }
  // Cauda em leque.
  const c1: V3 = [-0.26, 0.05 + Y, 0.035], c2: V3 = [-0.26, 0.05 + Y, -0.035], c3: V3 = [-0.5, 0.08 + Y, -0.085], c4: V3 = [-0.5, 0.08 + Y, 0.085];
  tri(c1, c2, c3, [-0.38, 0, 0], PARTE.corpo, TOM.asa);
  tri(c1, c3, c4, [-0.38, 0, 0], PARTE.corpo, TOM.asa);
  /** O ponto do lado esquerdo (+1) ou direito (−1): o desenho é espelhado em z. */
  const noLado = (lado: number) => (v: V3): V3 => [v[0], v[1], v[2] * lado];
  // Asas (R28): aberta (posição) e dobrada no flanco (alternativa), com o punho perto do ombro e a ponta
  // fina das penas longas sobre a base da cauda; o ombro é a mancha de quem a tem ali.
  /** Um ponto da asa: aberta (x, z), fechada (x, y, z) e se é da mão. */
  const asa: Record<string, { a: [number, number]; f: V3; mao: number }> = {
    raizF: { a: [0.1, ASA_Z], f: [0.08, 0.1, 0.155], mao: 0 },
    raizT: { a: [-0.14, ASA_Z], f: [-0.1, 0.13, 0.13], mao: 0 },
    punhoF: { a: PUNHO, f: [0.1, 0.03, 0.165], mao: 0 },
    punhoT: { a: [-0.15, 0.28], f: [-0.22, 0.085, 0.13], mao: 0 },
    maoF: { a: [0.075, 0.46], f: [-0.08, -0.01, 0.165], mao: 1 },
    maoT: { a: [-0.105, 0.47], f: [-0.25, 0.07, 0.115], mao: 1 },
    ponta: { a: [-0.085, 0.68], f: [-0.45, 0.055, 0.045], mao: 1 },
    // As coberteiras: a faixa da frente do braço, na cor entre o dorso e a asa.
    cobreT: { a: [-0.03, ASA_Z], f: [-0.03, 0.125, 0.145], mao: 0 },
    cobreP: { a: [-0.005, 0.27], f: [-0.1, 0.06, 0.155], mao: 0 },
  };
  for (const lado of [1, -1]) {
    const z = noLado(lado);
    const yw = ASA_Y;
    const p = lado > 0 ? PARTE.asaE : PARTE.asaD;
    const dentro: V3 = [0, yw - 1, 0];
    const pena = (nomes: [string, string, string], t: number, sobe = 0): void => {
      const q = nomes.map((n) => asa[n]);
      const [a, b, c] = q.map((v) => z([v.a[0], yw + sobe, v.a[1]]));
      const [fa, fb, fc] = q.map((v) => z([v.f[0], v.f[1] + Y, v.f[2] + sobe]));
      tri(a, b, c, dentro, p, t, [fa, fb, fc], [q[0].mao, q[1].mao, q[2].mao]);
    };
    pena(['raizF', 'raizT', 'punhoT'], TOM.asa);
    pena(['raizF', 'punhoT', 'punhoF'], TOM.asa);
    pena(['punhoF', 'punhoT', 'maoT'], TOM.asa);
    pena(['punhoF', 'maoT', 'maoF'], TOM.asa);
    pena(['maoF', 'maoT', 'ponta'], TOM.asa);
    pena(['raizF', 'cobreT', 'cobreP'], TOM.cobertura, 0.003);
    pena(['raizF', 'cobreP', 'punhoF'], TOM.cobertura, 0.003);
    const o = 0.006;
    tri(z([0.1, yw + o, ASA_Z]), z([-0.03, yw + o, ASA_Z]), z([0.04, yw + o, 0.2]), dentro, p, TOM.ombro,
      [z([0.08, 0.1 + Y, 0.162]), z([-0.03, 0.105 + Y, 0.158]), z([0.03, 0.05 + Y, 0.168])]);
  }

  // Sapo (B51c): +x é o focinho, y para cima, a barriga em y ≈ 0. Sentado: a
  // frente mais alta (os braços apoiam), corpo largo e achatado, cabeça larga
  // com os olhos saltados no alto, e as pernas de trás dobradas em Z rente ao
  // corpo (coxa para a frente, canela para trás, pé espalmado) — o desenho
  // que se lê como sapo de cima. Estações do corpo: (x, topo, ventre, meia-largura).
  const corpoSapo: Estacao[] = [
    [0.36, 0.19, 0.1, 0.17],
    [0.2, 0.26, 0.07, 0.25],
    [0.0, 0.25, 0.04, 0.25],
    [-0.2, 0.19, 0.03, 0.2],
    [-0.31, 0.12, 0.04, 0.1],
  ];
  // Dorso no alto; a dobra do flanco (a mancha clara de cada lado) e o ventre.
  const tomSapo = (i: number): number => (i === 0 || i === 5 ? TOM.dorso : i === 1 || i === 4 ? TOM.cabeca : TOM.ventre);
  const aneisSapo = corpoSapo.map(anel);
  const focinhoSapo: V3 = [0.44, 0.13, 0], trasSapo: V3 = [-0.38, 0.09, 0];
  for (let i = 0; i < 6; i++) {
    const i2 = (i + 1) % 6;
    tri(focinhoSapo, aneisSapo[0][i], aneisSapo[0][i2], [0.3, 0.14, 0], PARTE.sapo, tomSapo(i));
    for (let s = 0; s + 1 < aneisSapo.length; s++) {
      const A = aneisSapo[s], B = aneisSapo[s + 1];
      const c: V3 = [(A[0][0] + B[0][0]) / 2, 0.13, 0];
      tri(A[i], B[i], B[i2], c, PARTE.sapo, tomSapo(i));
      tri(A[i], B[i2], A[i2], c, PARTE.sapo, tomSapo(i));
    }
    const ult = aneisSapo[aneisSapo.length - 1];
    tri(trasSapo, ult[i2], ult[i], [-0.3, 0.09, 0], PARTE.sapo, tomSapo(i));
  }
  /** Um osso da perna: um telhado de 4 faces de `a` a `b` (largura `w`, cumeeira `h`), dobrado e esticado. */
  const osso = (a: V3, b: V3, w: number, h: number, ea: V3, eb: V3, t: number): void => {
    const lados = (p: V3, q: V3): { l1: V3; l2: V3; c1: V3; c2: V3; r1: V3; r2: V3 } => {
      const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
      const nx = (-dz / l) * w * 0.5, nz = (dx / l) * w * 0.5;
      return {
        l1: [p[0] + nx, p[1], p[2] + nz], l2: [q[0] + nx, q[1], q[2] + nz],
        c1: [p[0], p[1] + h, p[2]], c2: [q[0], q[1] + h, q[2]],
        r1: [p[0] - nx, p[1], p[2] - nz], r2: [q[0] - nx, q[1], q[2] - nz],
      };
    };
    const d = lados(a, b), e = lados(ea, eb);
    const m: V3 = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.2, (a[2] + b[2]) / 2];
    tri(d.l1, d.l2, d.c2, m, PARTE.pernas, t, [e.l1, e.l2, e.c2]);
    tri(d.l1, d.c2, d.c1, m, PARTE.pernas, t, [e.l1, e.c2, e.c1]);
    tri(d.r1, d.c2, d.r2, m, PARTE.pernas, t, [e.r1, e.c2, e.r2]);
    tri(d.r1, d.c1, d.c2, m, PARTE.pernas, t, [e.r1, e.c1, e.c2]);
  };
  for (const lado of [1, -1]) {
    const z = noLado(lado);
    // Olho saltado: pirâmide de base quadrada no alto da cabeça; a face de fora escura (a pupila).
    const ex = 0.24, ey = 0.23, ez = 0.13, r = 0.068;
    const base: V3[] = [z([ex + r, ey, ez]), z([ex, ey, ez + r]), z([ex - r, ey, ez]), z([ex, ey, ez - r])];
    const topoOlho = z([ex + 0.01, 0.36, ez + 0.03]);
    for (let i = 0; i < 4; i++) {
      tri(base[i], base[(i + 1) % 4], topoOlho, z([ex, 0.2, ez]), PARTE.sapo, i < 2 ? TOM.escuro : TOM.dorso);
    }
    // Pernas de trás: coxa (do quadril para a frente e para fora), canela (de volta para trás) e o pé espalmado.
    // Esticadas no pulo: tudo para trás, em linha.
    const quadril = z([-0.2, 0.12, 0.15]), joelho = z([0.04, 0.08, 0.33]), tornozelo = z([-0.27, 0.03, 0.4]);
    const eQuadril = quadril, eJoelho = z([-0.48, 0.1, 0.28]), eTornozelo = z([-0.78, 0.06, 0.26]);
    osso(quadril, joelho, 0.13, 0.07, eQuadril, eJoelho, TOM.asa);
    osso(joelho, tornozelo, 0.09, 0.05, eJoelho, eTornozelo, TOM.asa);
    const cima: V3 = [0, 1, 0];
    tri(tornozelo, z([-0.02, 0.01, 0.5]), z([-0.12, 0.0, 0.58]), cima, PARTE.pernas, TOM.dorso,
      [eTornozelo, z([-1.0, 0.04, 0.33]), z([-1.0, 0.03, 0.18])]);
    tri(tornozelo, z([-0.12, 0.0, 0.58]), z([-0.26, 0.0, 0.56]), cima, PARTE.pernas, TOM.dorso,
      [eTornozelo, z([-1.0, 0.03, 0.18]), z([-0.92, 0.03, 0.14])]);
    // Braços: do ombro para baixo e para a frente (apoiam o peito); a mão espalmada.
    const ombro = z([0.2, 0.11, 0.17]), mao = z([0.3, 0.0, 0.3]);
    osso(ombro, mao, 0.07, 0.04, ombro, z([0.36, 0.03, 0.24]), TOM.asa);
    tri(mao, z([0.42, 0.0, 0.36]), z([0.3, 0.0, 0.4]), cima, PARTE.pernas, TOM.dorso,
      [z([0.36, 0.03, 0.24]), z([0.48, 0.02, 0.3]), z([0.38, 0.02, 0.34])]);
  }

  // R18e: o rato (corpo, focinho, orelhas redondas, cauda fina e patas; `bichos_forma`), com o osso das patas e da cauda.
  const rato = novaMalhaBicho();
  desenharRato(rato, PARTE.rato, PARTE.ratoMove);
  pos.push(...rato.pos);
  alt.push(...rato.pos);
  parte.push(...rato.parte);
  tom.push(...rato.tom);
  ossos.push(...rato.osso);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFechado', new THREE.Float32BufferAttribute(alt, 3));
  geo.setAttribute('aParte', new THREE.Float32BufferAttribute(parte, 1));
  geo.setAttribute('aTom', new THREE.Float32BufferAttribute(tom, 1));
  geo.setAttribute('aOsso', new THREE.Float32BufferAttribute(ossos, 4));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** O material das formas: Lambert com a pose e as cores por instância (as asas, a cabeça e as pernas no vértice). */
export function materialDasFormas(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const f = (v: number): string => v.toFixed(4);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aParte;
attribute float aTom;
attribute vec3 aFechado;
// (desenho, asa aberta ou perna esticada 0–1, batida da asa em rad, cabeça virada em rad)
attribute vec4 aPose;
// ventre e a bicada (rad); asa e a mão dela (R28: rad, + para cima); mancha e onde ela fica (0 cabeça, 1 peito, 2 ombro)
attribute vec4 aCorA;
attribute vec4 aCorB;
attribute vec4 aCorC;
attribute vec4 aOsso;
${GLSL_BICHO_ANIMA}
bool microMostra() {
  float d = aPose.x;
  if (d < 0.5) return aParte < 0.5;
  if (d < 1.5) return aParte > 0.5 && aParte < 4.5;
  if (d < 2.5) return aParte > 4.5 && aParte < 6.5;
  return aParte > 6.5;
}
vec3 microGira(vec3 v, float ang, int eixo) {
  float c = cos(ang), s = sin(ang);
  if (eixo == 0) return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c);
  if (eixo == 1) return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  return vec3(v.x * c + v.y * s, -v.x * s + v.y * c, v.z);
}
// R28: a mão da asa gira no punho (cai e recua) por cima do braço.
vec3 microMao(vec3 v, float lado) {
  return microGira(microGira(v, aCorB.w * lado, 0), min(0.0, aCorB.w) * ${f(MAO_RECUA)} * lado, 1);
}
vec3 microCor(vec3 dorso) {
  float t = aTom, onde = aCorC.w;
  if (t < 0.5) return dorso;
  if (t < 1.5) return aCorA.rgb;
  if (t < 2.5) return aCorB.rgb;
  if (t < 3.5) return onde > 1.5 ? aCorC.rgb : mix(dorso, aCorB.rgb, 0.45);
  if (t > 6.5) return mix(dorso, aCorB.rgb, 0.45);
  if (t < 4.5) return vec3(0.09, 0.08, 0.07);
  if (t < 5.5) return onde > 0.5 && onde < 1.5 ? aCorC.rgb : aCorA.rgb;
  return onde < 0.5 ? aCorC.rgb : dorso;
}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = microCor(instanceColor.rgb);
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 microP = position;
if (aParte > 7.5) {
  // R18e: as patas do rato (passada) e a cauda fina (balança rente ao chão).
  microP = bichoAnima(position, aOsso, aPose.y, aPose.z, 0.0);
  objectNormal = bichoAnimaNormal(objectNormal, aOsso, aPose.y, aPose.z, 0.0);
} else if (aParte > 6.5) {
  // R18e: o corpo do rato fica como está.
} else if (aParte > 2.5 && aParte < 4.5) {
  // Asa: aberta (girando no eixo do ombro, a batida) ou fechada no flanco.
  float lado = aParte < 3.5 ? 1.0 : -1.0;
  vec3 eixo = vec3(0.0, ${f(ASA_Y)}, ${f(ASA_Z)} * lado);
  vec3 punho = vec3(${f(PUNHO[0])}, ${f(ASA_Y)}, ${f(PUNHO[1])} * lado);
  vec3 estendida = aOsso.x > 0.5 ? punho + microMao(position - punho, lado) : position;
  vec3 nAsa = aOsso.x > 0.5 ? microMao(objectNormal, lado) : objectNormal;
  vec3 aberta = eixo + microGira(estendida - eixo, aPose.z * lado, 0);
  microP = mix(aFechado, aberta, aPose.y);
  objectNormal = normalize(mix(vec3(0.0, 0.2, lado), microGira(nAsa, aPose.z * lado, 0), aPose.y));
} else if (aParte > 1.5 && aParte < 2.5) {
  // Cabeça: bica (abaixa no pescoço) e vira.
  vec3 pv = vec3(${f(PESCOCO[0])}, ${f(PESCOCO[1])}, 0.0);
  microP = pv + microGira(microGira(position - pv, aCorA.w, 2), aPose.w, 1);
  objectNormal = microGira(microGira(objectNormal, aCorA.w, 2), aPose.w, 1);
} else if (aParte > 5.5) {
  // Pernas do sapo: esticam no pulo.
  microP = mix(position, aFechado, aPose.y);
} else if (aParte > 4.5) {
  // B51c: a garganta do sapo enche e esvazia (a respiração, parado).
  microP.y -= aPose.z * 0.035 * smoothstep(0.08, 0.3, position.x) * (1.0 - smoothstep(0.08, 0.16, position.y));
}
if (!microMostra()) microP = vec3(0.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = microP;`);
  };
  mat.customProgramCacheKey = () => 'microfauna-formas-r28';
  return mat;
}

// ---------------------------------------------------------------------------
// R18b: as espécies de pássaro por bioma (2 ou 3), com tamanho real e cor.

export interface Ave {
  nome: string;
  /** Comprimento real (m, bico à cauda). */
  tam: number;
  dorso: number;
  ventre: number;
  asa: number;
  mancha: number;
  onde: keyof typeof MANCHA;
}
/** Ventre claro, asa escura e uma mancha de cor que se lê de longe. */
export const AVES: Readonly<Record<'campo' | 'mata' | 'beira' | 'montanha', readonly Ave[]>> = {
  campo: [
    { nome: 'pardal', tam: 0.15, dorso: 0x8b6a48, ventre: 0xd9cfb8, asa: 0x4e3a28, mancha: 0x221c18, onde: 'peito' },
    { nome: 'bem-te-vi', tam: 0.22, dorso: 0x7a5a32, ventre: 0xf2cc1e, asa: 0x4a3420, mancha: 0x161412, onde: 'cabeca' },
    { nome: 'canário-da-terra', tam: 0.14, dorso: 0xb89a2a, ventre: 0xf4d83a, asa: 0x5a4a1e, mancha: 0xe8721a, onde: 'cabeca' },
  ],
  mata: [
    { nome: 'sabiá', tam: 0.24, dorso: 0x7c6a52, ventre: 0xe0d2b4, asa: 0x4e4032, mancha: 0xd0702a, onde: 'peito' },
    { nome: 'tiê-sangue', tam: 0.18, dorso: 0xb8141c, ventre: 0xe04a3a, asa: 0x18121a, mancha: 0xe8202a, onde: 'cabeca' },
    { nome: 'saíra', tam: 0.13, dorso: 0x2e9a5a, ventre: 0x9ae0d0, asa: 0x141a1a, mancha: 0xf0a020, onde: 'cabeca' },
  ],
  beira: [
    { nome: 'martim-pescador', tam: 0.25, dorso: 0x2a6e86, ventre: 0xece6d6, asa: 0x1a4458, mancha: 0xb8562a, onde: 'peito' },
    { nome: 'lavadeira', tam: 0.14, dorso: 0xdcdcd2, ventre: 0xf6f6f0, asa: 0x1c1c1c, mancha: 0x141414, onde: 'cabeca' },
    { nome: 'garibaldi', tam: 0.19, dorso: 0x26221e, ventre: 0xb4aa98, asa: 0x141210, mancha: 0xd8301e, onde: 'ombro' },
  ],
  montanha: [
    { nome: 'tico-tico', tam: 0.15, dorso: 0x8a6c4c, ventre: 0xd8d0c0, asa: 0x4a3828, mancha: 0xa0522a, onde: 'cabeca' },
    { nome: 'andorinha', tam: 0.15, dorso: 0x1c2a4a, ventre: 0xf0ece4, asa: 0x101828, mancha: 0x9a3a20, onde: 'peito' },
  ],
};
/** O grupo de aves de um bioma (`MundoMicro.bioma`). */
export function grupoDeAves(bioma: string): keyof typeof AVES {
  if (bioma === 'floresta') return 'mata';
  if (bioma === 'montanha') return 'montanha';
  if (bioma === 'pantano' || bioma === 'margem') return 'beira';
  return 'campo';
}
/** A espécie de um pássaro: o grupo do bioma da casa e o sorteio pela fase. */
export function aveDe(bioma: string, fase: number): Ave {
  const g = AVES[grupoDeAves(bioma)];
  return g[Math.min(g.length - 1, Math.floor(((fase * 7.31) % 1) * g.length))];
}
/** O sapo: rã verde, a dobra clara do flanco (`mancha`), as pernas mais escuras e rajadas (B51c; duas variações). */
const SAPOS = [
  { dorso: 0x4e6b22, ventre: 0xe6dfb0, mancha: 0x9cc83c, pernas: 0x3a4a1a, tam: 0.11 },
  { dorso: 0x5a6a2a, ventre: 0xdcd8a8, mancha: 0xb4c45a, pernas: 0x45452a, tam: 0.1 },
] as const;

/** R28: a mão no voo plano (rad): quase reta, a ponta um pouco caída. */
const MAO_PLANA = -0.05;
/**
 * R28: a dobra do punho (rad) na fase da batida (o braço vai com o seno
 * dela): na descida a mão está estendida, com a ponta um pouco para cima pela
 * força do ar; na subida ela cai e recua, e a asa sobe mais curta.
 */
function dobraDaMao(fase: number): number {
  const sobe = 0.5 + 0.5 * Math.cos(fase - 0.4);
  return 0.14 - 1.05 * sobe * sobe;
}

/**
 * R18b: a pose do pássaro no instante `t`: asa aberta (0–1), batida (rad),
 * cabeça virada (rad) e bicada (rad). Subindo na fuga bate as asas; descendo,
 * plana com batidas curtas; pousado, as asas fecham, a cabeça vira de tempos
 * em tempos e, no chão, bica.
 */
export function poseDoPassaro(
  t: number, fase: number, fugindo: boolean, voo: number, noChao: boolean,
  /**
   * R18c: `subida` (m/s, no voo): subindo ou reto bate, descendo plana com
   * batidas curtas; `bicando`: a sim diz quando ele bica (no chão); `salto`:
   * o pulinho no chão (u 0–1), com batida de asa na caminhada.
   */
  r18c?: { subida?: number; bicando?: boolean; salto?: { u: number; asa: boolean } | null },
): { asa: number; batida: number; mao: number; cabeca: number; bica: number } {
  let abre = fugindo ? 1 : clamp01(voo / 0.25);
  let batida = 0, mao = 0;
  const bateFase = t * Math.PI * 2 * 8 + fase * 6;
  if (r18c?.subida !== undefined) {
    abre = 1;
    const bate = r18c.subida > -0.5 || ((t * 0.8 + fase) % 1) < 0.35;
    batida = bate ? 0.15 + 0.75 * Math.sin(bateFase) : 0.12 + 0.04 * Math.sin(t * 3);
    mao = bate ? dobraDaMao(bateFase) : MAO_PLANA;
  } else if (r18c?.salto?.asa) {
    // O pulinho da caminhada: a asa abre meio e bate rápido enquanto está no ar.
    abre = 0.75 * Math.sin(Math.PI * r18c.salto.u);
    batida = 0.2 + 0.7 * Math.sin(t * Math.PI * 2 * 11 + fase * 6);
    mao = dobraDaMao(t * Math.PI * 2 * 11 + fase * 6);
  } else if (abre > 0) {
    const bate = fugindo || ((t * 0.8 + fase) % 1) < 0.35;
    batida = bate ? 0.15 + 0.75 * Math.sin(bateFase) : 0.12 + 0.04 * Math.sin(t * 3);
    mao = bate ? dobraDaMao(bateFase) : MAO_PLANA;
  }
  // Cabeça: vira rápido para um lado novo a cada ~1,6 s.
  const s = t / 1.6 + fase * 7, k = Math.floor(s), u = s - k;
  const alvo = (i: number): number => 0.9 * Math.sin(i * 2.39 + fase * 11);
  const w = Math.min(1, u / 0.15);
  /** @copia smoothstep: a multiplicação em outra ordem muda o último bit da pose. */
  const cabeca = abre > 0.5 ? 0 : alvo(k - 1) + (alvo(k) - alvo(k - 1)) * w * w * (3 - 2 * w);
  // Bicada: duas bicadas a cada 2,5–4 s, só no chão e pousado. R18c: com a sim dizendo, bica
  // seguido enquanto procura (a cada ~0,9–1,4 s) e não bica no resto.
  let bica = 0;
  if (noChao && abre < 0.05 && (r18c?.bicando ?? true)) {
    const P = r18c?.bicando ? 0.9 + 0.5 * fase : 2.5 + 1.5 * fase, c = (((t + fase * 13) % P) + P) % P;
    if (c < 0.5) bica = 0.95 * Math.abs(Math.sin((c / 0.5) * Math.PI * 2));
  }
  return { asa: abre, batida, mao, cabeca: r18c?.bicando && bica > 0 ? 0 : cabeca, bica };
}

/** R18c: o desenho do pássaro de um quadro para o outro (posição, rumo e inclinação alisados). */
export interface AveDesenhada {
  x: number; y: number; z: number; rumo: number; incl: number;
  /** R28: quanto a asa está aberta (0–1): ela se desdobra e se recolhe, não troca de estalo. */
  asa: number;
}
/** R28: em quanto tempo (s) a asa se abre e se fecha. */
const ABRE_ASA_S = 0.045;

/** R18c: a inclinação máxima do corpo no voo (rad): subindo aponta para cima, descendo para baixo. */
export const INCLINACAO_MAX = 0.75;

/**
 * R18c: alisa o rumo e a inclinação do pássaro para a direção 3D do
 * movimento no quadro (`nx, ny, nz` a posição nova). Em voo (`voando`),
 * aponta para onde vai — o rumo pela velocidade no chão e a inclinação pela
 * subida; parado, para o rumo da sim (`rumoParado`) e de nível. Devolve a
 * velocidade vertical (m/s), que decide bater ou planar.
 */
export function orientarAve(a: AveDesenhada, nx: number, ny: number, nz: number, dt: number, voando: boolean, rumoParado: number): number {
  const k = dt > 0 ? 1 / dt : 0;
  const vx = (nx - a.x) * k, vy = (ny - a.y) * k, vz = (nz - a.z) * k;
  const vh = Math.hypot(vx, vz);
  const alvoRumo = voando && vh > 0.25 ? Math.atan2(vz, vx) : rumoParado;
  const alvoIncl = voando ? Math.max(-INCLINACAO_MAX, Math.min(INCLINACAO_MAX, Math.atan2(vy, Math.max(vh, 0.4)))) : 0;
  a.rumo = virarPara(a.rumo, alvoRumo, dt, voando ? 0.12 : 0.07);
  a.incl += (alvoIncl - a.incl) * (1 - Math.exp(-dt / 0.1));
  a.x = nx;
  a.y = ny;
  a.z = nz;
  return vy;
}

// ---------------------------------------------------------------------------

/** B51c: as partes da malha da água (`aParte`): o quad (sombra) e o peixe 3D. */
const PARTE_AGUA = { quad: 0, peixe: 1 } as const;
/** B51c: o tom de cada face do peixe (`aTom`). */
const TOM_PEIXE = { dorso: 0, flanco: 1, ventre: 2, nadadeira: 3 } as const;
/**
 * B51c: o corpo do peixe (unidades da malha, comprimento 1: focinho em
 * x = +0,5, ponta da cauda em −0,5): as estações do fuso (x, meia-altura de
 * cima, de baixo, meia-largura), entre a ponta do focinho e o pedúnculo.
 */
export const FUSO_PEIXE: readonly Estacao[] = [
  // B51d: ~35 % mais alto e mais largo ("mais gordo/volumoso"; era 0,095 de meia-altura no meio).
  [0.3, 0.095, 0.075, 0.095],
  [0.1, 0.13, 0.105, 0.13],
  [-0.12, 0.1, 0.08, 0.088],
  [-0.26, 0.04, 0.033, 0.026],
];

/**
 * B51c: a malha da água — o quad deitado (a sombra, desenhada no
 * fragmento) e o peixe em 3D (fuso de 6 lados, cauda bifurcada, dorsal e
 * peitorais), não indexada (faces chapadas). Cada instância mostra só a
 * parte dela (a outra colapsa no vértice).
 */
export function geometriaDaAgua(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], parte: number[] = [], tom: number[] = [];
  const tri = (a: V3, b: V3, c: V3, centro: V3 | null, p: number, t: number): void => {
    for (const q of !centro || viradoParaFora(a, b, c, centro) ? [a, b, c] : [a, c, b]) {
      pos.push(...q);
      uv.push(0.5 - q[0], 0.5 - q[2]);
      parte.push(p);
      tom.push(t);
    }
  };
  /** Nadadeira fina: as duas faces (o material desenha só a da frente). */
  const fina = (a: V3, b: V3, c: V3): void => {
    tri(a, b, c, null, PARTE_AGUA.peixe, TOM_PEIXE.nadadeira);
    tri(a, c, b, null, PARTE_AGUA.peixe, TOM_PEIXE.nadadeira);
  };
  // O quad deitado (y = 0), 1 × 1, uv de 0 a 1 (x ao longo do corpo).
  const q: V3[] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]];
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
    for (const k of [a, b, c]) {
      pos.push(...q[k]);
      uv.push(q[k][0] + 0.5, q[k][2] + 0.5);
      parte.push(PARTE_AGUA.quad);
      tom.push(0);
    }
  }
  // O fuso: anel de 6 (topo, flanco de cima, flanco de baixo, ventre, e o outro lado).
  const anelPeixe = ([x, t, b, w]: Estacao): V3[] => [
    [x, t, 0], [x, 0.4 * t, w], [x, -0.45 * b, 0.88 * w], [x, -b, 0], [x, -0.45 * b, -0.88 * w], [x, 0.4 * t, -w],
  ];
  const tomFace = (i: number): number => (i === 0 || i === 5 ? TOM_PEIXE.dorso : i === 1 || i === 4 ? TOM_PEIXE.flanco : TOM_PEIXE.ventre);
  const aneis = FUSO_PEIXE.map(anelPeixe);
  const focinho: V3 = [0.5, 0.005, 0], fim: V3 = [-0.31, 0.003, 0];
  for (let i = 0; i < 6; i++) {
    const i2 = (i + 1) % 6;
    const a0 = aneis[0];
    tri(focinho, a0[i], a0[i2], [0.3, 0, 0], PARTE_AGUA.peixe, tomFace(i));
    for (let s = 0; s + 1 < aneis.length; s++) {
      const A = aneis[s], B = aneis[s + 1];
      const c: V3 = [(A[0][0] + B[0][0]) / 2, 0, 0];
      tri(A[i], B[i], B[i2], c, PARTE_AGUA.peixe, tomFace(i));
      tri(A[i], B[i2], A[i2], c, PARTE_AGUA.peixe, tomFace(i));
    }
    const z = aneis[aneis.length - 1];
    tri(fim, z[i2], z[i], [-0.27, 0, 0], PARTE_AGUA.peixe, tomFace(i));
  }
  // Cauda bifurcada (vertical), a dorsal e as peitorais (abertas para os lados: de cima se leem).
  const pc: V3 = [-0.28, 0.036, 0], pb: V3 = [-0.28, -0.03, 0], entalhe: V3 = [-0.42, 0.004, 0];
  fina(pc, [-0.5, 0.15, 0], entalhe);
  fina(pc, entalhe, pb);
  fina(pb, entalhe, [-0.5, -0.13, 0]);
  fina([0.08, 0.124, 0], [-0.1, 0.1, 0], [-0.06, 0.18, 0]);
  for (const l of [1, -1]) fina([0.22, -0.04, 0.095 * l], [0.14, -0.045, 0.11 * l], [0.1, -0.065, 0.18 * l]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aParte', new THREE.Float32BufferAttribute(parte, 1));
  geo.setAttribute('aTom', new THREE.Float32BufferAttribute(tom, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** De noite o peixe é uma silhueta mais escura que a água em qualquer lua (fração da luz do lugar), e o inseto, um ponto claro sobre o capim. */
const PEIXE_DE_NOITE = 0.21, INSETO_DE_NOITE = new THREE.Color(0.8, 0.8, 0.72);

/** Quanto o peixe da água plana (Artístico) a escurece, de dia e de noite, e a altura da cauda deitada: ela começa embaixo do corpo, que a tapa (à vista, pintaria duas vezes). */
const PEIXE_PLANO = { dia: 0.36, noite: 0.55, cauda: -0.05 };

function criarMalhaAgua(): {
  malha: THREE.InstancedMesh; dados: THREE.InstancedBufferAttribute; nado: THREE.InstancedBufferAttribute; tempo: { value: number };
} {
  const geo = geometriaDaAgua();
  const dados = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AGUA * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const nado = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AGUA * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aDado', dados);
  geo.setAttribute('aNado', nado);
  const tempo = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'microfauna-agua',
    transparent: true,
    // B51c: o peixe é sólido (3D): grava a profundidade, para as faces de trás e a cauda não vazarem pelo corpo.
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    fog: true,
    uniforms: { uLuz: { value: luzDaAgua() }, uTempo: tempo, ...LUZ_DOS_ELEMENTOS, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: `
      attribute float aParte;
      attribute float aTom;
      attribute vec4 aDado;
      // B51c: (fase do nado em rad, amplitude 0–2, curva da virada, 0).
      attribute vec4 aNado;
      varying vec2 vP;
      varying vec4 vDado;
      varying float vTom;
      varying float vLuzFace;
      varying vec3 vLuzNoite;
      ${GLSL_LUZ_DOS_ELEMENTOS}
      #include <fog_pars_vertex>
      void main() {
        vP = uv * 2.0 - 1.0;
        vDado = aDado;
        vTom = aTom;
        vec3 p = position;
        vec3 n = normal;
        bool peixe = aDado.x < 0.5;
        if (peixe != (aParte > 0.5)) p = vec3(0.0);
        #ifdef AGUA_PLANA
        // Só o corpo e a cauda, que se deita para ser vista de cima: sem sombra, dorsal nem peitorais.
        if (!peixe || (aTom > 2.5 && position.x > -0.2)) p = vec3(0.0);
        else if (aTom > 2.5) p = vec3(p.x > -0.3 ? -0.12 : p.x, ${PEIXE_PLANO.cauda}, p.y);
        #endif
        if (peixe) {
          // O gingado: uma onda que corre do focinho à cauda, mais larga atrás; a virada curva o corpo.
          float s = clamp(0.5 - position.x, 0.0, 1.0);
          float k = 5.5;
          float ph = aNado.x - k * s;
          float amp = aNado.y * (0.012 + 0.085 * s * s);
          p.z += amp * sin(ph) + aNado.z * s * s;
          float dzds = aNado.y * 0.17 * s * sin(ph) - amp * k * cos(ph) + 2.0 * aNado.z * s;
          float a = atan(-dzds);
          float c = cos(a), sn = sin(a);
          n = vec3(n.x * c - n.z * sn, n.y, n.x * sn + n.z * c);
        }
        vec3 nw = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);
        vLuzFace = max(dot(nw, normalize(vec3(0.3, 1.0, 0.2))), 0.0);
        vLuzNoite = luzDoElemento(uElNoite > 0.0 ? luminarEm((modelMatrix * (instanceMatrix * vec4(p, 1.0))).xyz) : 1.0);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uLuz;
      uniform float uTempo;
      varying vec2 vP;
      varying vec4 vDado;
      varying float vTom;
      varying float vLuzFace;
      varying vec3 vLuzNoite;
      uniform float uElNoite;
      #include <fog_pars_fragment>
      void main() {
        // vDado: tipo (0 peixe, 1 sombra), alfa (já com o entrar/sair), flanco (arranque), fase.
        float alfa;
        vec3 cor;
        float luz = clamp(max(max(uLuz.r, uLuz.g), uLuz.b), 0.0, 1.0);
        #ifdef AGUA_PLANA
        // Só escurece a água que está embaixo: fica no tom dela em qualquer hora, também na barrenta.
        cor = vec3(0.0);
        alfa = vDado.y * mix(${PEIXE_PLANO.dia}, ${PEIXE_PLANO.noite}, uElNoite);
        #else
        if (vDado.x < 0.5) {
          // B51c: o peixe 3D — dorso escuro, flanco oliva, ventre mais claro; luz da face (chapada).
          // De dia, mais claro que a água, que é funda e escura: escuro, ele sumia nela.
          if (vTom < 0.5) cor = vec3(0.13, 0.15, 0.09);
          else if (vTom < 1.5) cor = vec3(0.33, 0.37, 0.25);
          else if (vTom < 2.5) cor = vec3(0.5, 0.5, 0.42);
          else cor = vec3(0.13, 0.135, 0.085);
          // De noite, sem os pisos do dia: a luz do lugar, já com a sombra.
          cor *= (0.45 + 0.75 * vLuzFace) * mix(vec3(0.65 + 0.35 * luz), ${PEIXE_DE_NOITE} * vLuzNoite, uElNoite);
          // O arranque acende o flanco (o brilho prateado que se vê de cima).
          float fl = vTom > 0.5 && vTom < 1.5 ? vDado.z : vTom < 0.5 ? vDado.z * 0.35 : 0.0;
          cor = mix(cor, vec3(0.85, 0.9, 0.92) * mix(vec3(max(0.3, luz)), vLuzNoite, uElNoite), fl * 0.7);
          alfa = vDado.y * (vTom > 2.5 ? 0.75 : 1.0);
        } else {
          // Sombra no leito: o fuso borrado.
          float d = length(vec2((vP.x - 0.05) / 0.85, vP.y / 0.62));
          alfa = (1.0 - smoothstep(0.35, 1.0, d)) * vDado.y;
          cor = vec3(0.02, 0.04, 0.04) * vLuzNoite;
        }
        #endif
        if (alfa < 0.01) discard;
        gl_FragColor = vec4(cor, alfa);
        #ifdef AGUA_PLANA
        // A água embaixo já tem a névoa.
        #else
        #include <fog_fragment>
        // B51b: só metade da névoa (na câmera ortográfica ela é um véu igual em tudo e apagava o dorso escuro).
        gl_FragColor.rgb = mix(gl_FragColor.rgb, cor, 0.5);
        #endif
      }`,
  });
  comAguaPlana(mat);
  const malha = new THREE.InstancedMesh(geo, mat, MAX_AGUA);
  malha.name = 'microfauna-agua';
  malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  malha.frustumCulled = false;
  malha.castShadow = false;
  malha.receiveShadow = false;
  malha.renderOrder = ORDEM_AGUA_MICRO;
  malha.count = 0;
  return { malha, dados, nado, tempo };
}

export function criarMicrofaunaView(scene: THREE.Scene, semente: number): MicrofaunaView {
  const sim = new Microfauna(semente);
  const D = DEFS_MICRO.desenho;
  const forteMs = defsPeixeRio(DEFS_MICRO).forte_ms;

  const geoFormas = geometriaDasFormas();
  const instPose = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const instCorA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const instCorB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const instCorC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geoFormas.setAttribute('aPose', instPose);
  geoFormas.setAttribute('aCorA', instCorA);
  geoFormas.setAttribute('aCorB', instCorB);
  geoFormas.setAttribute('aCorC', instCorC);
  const formas = new THREE.InstancedMesh(geoFormas, comSombraDaNoite(materialDasFormas()), MAX);
  formas.name = 'microfauna-formas';
  formas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  formas.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  formas.frustumCulled = false;
  formas.castShadow = false;
  formas.receiveShadow = false;
  formas.count = 0;

  const posPontos = new Float32Array(MAX_PONTOS * 3);
  const corPontos = new Float32Array(MAX_PONTOS * 3);
  const geoPontos = new THREE.BufferGeometry();
  geoPontos.setAttribute('position', new THREE.BufferAttribute(posPontos, 3).setUsage(THREE.DynamicDrawUsage));
  geoPontos.setAttribute('color', new THREE.BufferAttribute(corPontos, 3).setUsage(THREE.DynamicDrawUsage));
  geoPontos.setDrawRange(0, 0);
  const pontos = new THREE.Points(geoPontos, comLuzDaNoite(new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: false })));
  pontos.name = 'microfauna-pontos';
  pontos.frustumCulled = false;

  const disco = new THREE.CircleGeometry(0.15, 8);
  disco.rotateX(-Math.PI / 2);
  const buracos = new THREE.InstancedMesh(disco, comLuzDaNoite(new THREE.MeshBasicMaterial({ color: 0x1a140f })), MAX_BURACOS);
  buracos.name = 'microfauna-buracos';
  buracos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  buracos.frustumCulled = false;
  buracos.count = 0;
  const { malha: aguaMicro, dados: dadosAgua, nado: nadoAgua, tempo: tempoAgua } = criarMalhaAgua();
  /** B51c: o peixe desenhado de cada bicho da água — segue a sim com mola e entra e sai aos poucos. */
  const peixes = new Map<string, PeixeDesenhado>();
  scene.add(formas, pontos, buracos, aguaMicro);
  /** B51b: as ondas na água (fuga, mergulho, arranque, pulinho), no relógio desta vista. */
  const ondasAgua: Array<{ x: number; z: number; t: number; forca: number }> = [];
  const estadoAntes = new Map<string, string>();
  /** B51b: o arranque do peixe e o pulinho do sapo do quadro anterior (a onda nasce no começo). */
  const cicloAntes = new Map<string, boolean>();
  /** R18c: o pássaro desenhado (posição, rumo e inclinação alisados: aponta para onde vai). */
  const aveDesenho = new Map<string, AveDesenhada>();
  /** O rumo desenhado de cada rato (vira aos poucos, não de estalo). */
  const rumoRato = new Map<string, number>();
  /** R18b: a espécie de cada pássaro (pelo bioma da casa, uma vez). */
  const especieAve = new Map<string, Ave>();

  const cores = new Map<EspecieMicro, THREE.Color>();
  for (const e of Object.keys(FORMA) as EspecieMicro[]) cores.set(e, new THREE.Color(FORMA[e].cor));
  const cor = new THREE.Color();
  const o = new THREE.Object3D();
  // R18c: o rumo (y) e depois a inclinação do pássaro no eixo dele (z); os outros só usam o rumo.
  o.rotation.order = 'YZX';
  /** A altura do chão de cada bicho (só reconsulta quando ele anda ou o relevo muda: `chaoMudou`). */
  const alturas = new Map<string, { x: number; z: number; y: number; cheia: number }>();
  const alturaDe = (id: string, x: number, z: number, m: MundoMicroView): number => {
    const a = alturas.get(id);
    const cheia = m.cheia?.() ?? 0;
    // (B63: perto de cratera e aterro a água sobe e desce com o bicho parado; na cheia, a do rio e do lago também)
    if (a && Math.abs(a.x - x) < 0.05 && Math.abs(a.z - z) < 0.05 && Math.abs(a.cheia - cheia) < 0.004 && !m.aguaMudou?.(x, z, 0)) return a.y;
    const y = m.altura(x, z);
    alturas.set(id, { x, z, y, cheia });
    return y;
  };
  let tempo = 0;
  /** B51c: o custo do `quadro` (ms): o primeiro (o anel inteiro na abertura) e o pior depois dele. */
  const custo = { primeiro: 0, pior: 0, quadros: 0, abertura: [] as number[] };
  const ultimos = { formas: 0, passaros: 0, sapos: 0, pontos: 0, buracos: 0, agua: 0, ondas: 0 };
  /** Quantas formas o quadro já pôs (zerada no começo do `quadroDentro`). */
  let nf = 0;
  /** Uma instância das formas (desenho, pose e cores); escala por eixo. */
  const forma = (x: number, y: number, z: number, rumo: number, sx: number, sy: number, sz: number, golpe: Bicho['golpe'] = null, comprido = 0): number => {
    o.position.set(x, y, z);
    o.rotation.set(0, -rumo, 0);
    o.scale.set(sx, sy, sz);
    virarNoTombo(o, golpe, tempo, rumo, comprido);
    o.updateMatrix();
    formas.setMatrixAt(nf, o.matrix);
    return nf++;
  };
  /** O que a sim diz do pássaro para a pose (reaproveitado: `poseDoPassaro` só lê). */
  const ditoDaAve: { subida: number | undefined; bicando: boolean; salto: Bicho['salto'] } = { subida: undefined, bicando: false, salto: null };

  const ponto = (i: number, x: number, y: number, z: number, c: THREE.Color): void => {
    posPontos[i * 3] = x; posPontos[i * 3 + 1] = y; posPontos[i * 3 + 2] = z;
    corPontos[i * 3] = c.r; corPontos[i * 3 + 1] = c.g; corPontos[i * 3 + 2] = c.b;
  };
  const rgb = (attr: THREE.InstancedBufferAttribute, i: number, hex: number, w?: number): void => {
    cor.setHex(hex);
    if (w === undefined) attr.setXYZ(i, cor.r, cor.g, cor.b);
    else attr.setXYZW(i, cor.r, cor.g, cor.b, w);
  };
  const onda = (x: number, z: number, forca: number): void => {
    ondasAgua.push({ x, z, t: tempo, forca });
    if (ondasAgua.length > 16) ondasAgua.shift();
  };
  /** B51c: o peixe (sombra no leito + corpo 3D) na chamada da água; devolve o próximo índice. */
  const desenharPeixe = (v: PeixeDesenhado, na: number): number => {
    if (v.alfa < 0.01 || na + 2 > MAX_AGUA) return na;
    const a = smoothstep(0, 1, v.alfa);
    const L = tamanhoDeLeitura(v.real, PISO_LEITURA.peixe);
    const [sx, sz] = AGUA_MICRO.sombraDesloc, k = L / v.real;
    o.position.set(v.x + sx * k, v.sup - AGUA_MICRO.sombraFundo - v.desce - (1 - a) * NADO.fundoSai, v.z + sz * k);
    o.rotation.set(0, -v.rumo, 0);
    o.scale.set(L * 1.05, 1, L * AGUA_MICRO.largura * 1.15);
    o.updateMatrix();
    aguaMicro.setMatrixAt(na, o.matrix);
    nadoAgua.setXYZW(na, 0, 0, 0, 0);
    dadosAgua.setXYZW(na++, TIPO.sombra, AGUA_MICRO.alfaSombra * a, v.flanco, v.faseB);
    // O corpo logo abaixo da superfície (o dorso a ~1 cm dela); some descendo.
    o.position.set(v.x, v.sup - (AGUA_MICRO.fundo + AGUA_MICRO.dorso * L) - v.desce - (1 - a) * NADO.fundoSai, v.z);
    o.scale.set(L, L, L);
    // (na água, em volta do meio dele)
    virarNoTombo(o, v.golpe, tempo, v.rumo, 0);
    o.updateMatrix();
    aguaMicro.setMatrixAt(na, o.matrix);
    nadoAgua.setXYZW(na, v.fase, v.amp, v.curva, 0);
    dadosAgua.setXYZW(na++, TIPO.peixe, AGUA_MICRO.alfaPeixe * a, v.flanco, v.faseB);
    return na;
  };
  /** O peixe de onde a água saiu fica deitado no chão, à vista (não embaixo dele), e desce com o chão que a cratera baixou. */
  const naLama = (v: PeixeDesenhado, dt: number, m: MundoMicroView): void => {
    const L = tamanhoDeLeitura(v.real, PISO_LEITURA.peixe);
    v.sup = Math.max(m.altura(v.x, v.z) + AGUA_MICRO.fundo + 2 * AGUA_MICRO.dorso * L + (1 - smoothstep(0, 1, v.alfa)) * NADO.fundoSai, v.sup - 4 * dt);
    v.desce = Math.max(0, v.desce - NADO.desceMs * dt);
  };
  /** O começo de um ciclo (arranque, pulinho): verdadeiro só no primeiro quadro dele. */
  const comecou = (id: string, dentro: boolean): boolean => {
    const antes = cicloAntes.get(id) ?? true;
    cicloAntes.set(id, dentro);
    return dentro && !antes;
  };

  return {
    sim,
    quadro(dt, j, ctx, m, extra) {
      const t0 = performance.now();
      try {
        quadroDentro(dt, j, ctx, m, extra);
      } finally {
        const ms = performance.now() - t0;
        if (custo.quadros++ === 0) custo.primeiro = ms;
        if (custo.quadros > 1) custo.pior = Math.max(custo.pior, ms);
        if (custo.abertura.length < 12) custo.abertura.push(+ms.toFixed(1));
      }
    },
    chamar(x, z, m) {
      return sim.chamar(x, z, m);
    },
    ondas(agora) {
      const out: EpicentroAgua[] = [];
      for (let i = ondasAgua.length - 1; i >= 0 && out.length < ONDA_MICRO.max; i--) {
        const w = ondasAgua[i];
        const idade = tempo - w.t;
        if (idade >= VIDA_EPICENTRO) break;
        out.push({ x: w.x, z: w.z, t0: agora - idade, forca: w.forca, tipo: 'acao', dx: 0, dz: 0 });
      }
      return out.reverse();
    },
    chaoMudou() {
      alturas.clear();
    },
    estado() {
      return {
        ...sim.estado(),
        desenho: {
          ...ultimos, triangulosPorForma: geoFormas.getAttribute('position').count / 3,
          custo: { primeiro_ms: +custo.primeiro.toFixed(2), pior_ms: +custo.pior.toFixed(2), quadros: custo.quadros, abertura_ms: custo.abertura },
        },
      };
    },
  };

  function quadroDentro(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicroView, extra?: ExtraMicro): void {
      tempo += dt;
      tempoAgua.value = tempo;
      sim.passo(dt, j, ctx, m, extra);
      if (alturas.size > MAX * 4) alturas.clear();
      nf = 0;
      let np = 0, nb = 0, na = 0, nAves = 0, nSapos = 0;
      for (const b of sim.bichos.values()) {
        const f = FORMA[b.esp];
        const corEsp = cores.get(b.esp)!;
        // B51b: a onda na água na mudança de estado (fuga do peixe; o sapo que mergulha).
        const antes = estadoAntes.get(b.id);
        if (antes !== b.estado) {
          estadoAntes.set(b.id, b.estado);
          if (antes && b.esp === 'peixe' && b.estado === 'fugindo') onda(b.x, b.z, ONDA_MICRO.fuga);
          if (antes && b.esp === 'sapo' && b.estado === 'escondido' && m.prof(b.x, b.z) > 0.03) onda(b.x, b.z, ONDA_MICRO.mergulho);
        }
        if (b.buraco && nb < MAX_BURACOS) {
          o.position.set(b.refX, alturaDe(b.id + ':b', b.refX, b.refZ, m) + 0.012, b.refZ);
          o.rotation.set(0, 0, 0);
          // (o buraco abre e fecha com o rato que chega ou vai embora)
          o.scale.setScalar(Math.max(0.01, b.alfa));
          o.updateMatrix();
          buracos.setMatrixAt(nb++, o.matrix);
        }
        const t = tempo + b.fase * 10;
        const dist = Math.hypot(b.x - j.x, b.z - j.z);
        if (b.esp === 'peixe') {
          // B51c: o peixe desenhado segue o ponto da volta (ou o da fuga) com mola; a cauda soma a fase;
          // R25: desce ao chegar ao esconderijo e some só dentro dele; o que volta ou nasce, entra aos poucos.
          let px = b.x, pz = b.z, flanco = 0;
          let v = peixes.get(b.id);
          const falta = b.estado === 'livre' || !v ? Infinity : Math.hypot(b.refX - v.x, b.refZ - v.z);
          const fuga = b.estado === 'fugindo' || (b.estado === 'escondido' && falta > NADO.dentroM && falta < Infinity);
          // B51d: na corrente forte do rio ele fica parado no lugar, de frente para ela.
          const contra = b.corrente && b.corrente.v >= forteMs ? b.corrente : null;
          if (fuga || b.golpe) flanco = 0.8;
          else if (b.estado === 'livre' && contra && !b.rota) {
            // Mantém o lugar: só um balanço lento de lado e de leve para trás e para a frente; o arranque
            // é uma arrancada curta contra a corrente (o flanco acende) e a água o devolve devagar.
            const ar = arranqueDoPeixe(t, b.fase);
            const lado = 0.07 * Math.sin(t * 0.53 + b.fase * 7);
            const frente = 0.06 * Math.sin(t * 0.29 + b.fase * 4) + (ar.u >= 0 ? 0.3 * Math.sin(ar.u * Math.PI) : 0);
            px += -contra.x * frente - contra.z * lado;
            pz += -contra.z * frente + contra.x * lado;
            if (ar.u >= 0) flanco = Math.sin(ar.u * Math.PI);
            if (comecou(b.id, ar.u >= 0) && dist < ONDA_MICRO.arranqueAte) onda(px, pz, ONDA_MICRO.arranque);
          } else if (b.estado === 'livre' && !b.rota) {
            // Nada em volta da casa; o arranque adianta a volta (somado, sem voltar), acende o flanco e abre uma onda.
            const ar = arranqueDoPeixe(t, b.fase);
            const w = (Math.PI * 2) / AGUA_MICRO.voltaNado * (b.fase < 0.5 ? 1 : -1);
            const fase = w * t + b.fase * 6.28 + Math.sign(w) * avancoDoArranque(t, b.fase);
            const rN = AGUA_MICRO.raioNado * (0.7 + 0.3 * Math.sin(t * 0.37 + b.fase * 9));
            px += Math.cos(fase) * rN;
            pz += Math.sin(fase) * rN;
            if (ar.u >= 0) flanco = Math.sin(ar.u * Math.PI);
            if (comecou(b.id, ar.u >= 0) && dist < ONDA_MICRO.arranqueAte) onda(px, pz, ONDA_MICRO.arranque);
          }
          if (!v) {
            const real = AGUA_MICRO.peixeMin + AGUA_MICRO.peixeVar * b.fase;
            v = {
              x: px, z: pz, vx: 0, vz: 0, rumo: b.fase * Math.PI * 2, giro: 0, fase: b.fase * 6.28, amp: NADO.ampBase, curva: 0,
              alfa: 0, flanco: 0, faseB: b.fase, real, sup: 0, desce: 0, golpe: null,
            };
            peixes.set(b.id, v);
          }
          // (o que surge noutro lugar, sem caminho pela água, não o atravessa: nem apagado, nem pelo seco de onde a água saiu)
          v.golpe = b.golpe;
          const seco = m.prof(v.x, v.z) <= 0.03, salta = Math.hypot(px - v.x, pz - v.z) > 1.5 && (v.alfa <= 0 || (seco && b.estado === 'livre'));
          if (salta && v.alfa > 0) {
            // (à vista no seco: apaga-se ali antes)
            naLama(v, dt, m);
            passoDoPeixe(v, dt, v.x, v.z, false, 0, 0);
            na = desenharPeixe(v, na);
            continue;
          }
          if (salta) {
            v.x = px;
            v.z = pz;
            v.vx = v.vz = 0;
          }
          passoDoPeixe(v, dt, px, pz, fuga, b.estado === 'escondido' && !fuga ? 0 : 1, flanco, b.estado === 'livre' && !b.rota ? contra : null);
          if (!salta && (seco || m.prof(b.x, b.z) <= 0.03)) naLama(v, dt, m);
          else v.sup = alturaDe(b.id, b.x, b.z, m);
          const fundo = b.onde && falta < NADO.desceM ? Math.min(b.onde === 'fundo' ? NADO.desceNoLago : NADO.desceMax, NADO.desceAte * m.prof(v.x, v.z)) * (1 - smoothstep(0.8, NADO.desceM, falta)) : 0;
          v.desce += Math.max(-NADO.desceMs * dt, Math.min(NADO.desceMs * dt, fundo - v.desce));
          na = desenharPeixe(v, na);
          continue;
        }
        if (b.estado === 'escondido') continue;
        const chao = alturaDe(b.id, b.x, b.z, m);
        const longe = dist > pertoNaVista(D.perto_m);
        // R18c: no clima ruim a nuvem e a cigarra descem e somem aos poucos (e voltam do mesmo jeito).
        if (b.alfa <= 0.02) continue;
        const baixa = (1 - b.alfa) * f.alto * 0.8;
        if (b.esp === 'insetos') {
          // R18: a nuvem levada pelo vento se desfaz — abre e se estica pelo caminho — e se junta de novo.
          const disp = b.der?.disp ?? 0, ox = b.der?.ox ?? 0, oz = b.der?.oz ?? 0;
          const nPontos = Math.ceil(PONTOS_NUVEM * b.alfa);
          const corNuvem = cor.copy(corEsp).lerp(INSETO_DE_NOITE, LUZ_DOS_ELEMENTOS.uElNoite.value);
          for (let k = 0; k < nPontos && np < MAX_PONTOS; k++) {
            const a = t * (1.3 + k * 0.17) + k * 0.9;
            const r = (0.25 + 0.12 * Math.sin(t * 0.7 + k)) * (1 + NUVEM_ABRE * disp);
            const atras = 0.7 * disp * (k / (PONTOS_NUVEM - 1));
            const yk = chao + f.alto - baixa + (0.25 + 0.5 * disp) * Math.sin(t * 1.9 + k * 1.3);
            ponto(np++, b.x - ox * atras + Math.cos(a) * r, yk, b.z - oz * atras + Math.sin(a) * r, corNuvem);
          }
          continue;
        }
        let x = b.x, z = b.z, y = chao + f.alto + b.voo + sobeNoTombo(b.golpe, f.alto);
        if (b.esp === 'passaro') {
          // R18c: no voo, o arco entre a altura de partida e a de pouso (copa ou chão); parado, o poleiro
          // ou o chão; saltitando, o pulinho. Uma trava (8 m/s) só contra salto de teleporte.
          if (nf >= MAX) continue;
          // R18b: o pássaro com forma, a qualquer distância.
          let ave = especieAve.get(b.id);
          if (!ave) {
            ave = aveDe(m.bioma(b.casaX, b.casaZ), b.fase);
            especieAve.set(b.id, ave);
          }
          const s = tamanhoDeLeitura(ave.tam, PISO_LEITURA.passaro) / COMPRIMENTO_MALHA.passaro;
          const L = s * COMPRIMENTO_MALHA.passaro;
          const g = chao + f.alto;
          const voando = b.trajeto !== null;
          let alvo = b.trajeto ? alturaNoVoo(b.trajeto, g) : (b.poleiroY ?? g + sobeNoTombo(b.golpe, f.alto));
          if (b.salto) alvo += Math.sin(Math.PI * b.salto.u) * L * (b.salto.asa ? 0.4 : 0.22);
          let a = aveDesenho.get(b.id);
          if (!a) {
            a = { x, y: alvo, z, rumo: b.rumo, incl: 0, asa: voando ? 1 : 0 };
            aveDesenho.set(b.id, a);
          }
          y = a.y + Math.max(-8 * dt, Math.min(8 * dt, alvo - a.y));
          const ociosa = b.poleiroY !== null || b.acao === 'bica' ? 0 : 0.3 * Math.sin(t * 0.4);
          const subida = orientarAve(a, x, y, z, dt, voando, b.rumo + ociosa);
          ditoDaAve.subida = voando ? subida : undefined;
          ditoDaAve.bicando = b.acao === 'bica' && !b.salto;
          ditoDaAve.salto = b.salto;
          const p = poseDoPassaro(t, b.fase, debate(b.golpe), 0, b.poleiroY === null && !voando && !b.golpe, ditoDaAve);
          a.asa += (p.asa - a.asa) * (1 - Math.exp(-dt / ABRE_ASA_S));
          // O corpo reage à batida: sobe na descida da asa e desce na subida (e balança o bico junto).
          let arfa = 0, inclBate = 0;
          if (voando && p.batida > 0.13) {
            const fb = t * Math.PI * 2 * 8 + b.fase * 6;
            arfa = -Math.sin(fb) * L * 0.06;
            inclBate = 0.07 * Math.cos(fb);
          }
          o.position.set(x, y + arfa, z);
          // R18d: na bicada o corpo inclina para a frente (em volta dos pés) e a cabeça desce no pescoço.
          const bic = divisaoDaBicada(p.bica);
          o.rotation.set(0, -a.rumo, a.incl + inclBate - bic.corpo);
          o.scale.set(s, s, s);
          virarNoTombo(o, b.golpe, t, a.rumo, L);
          o.updateMatrix();
          formas.setMatrixAt(nf, o.matrix);
          const i = nf++;
          rgb(formas.instanceColor as THREE.InstancedBufferAttribute, i, ave.dorso);
          rgb(instCorA, i, ave.ventre, bic.cabeca);
          rgb(instCorB, i, ave.asa, p.mao);
          rgb(instCorC, i, ave.mancha, MANCHA[ave.onde]);
          instPose.setXYZW(i, DESENHO.passaro, a.asa, p.batida, p.cabeca);
          nAves++;
          continue;
        }
        if (b.esp === 'sapo') {
          // R18b/B51b: o sapo com forma (rã verde de 10–11 cm), a qualquer distância; olha para a água.
          if (nf >= MAX) continue;
          let salto = 0;
          if (b.estado === 'fugindo') {
            salto = Math.abs(Math.sin(t * 7));
            y += salto * 0.14;
          } else if (b.golpe) {
            // (de patas para cima, chuta o ar)
            if (debate(b.golpe)) salto = 0.5 + 0.5 * Math.sin(t * 13);
          } else {
            const pl = pulinhoDoSapo(t, b.fase);
            if (pl.u >= 0) {
              salto = Math.sin(pl.u * Math.PI);
              y += salto * 0.1;
            }
            if (comecou(b.id, pl.anel < Infinity) && m.prof(b.x, b.z) > 0.03) onda(b.x, b.z, ONDA_MICRO.pulinho);
          }
          const rumo = Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x) + (b.estado === 'fugindo' ? 0 : 0.5 * (b.fase - 0.5));
          const sp = SAPOS[b.fase < 0.6 ? 0 : 1];
          const s = (tamanhoDeLeitura(sp.tam, PISO_LEITURA.sapo) / COMPRIMENTO_MALHA.sapo) * b.alfa;
          const i = forma(x, y, z, rumo, s, s, s, b.golpe, tamanhoDeLeitura(sp.tam, PISO_LEITURA.sapo));
          rgb(formas.instanceColor as THREE.InstancedBufferAttribute, i, sp.dorso);
          rgb(instCorA, i, sp.ventre, 0);
          rgb(instCorB, i, sp.pernas);
          rgb(instCorC, i, sp.mancha, MANCHA.cabeca);
          // B51c: a garganta pulsa parado (duas ou três vezes, depois descansa).
          const ciclo = clamp01((Math.sin(t * 0.7 + b.fase * 4) - 0.1) / 0.3);
          const r = b.estado === 'fugindo' ? 0 : (1 - salto) * Math.max(0, Math.sin(t * 5)) * ciclo;
          instPose.setXYZW(i, DESENHO.sapo, salto, r, 0);
          nSapos++;
          continue;
        }
        if (b.esp === 'rato') {
          // R18e: o rato em forma (corpo, focinho, orelhas redondas, cauda fina e patas), a qualquer
          // distância, no tamanho de leitura (R18d: o mesmo de perto e de longe). Corre aos pulinhos na
          // fuga; andando para casa, as patas alternam; parado, só a cauda mexe.
          if (nf >= MAX) continue;
          const fuga = b.estado === 'fugindo';
          if (fuga) y += Math.abs(Math.sin(t * 14)) * 0.06;
          const anda = fuga || !!b.passo || debate(b.golpe);
          // Parado, fica virado para onde andou por último, com um balanço leve.
          const alvo = b.golpe ? b.rumo : fuga ? Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x)
            : b.rumo + (b.passo ? 0 : 0.3 * Math.sin(t * 0.4));
          const rumo = virarPara(rumoRato.get(b.id) ?? alvo, alvo, dt, 0.12);
          rumoRato.set(b.id, rumo);
          const s = tamanhoDeLeitura(RATO.real, PISO_LEITURA.rato) / COMPRIMENTO_BICHO.rato;
          const p = poseDoBicho(t, b.fase, anda, fuga ? 4.2 : 2.2);
          const i = forma(x, y - f.alto, z, rumo, s, s, s, b.golpe, tamanhoDeLeitura(RATO.real, PISO_LEITURA.rato));
          rgb(formas.instanceColor as THREE.InstancedBufferAttribute, i, RATO.dorso);
          rgb(instCorA, i, RATO.ventre, 0);
          rgb(instCorB, i, RATO.pele);
          rgb(instCorC, i, RATO.pele, MANCHA.cabeca);
          instPose.setXYZW(i, DESENHO.rato, p.passada, p.cauda, 0);
          continue;
        }
        // Movimento mínimo: a cigarra voa em volta.
        if (b.esp === 'cigarra') {
          x += Math.cos(t * 0.8) * 0.6;
          z += Math.sin(t * 1.1) * 0.6;
          y += 0.3 * Math.sin(t * 2.3) - baixa;
        }
        if (longe) {
          if (np < MAX_PONTOS) ponto(np++, x, y, z, corEsp);
          continue;
        }
        if (nf >= MAX) continue;
        // R18c: voltando a pé para casa, olha para onde anda.
        const rumo = b.estado === 'fugindo' ? Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x)
          : b.passo ? b.rumo : b.fase * Math.PI * 2 + 0.3 * Math.sin(t * 0.4);
        const k = b.esp === 'cigarra' ? b.alfa : 1;
        const i = forma(x, y, z, rumo, f.e[0] * k, f.e[1] * k, f.e[2] * k);
        formas.setColorAt(i, corEsp);
        instPose.setXYZW(i, DESENHO.ico, 0, 0, 0);
      }
      // B51c: o peixe que saiu do anel (longe, ou o teto) some aos poucos onde estava.
      for (const [id, v] of peixes) {
        if (sim.bichos.has(id)) continue;
        if (v.alfa <= 0) {
          peixes.delete(id);
          continue;
        }
        if (m.prof(v.x, v.z) <= 0.03) naLama(v, dt, m);
        passoDoPeixe(v, dt, v.x, v.z, false, 0, 0);
        na = desenharPeixe(v, na);
      }
      formas.count = nf;
      formas.visible = nf > 0;
      subirAte(formas.instanceMatrix, nf);
      subirAte(formas.instanceColor, nf);
      subirAte(instPose, nf);
      subirAte(instCorA, nf);
      subirAte(instCorB, nf);
      subirAte(instCorC, nf);
      buracos.count = nb;
      buracos.visible = nb > 0;
      subirAte(buracos.instanceMatrix, nb);
      geoPontos.setDrawRange(0, np);
      pontos.visible = np > 0;
      subirAte(geoPontos.attributes.position as THREE.BufferAttribute, np);
      subirAte(geoPontos.attributes.color as THREE.BufferAttribute, np);
      aguaMicro.count = na;
      aguaMicro.visible = na > 0;
      subirAte(aguaMicro.instanceMatrix, na);
      subirAte(dadosAgua, na);
      subirAte(nadoAgua, na);
      if (estadoAntes.size > MAX * 4) {
        for (const id of estadoAntes.keys()) if (!sim.bichos.has(id)) estadoAntes.delete(id);
      }
      if (cicloAntes.size > MAX * 4) {
        for (const id of cicloAntes.keys()) if (!sim.bichos.has(id)) cicloAntes.delete(id);
      }
      if (aveDesenho.size > MAX * 2) {
        for (const id of aveDesenho.keys()) if (!sim.bichos.has(id)) aveDesenho.delete(id);
      }
      if (rumoRato.size > MAX * 2) {
        for (const id of rumoRato.keys()) if (!sim.bichos.has(id)) rumoRato.delete(id);
      }
      if (especieAve.size > MAX * 4) {
        for (const id of especieAve.keys()) if (!sim.bichos.has(id)) especieAve.delete(id);
      }
      while (ondasAgua.length && tempo - ondasAgua[0].t >= VIDA_EPICENTRO) ondasAgua.shift();
      ultimos.formas = nf;
      ultimos.passaros = nAves;
      ultimos.sapos = nSapos;
      ultimos.pontos = np;
      ultimos.buracos = nb;
      ultimos.agua = na;
      ultimos.ondas = ondasAgua.length;
  }
}
