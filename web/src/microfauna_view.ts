import * as THREE from 'three';
import {
  DEFS_MICRO, Microfauna, type Bicho, type Comido, type ContextoMicro, type EspecieMicro, type ExtraMicro, type JogadorMicro, type MundoMicro,
} from './sim/microfauna';
import { luzDaAgua } from './agua_relevo_view';
import { VIDA_EPICENTRO, type EpicentroAgua } from './sim/agua_fluidez';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN } from './controls';

/**
 * MICROFAUNA (E3d): o desenho e a ligação. A regra é `sim/microfauna.ts`.
 * Cenário barato, em QUATRO chamadas com teto (o pool da sim tem no máximo
 * `populacao.max` bichos):
 * - **pontos** (`THREE.Points`): a nuvem de insetos (sempre pontos, 7 por
 *   nuvem) e, de longe (além de `desenho.perto_m`), o bicho miúdo vira um ponto;
 * - **formas** (`InstancedMesh` de UMA malha com três desenhos, R18b): o corpo
 *   mínimo (icosaedro, com a proporção e a cor da espécie), o **pássaro**
 *   (corpo, cabeça com bico, cauda e asas que abrem, batem, planam e fecham;
 *   a cabeça vira e bica) e o **sapo** (corpo achatado, olhos e pernas que
 *   esticam no pulo). Cada instância mostra só o desenho dela (os outros
 *   triângulos colapsam num ponto no vértice): nenhuma chamada a mais. O
 *   pássaro e o sapo ficam em forma a qualquer distância;
 * - **buracos** (`InstancedMesh` de um disco escuro): a toca do rato;
 * - **água** (`microfauna-agua`, B51): o peixe e o lagostim, silhuetas logo
 *   abaixo da superfície desenhadas DEPOIS da lâmina (`ORDEM_AGUA_MICRO`).
 * Sem sombra projetada, sem textura.
 *
 * B51b: o anel na água saiu desta vista (era um quad claro que piscava por
 * cima de peixes que não se viam): a fuga, o arranque do peixe e o mergulho
 * do sapo viram **ondas da água** (`ondas`, epicentros isotrópicos), a
 * ondulação ANTIGA do próprio shader da lâmina (A5b), no rastro ANTIGO que o
 * B45c deixou como padrão. O peixe ganhou o tamanho real (22–30 cm), o
 * dorso escuro quase opaco, a sombra no leito e a cauda que ondula; o sapo
 * fica na lama aberta da margem (`sim.lamaDoSapo`).
 *
 * Leitura de longe: a câmera é ortográfica; o pássaro, o sapo e o peixe têm o
 * tamanho real, mas não encolhem na tela abaixo de um piso
 * (`PISO_LEITURA`, pela altura da câmera em `leitura`): de perto, real; com a
 * câmera no alto, o piso.
 */

export interface MundoMicroView extends MundoMicro {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
}

export interface MicrofaunaView {
  /** Um quadro; devolve o que ela comeu. R18: `extra` traz os abalos e o vento que leva os voadores. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicroView, pouso: { x: number; z: number } | null, extra?: ExtraMicro): Comido[];
  /** Mira automática do bote (m, mundo), ou `null`. */
  alvoDoBote(de: { x: number; z: number }, dir: { x: number; z: number }, alcance: number, ctx: ContextoMicro): { x: number; z: number } | null;
  /** Botão de teste: rato, pássaro, lagartixa, sapo e peixe em volta dela. */
  chamar(x: number, z: number, m: MundoMicroView): number;
  /** B51b: a altura da câmera ortográfica (m de tela); de longe os bichos crescem até `LEITURA_MAX`. */
  leitura(alturaCamera: number): void;
  /** B51b: as ondulações dos bichos na água (no relógio `agora` da água), para o shader da lâmina. */
  ondas(agora: number): EpicentroAgua[];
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
  lagartixa: { e: [0.18, 0.035, 0.05], cor: 0x6f7d3a, alto: 0.04 },
  sapo: { e: [0.12, 0.085, 0.11], cor: 0x6a9a2a, alto: 0 },
  peixe: { e: [0.2, 0.055, 0.07], cor: 0xb8c2c8, alto: -0.07 },
  lagostim: { e: [0.12, 0.045, 0.07], cor: 0x9a3b24, alto: -0.1 },
};

const MAX = DEFS_MICRO.populacao.max;
const PONTOS_NUVEM = 7;
const MAX_PONTOS = MAX * PONTOS_NUVEM;
const MAX_BURACOS = 32;
/** R18: a nuvem de insetos desfeita abre até (1 + isto) × o raio. */
export const NUVEM_ABRE = 5;

/**
 * B51b: o PISO de leitura (m) de cada bicho com a câmera no mais alto
 * (`ALTURA_CAMERA_MAX`); desce com a altura da câmera ortográfica. No tamanho
 * real, com a câmera no alto, o sapo de 11 cm dava 4–5 px de tela (medido na
 * captura do jogo): "do tamanho de pixels". Com o piso, ele não encolhe na
 * tela abaixo de ~11 px de comprimento (pássaro ~22, peixe ~17, a 844 px de
 * altura; o pássaro pousado, visto de cima com as asas fechadas, é uma gota
 * estreita e pede mais: a 0,42 m ainda dava ~6 px de largura); de perto,
 * vale o tamanho real.
 */
export const PISO_LEITURA = { sapo: 0.26, passaro: 0.5, peixe: 0.4 } as const;
/** B51b: o comprimento desenhado (m): o real, ou o piso de leitura proporcional à altura da câmera, o maior. */
export function tamanhoDeLeitura(real: number, piso: number, alturaCamera: number): number {
  const h = Math.min(ALTURA_CAMERA_MAX, Math.max(ALTURA_CAMERA_MIN, alturaCamera));
  return Math.max(real, (piso * h) / ALTURA_CAMERA_MAX);
}

/** B51: depois da lâmina (3) e da faixa do junco (4). */
export const ORDEM_AGUA_MICRO = 5;
/** B51/B51b: silhueta, sombra e arranque; os números da leitura sob a água. */
export const AGUA_MICRO = {
  /** B51b: o comprimento real do peixe (m): 22 a 30 cm pela fase; largura do quad = `largura` × o comprimento. */
  peixeMin: 0.22,
  peixeVar: 0.08,
  largura: 0.4,
  lagostim: [0.3, 0.15] as const,
  /** Abaixo da superfície (m); a sombra fica no leito, um pouco mais funda e deslocada. */
  fundo: 0.025,
  sombraFundo: 0.06,
  sombraDesloc: [0.05, 0.07] as const,
  /** Opacidade da silhueta (o peixe nada no raso; o lagostim fica no leito, mais apagado) e da sombra. */
  alfaPeixe: 0.9,
  alfaLagostim: 0.55,
  alfaSombra: 0.32,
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
const TIPO = { peixe: 0, lagostim: 1, sombra: 2 } as const;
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

/** B51: o pulinho do sapo parado (a cada 6–9 s, 0,35 s no ar): `u` 0–1 no ar e a idade do anel da queda (s). */
export function pulinhoDoSapo(t: number, fase: number): { u: number; anel: number } {
  const P = 6 + 3 * fase, AR = 0.35;
  const c = (((t + fase * 53) % P) + P) % P;
  return { u: c < AR ? c / AR : -1, anel: c >= AR && c - AR < AGUA_MICRO.anelS ? c - AR : Infinity };
}

// ---------------------------------------------------------------------------
// R18b: a malha única das formas (corpo mínimo, pássaro e sapo).

/** O desenho de cada instância (`aPose.x`). */
export const DESENHO = { ico: 0, passaro: 1, sapo: 2 } as const;
/** As partes da malha (`aParte`): qual desenho e o que se mexe. */
const PARTE = { ico: 0, corpo: 1, cabeca: 2, asaE: 3, asaD: 4, sapo: 5, pernas: 6 } as const;
/** O tom de cada face (`aTom`): de onde vem a cor. */
const TOM = { dorso: 0, ventre: 1, asa: 2, ombro: 3, escuro: 4, peito: 5, cabeca: 6 } as const;
/** Onde fica a mancha de cor (`aCorC.w`). */
const MANCHA = { cabeca: 0, peito: 1, ombro: 2 } as const;
/** Altura do corpo do pássaro acima do pé (unidades da malha, comprimento ~0,93). */
const Y_AVE = 0.13;
/** O eixo da asa (y, z) e o pescoço (x, y), em unidades da malha. */
const ASA_Y = 0.11 + Y_AVE, ASA_Z = 0.08;
const PESCOCO: [number, number] = [0.2, 0.12 + Y_AVE];
/** Comprimento da malha do pássaro (bico à cauda) e do sapo (focinho ao fim), para a escala real. */
export const COMPRIMENTO_MALHA = { passaro: 0.93, sapo: 0.93 } as const;

type V3 = [number, number, number];
/** Triângulos por instância, por desenho (a instância processa todos; só os dela ganham pixel). */
export const TRIANGULOS_DESENHO = { ico: 20, passaro: 31, sapo: 24 } as const;

/** Monta a malha não indexada: posição, posição alternativa (asa fechada, perna esticada), parte e tom. */
export function geometriaDasFormas(): THREE.BufferGeometry {
  const pos: number[] = [], alt: number[] = [], parte: number[] = [], tom: number[] = [];
  /** Um triângulo voltado para fora de `centro`; `fa` = a posição alternativa de cada vértice. */
  const tri = (a: V3, b: V3, c: V3, centro: V3, p: number, t: number, fa?: [V3, V3, V3]): void => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const g = [(a[0] + b[0] + c[0]) / 3 - centro[0], (a[1] + b[1] + c[1]) / 3 - centro[1], (a[2] + b[2] + c[2]) / 3 - centro[2]];
    const fora = n[0] * g[0] + n[1] * g[1] + n[2] * g[2] >= 0;
    const vs: V3[] = fora ? [a, b, c] : [a, c, b];
    const fs: V3[] = fa ? (fora ? fa : [fa[0], fa[2], fa[1]]) : vs;
    for (let k = 0; k < 3; k++) {
      pos.push(...vs[k]);
      alt.push(...fs[k]);
      parte.push(p);
      tom.push(t);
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

  // Corpo mínimo (o de antes): icosaedro de raio 1.
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const ip = ico.getAttribute('position');
  for (let i = 0; i < ip.count; i += 3) {
    const v = (k: number): V3 => [ip.getX(i + k), ip.getY(i + k), ip.getZ(i + k)];
    tri(v(0), v(1), v(2), [0, 0, 0], PARTE.ico, TOM.dorso);
  }
  ico.dispose();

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
  // Cauda em leque.
  const c1: V3 = [-0.26, 0.05 + Y, 0.035], c2: V3 = [-0.26, 0.05 + Y, -0.035], c3: V3 = [-0.5, 0.08 + Y, -0.085], c4: V3 = [-0.5, 0.08 + Y, 0.085];
  tri(c1, c2, c3, [-0.38, 0, 0], PARTE.corpo, TOM.asa);
  tri(c1, c3, c4, [-0.38, 0, 0], PARTE.corpo, TOM.asa);
  // Asas: aberta (posição) e fechada no flanco (alternativa); o ombro é a mancha de quem a tem ali.
  for (const lado of [1, -1]) {
    const z = (v: V3): V3 => [v[0], v[1], v[2] * lado];
    const yw = ASA_Y;
    const ab = { rf: z([0.1, yw, ASA_Z]), rb: z([-0.13, yw, ASA_Z]), tb: z([-0.17, yw, 0.5]), tf: z([0, yw, 0.52]) };
    const fe = { rf: z([0.08, 0.1 + Y, 0.155]), rb: z([-0.12, 0.11 + Y, 0.15]), tb: z([-0.36, 0.06 + Y, 0.07]), tf: z([-0.1, -0.02 + Y, 0.16]) };
    const p = lado > 0 ? PARTE.asaE : PARTE.asaD;
    const dentro: V3 = [0, yw - 1, 0];
    tri(ab.rf, ab.rb, ab.tb, dentro, p, TOM.asa, [fe.rf, fe.rb, fe.tb]);
    tri(ab.rf, ab.tb, ab.tf, dentro, p, TOM.asa, [fe.rf, fe.tb, fe.tf]);
    const o = 0.004;
    tri(z([0.1, yw + o, ASA_Z]), z([-0.03, yw + o, ASA_Z]), z([0.04, yw + o, 0.2]), dentro, p, TOM.ombro,
      [z([0.08, 0.1 + Y, 0.158]), z([-0.03, 0.105 + Y, 0.156]), z([0.03, 0.05 + Y, 0.162])]);
  }

  // Sapo: +x é o focinho, y para cima, a barriga em y ≈ 0.
  const anelSapo: V3[] = [[-0.02, 0.3, 0], [-0.02, 0.2, 0.3], [-0.02, 0.05, 0.33], [-0.02, 0.01, 0], [-0.02, 0.05, -0.33], [-0.02, 0.2, -0.3]];
  bipiramide(anelSapo, [0.48, 0.1, 0], [-0.45, 0.1, 0], PARTE.sapo, (i) => {
    if (i === 0 || i === 5) return TOM.cabeca;
    if (i === 1 || i === 4) return TOM.dorso;
    return TOM.ventre;
  });
  for (const lado of [1, -1]) {
    const z = (v: V3): V3 => [v[0], v[1], v[2] * lado];
    // Olho: pirâmide no alto da cabeça.
    const e: V3[] = [z([0.17, 0.26, 0.09]), z([0.27, 0.26, 0.09]), z([0.22, 0.25, 0.19])];
    const topo = z([0.22, 0.37, 0.14]);
    for (let i = 0; i < 3; i++) tri(e[i], e[(i + 1) % 3], topo, z([0.22, 0.2, 0.14]), PARTE.sapo, TOM.escuro);
    // Pernas: dobradas (posição) e esticadas no pulo (alternativa).
    const cima: V3 = [0, 1, 0];
    tri(z([-0.25, 0.1, 0.28]), z([0.02, 0.08, 0.33]), z([-0.3, 0.02, 0.55]), cima, PARTE.pernas, TOM.dorso,
      [z([-0.25, 0.1, 0.28]), z([-0.42, 0.08, 0.44]), z([-0.75, 0.05, 0.3])]);
    tri(z([-0.3, 0.02, 0.55]), z([0.05, 0.01, 0.48]), z([0.12, 0, 0.62]), cima, PARTE.pernas, TOM.dorso,
      [z([-0.75, 0.05, 0.3]), z([-0.95, 0.03, 0.2]), z([-1.0, 0.02, 0.42])]);
    tri(z([0.25, 0.08, 0.25]), z([0.35, 0, 0.4]), z([0.18, 0, 0.38]), cima, PARTE.pernas, TOM.dorso,
      [z([0.25, 0.08, 0.25]), z([0.42, 0.02, 0.36]), z([0.3, 0, 0.4])]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFechado', new THREE.Float32BufferAttribute(alt, 3));
  geo.setAttribute('aParte', new THREE.Float32BufferAttribute(parte, 1));
  geo.setAttribute('aTom', new THREE.Float32BufferAttribute(tom, 1));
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
// ventre e a bicada (rad); asa; mancha e onde ela fica (0 cabeça, 1 peito, 2 ombro)
attribute vec4 aCorA;
attribute vec3 aCorB;
attribute vec4 aCorC;
bool microMostra() {
  float d = aPose.x;
  if (d < 0.5) return aParte < 0.5;
  if (d < 1.5) return aParte > 0.5 && aParte < 4.5;
  return aParte > 4.5;
}
vec3 microGira(vec3 v, float ang, int eixo) {
  float c = cos(ang), s = sin(ang);
  if (eixo == 0) return vec3(v.x, v.y * c + v.z * s, -v.y * s + v.z * c);
  if (eixo == 1) return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  return vec3(v.x * c + v.y * s, -v.x * s + v.y * c, v.z);
}
vec3 microCor(vec3 dorso) {
  float t = aTom, onde = aCorC.w;
  if (t < 0.5) return dorso;
  if (t < 1.5) return aCorA.rgb;
  if (t < 2.5) return aCorB;
  if (t < 3.5) return onde > 1.5 ? aCorC.rgb : aCorB;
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
if (aParte > 2.5 && aParte < 4.5) {
  // Asa: aberta (girando no eixo do ombro, a batida) ou fechada no flanco.
  float lado = aParte < 3.5 ? 1.0 : -1.0;
  vec3 eixo = vec3(0.0, ${f(ASA_Y)}, ${f(ASA_Z)} * lado);
  vec3 aberta = eixo + microGira(position - eixo, aPose.z * lado, 0);
  microP = mix(aFechado, aberta, aPose.y);
  objectNormal = normalize(mix(vec3(0.0, 0.2, lado), microGira(objectNormal, aPose.z * lado, 0), aPose.y));
} else if (aParte > 1.5 && aParte < 2.5) {
  // Cabeça: bica (abaixa no pescoço) e vira.
  vec3 pv = vec3(${f(PESCOCO[0])}, ${f(PESCOCO[1])}, 0.0);
  microP = pv + microGira(microGira(position - pv, aCorA.w, 2), aPose.w, 1);
  objectNormal = microGira(microGira(objectNormal, aCorA.w, 2), aPose.w, 1);
} else if (aParte > 5.5) {
  // Pernas do sapo: esticam no pulo.
  microP = mix(position, aFechado, aPose.y);
}
if (!microMostra()) microP = vec3(0.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = microP;`);
  };
  mat.customProgramCacheKey = () => 'microfauna-formas-r18b';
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
/** O sapo: rã verde com o dorso claro (duas variações). */
const SAPOS = [
  { dorso: 0x4e6b22, ventre: 0xe6dfb0, mancha: 0x8cc034, tam: 0.11 },
  { dorso: 0x3f6a2e, ventre: 0xdcd8a8, mancha: 0xb0c83a, tam: 0.1 },
] as const;

/**
 * R18b: a pose do pássaro no instante `t`: asa aberta (0–1), batida (rad),
 * cabeça virada (rad) e bicada (rad). Subindo na fuga bate as asas; descendo,
 * plana com batidas curtas; pousado, as asas fecham, a cabeça vira de tempos
 * em tempos e, no chão, bica.
 */
export function poseDoPassaro(t: number, fase: number, fugindo: boolean, voo: number, noChao: boolean): { asa: number; batida: number; cabeca: number; bica: number } {
  const abre = fugindo ? 1 : Math.min(1, Math.max(0, voo / 0.25));
  let batida = 0;
  if (abre > 0) {
    const bate = fugindo || ((t * 0.8 + fase) % 1) < 0.35;
    batida = bate ? 0.15 + 0.75 * Math.sin(t * Math.PI * 2 * 8 + fase * 6) : 0.12 + 0.04 * Math.sin(t * 3);
  }
  // Cabeça: vira rápido para um lado novo a cada ~1,6 s.
  const s = t / 1.6 + fase * 7, k = Math.floor(s), u = s - k;
  const alvo = (i: number): number => 0.9 * Math.sin(i * 2.39 + fase * 11);
  const w = Math.min(1, u / 0.15);
  const cabeca = abre > 0.5 ? 0 : alvo(k - 1) + (alvo(k) - alvo(k - 1)) * w * w * (3 - 2 * w);
  // Bicada: duas bicadas a cada 2,5–4 s, só no chão e pousado.
  let bica = 0;
  if (noChao && abre < 0.05) {
    const P = 2.5 + 1.5 * fase, c = (((t + fase * 13) % P) + P) % P;
    if (c < 0.5) bica = 0.95 * Math.abs(Math.sin((c / 0.5) * Math.PI * 2));
  }
  return { asa: abre, batida, cabeca, bica };
}

// ---------------------------------------------------------------------------

function criarMalhaAgua(): { malha: THREE.InstancedMesh; dados: THREE.InstancedBufferAttribute; tempo: { value: number } } {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const dados = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AGUA * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aDado', dados);
  const tempo = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'microfauna-agua',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    uniforms: { uLuz: { value: luzDaAgua() }, uTempo: tempo, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: `
      attribute vec4 aDado;
      varying vec2 vP;
      varying vec4 vDado;
      #include <fog_pars_vertex>
      void main() {
        vP = uv * 2.0 - 1.0;
        vDado = aDado;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uLuz;
      uniform float uTempo;
      varying vec2 vP;
      varying vec4 vDado;
      #include <fog_pars_fragment>
      void main() {
        // vP: x ao longo do corpo (+1 cabeça), y de lado; vDado: tipo, alfa, flanco, fase.
        float alfa;
        vec3 cor;
        float luz = max(max(uLuz.r, uLuz.g), uLuz.b);
        // B51b: a cauda ondula (mais rápido no arranque); a sombra ondula junto.
        float onda = vDado.x < 0.5 || vDado.x > 1.5
          ? 0.2 * sin(vP.x * 2.6 - uTempo * (7.0 + 9.0 * vDado.z) + vDado.w * 6.2832) * (0.6 - vP.x) * 0.5 : 0.0;
        vec2 q = vec2(vP.x, vP.y - onda);
        if (vDado.x > 1.5) {
          // Sombra no leito: o mesmo fuso, borrado.
          float d = length(vec2((q.x - 0.05) / 0.85, q.y / 0.62));
          alfa = (1.0 - smoothstep(0.35, 1.0, d)) * vDado.y;
          cor = vec3(0.02, 0.04, 0.04);
        } else {
          float corpo, rabo;
          if (vDado.x < 0.5) {
            // Peixe: fuso e cauda em leque.
            corpo = length(vec2((q.x - 0.12) / 0.68, q.y / 0.62));
            float t = -0.56 - q.x;
            rabo = (t > 0.0 && t < 0.44 && abs(q.y) < 0.25 + t * 1.6) ? 0.0 : 2.0;
          } else {
            // Lagostim: corpo comprido e as duas pinças à frente.
            corpo = length(vec2((q.x + 0.1) / 0.72, q.y / 0.5));
            rabo = min(length(vec2(q.x - 0.72, abs(q.y) - 0.5) / vec2(0.26, 0.3)), 2.0);
          }
          float d = min(corpo, rabo);
          alfa = (1.0 - smoothstep(0.8, 1.0, d)) * vDado.y;
          // Dorso escuro (oliva quase preto); o flanco claro corre pelo meio no arranque.
          cor = vec3(0.05, 0.06, 0.045);
          float flanco = vDado.z * (1.0 - smoothstep(0.0, 0.45, abs(q.y))) * step(corpo, 1.0);
          cor = mix(cor, vec3(0.85, 0.9, 0.92) * max(0.3, luz), flanco * 0.75);
          alfa = max(alfa, flanco * 0.6 * vDado.y);
        }
        if (alfa < 0.01) discard;
        gl_FragColor = vec4(cor, alfa);
        #include <fog_fragment>
        // B51b: só metade da névoa (na câmera ortográfica ela é um véu igual em tudo e apagava o dorso escuro).
        gl_FragColor.rgb = mix(gl_FragColor.rgb, cor, 0.5);
      }`,
  });
  const malha = new THREE.InstancedMesh(geo, mat, MAX_AGUA);
  malha.name = 'microfauna-agua';
  malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  malha.frustumCulled = false;
  malha.castShadow = false;
  malha.receiveShadow = false;
  malha.renderOrder = ORDEM_AGUA_MICRO;
  malha.count = 0;
  return { malha, dados, tempo };
}

export function criarMicrofaunaView(scene: THREE.Scene, semente: number): MicrofaunaView {
  const sim = new Microfauna(semente);
  const D = DEFS_MICRO.desenho;

  const geoFormas = geometriaDasFormas();
  const instPose = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const instCorA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const instCorB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const instCorC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geoFormas.setAttribute('aPose', instPose);
  geoFormas.setAttribute('aCorA', instCorA);
  geoFormas.setAttribute('aCorB', instCorB);
  geoFormas.setAttribute('aCorC', instCorC);
  const formas = new THREE.InstancedMesh(geoFormas, materialDasFormas(), MAX);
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
  const pontos = new THREE.Points(geoPontos, new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: true }));
  pontos.name = 'microfauna-pontos';
  pontos.frustumCulled = false;

  const disco = new THREE.CircleGeometry(0.15, 8);
  disco.rotateX(-Math.PI / 2);
  const buracos = new THREE.InstancedMesh(disco, new THREE.MeshBasicMaterial({ color: 0x1a140f }), MAX_BURACOS);
  buracos.name = 'microfauna-buracos';
  buracos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  buracos.frustumCulled = false;
  buracos.count = 0;
  const { malha: aguaMicro, dados: dadosAgua, tempo: tempoAgua } = criarMalhaAgua();
  scene.add(formas, pontos, buracos, aguaMicro);
  /** B51b: as ondas na água (fuga, mergulho, arranque, pulinho), no relógio desta vista. */
  const ondasAgua: Array<{ x: number; z: number; t: number; forca: number }> = [];
  const estadoAntes = new Map<string, string>();
  /** B51b: o arranque do peixe e o pulinho do sapo do quadro anterior (a onda nasce no começo). */
  const cicloAntes = new Map<string, boolean>();
  /** R18: a altura desenhada do pássaro (sobe da copa e desce no pouso sem saltar). */
  const alturaPassaro = new Map<string, number>();
  /** R18b: a espécie de cada pássaro (pelo bioma da casa, uma vez). */
  const especieAve = new Map<string, Ave>();
  let alturaCam = ALTURA_CAMERA_MAX;

  const cores = new Map<EspecieMicro, THREE.Color>();
  for (const e of Object.keys(FORMA) as EspecieMicro[]) cores.set(e, new THREE.Color(FORMA[e].cor));
  const cor = new THREE.Color();
  const o = new THREE.Object3D();
  /** A altura do chão de cada bicho (só reconsulta quando ele anda). */
  const alturas = new Map<string, { x: number; z: number; y: number }>();
  const alturaDe = (b: Bicho, x: number, z: number, m: MundoMicroView): number => {
    const a = alturas.get(b.id);
    if (a && Math.abs(a.x - x) < 0.05 && Math.abs(a.z - z) < 0.05) return a.y;
    const y = m.altura(x, z);
    alturas.set(b.id, { x, z, y });
    return y;
  };
  let tempo = 0;
  let ultimos = { formas: 0, passaros: 0, sapos: 0, pontos: 0, buracos: 0, agua: 0, ondas: 0 };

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
  /** O começo de um ciclo (arranque, pulinho): verdadeiro só no primeiro quadro dele. */
  const comecou = (id: string, dentro: boolean): boolean => {
    const antes = cicloAntes.get(id) ?? true;
    cicloAntes.set(id, dentro);
    return dentro && !antes;
  };

  return {
    sim,
    quadro(dt, j, ctx, m, pouso, extra) {
      tempo += dt;
      tempoAgua.value = tempo;
      const comidos = sim.passo(dt, j, ctx, m, pouso, extra);
      for (const c of comidos) alturas.delete(c.id);
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, np = 0, nb = 0, na = 0, nAves = 0, nSapos = 0;
      /** Uma instância das formas (desenho, pose e cores); `escala` uniforme ou por eixo. */
      const forma = (x: number, y: number, z: number, rumo: number, sx: number, sy: number, sz: number): number => {
        o.position.set(x, y, z);
        o.rotation.set(0, -rumo, 0);
        o.scale.set(sx, sy, sz);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        return nf++;
      };
      for (const b of sim.bichos.values()) {
        const f = FORMA[b.esp];
        const corEsp = cores.get(b.esp)!;
        // B51b: a onda na água na mudança de estado (fuga do peixe e do lagostim; o sapo que mergulha).
        const antes = estadoAntes.get(b.id);
        if (antes !== b.estado) {
          estadoAntes.set(b.id, b.estado);
          const naAgua = b.esp === 'peixe' || b.esp === 'lagostim';
          if (antes && naAgua && b.estado === 'fugindo') onda(b.x, b.z, ONDA_MICRO.fuga);
          if (antes && b.esp === 'sapo' && b.estado === 'escondido' && m.prof(b.x, b.z) > 0.03) onda(b.x, b.z, ONDA_MICRO.mergulho);
        }
        if (b.buraco && nb < MAX_BURACOS) {
          o.position.set(b.refX, alturaDe({ ...b, id: b.id + ':b' }, b.refX, b.refZ, m) + 0.012, b.refZ);
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1);
          o.updateMatrix();
          buracos.setMatrixAt(nb++, o.matrix);
        }
        if (b.estado === 'escondido') continue;
        const t = tempo + b.fase * 10;
        const chao = alturaDe(b, b.x, b.z, m);
        const dist = Math.hypot(b.x - j.x, b.z - j.z);
        const longe = dist > D.perto_m;
        if (b.esp === 'insetos') {
          // R18: a nuvem levada pelo vento se desfaz — abre e se estica pelo caminho — e se junta de novo.
          const disp = b.der?.disp ?? 0, ox = b.der?.ox ?? 0, oz = b.der?.oz ?? 0;
          for (let k = 0; k < PONTOS_NUVEM && np < MAX_PONTOS; k++) {
            const a = t * (1.3 + k * 0.17) + k * 0.9;
            const r = (0.25 + 0.12 * Math.sin(t * 0.7 + k)) * (1 + NUVEM_ABRE * disp);
            const atras = 0.7 * disp * (k / (PONTOS_NUVEM - 1));
            const yk = chao + f.alto + (0.25 + 0.5 * disp) * Math.sin(t * 1.9 + k * 1.3);
            ponto(np++, b.x - ox * atras + Math.cos(a) * r, yk, b.z - oz * atras + Math.sin(a) * r, corEsp);
          }
          continue;
        }
        if (b.esp === 'peixe' || b.esp === 'lagostim') {
          // B51: a silhueta escura logo abaixo da superfície (sempre forma, de perto ou de longe); B51b: a sombra no leito.
          if (na + 2 > MAX_AGUA) continue;
          const peixe = b.esp === 'peixe';
          let x = b.x, z = b.z, rumo: number, flanco = 0;
          if (b.estado === 'fugindo') {
            rumo = Math.atan2(b.refZ - b.z, b.refX - b.x);
            flanco = peixe ? 0.8 : 0;
          } else if (peixe) {
            // Nada em volta da casa; o arranque acelera a volta, acende o flanco e abre uma onda.
            const ar = arranqueDoPeixe(t, b.fase);
            const w = (Math.PI * 2) / AGUA_MICRO.voltaNado * (b.fase < 0.5 ? 1 : -1);
            const fase = w * t + b.fase * 6.28 + (ar.u >= 0 ? 2.2 * Math.sin(ar.u * Math.PI * 0.5) : ar.anel < Infinity ? 2.2 : 0);
            const rN = AGUA_MICRO.raioNado * (0.7 + 0.3 * Math.sin(t * 0.37 + b.fase * 9));
            x += Math.cos(fase) * rN;
            z += Math.sin(fase) * rN;
            rumo = fase + (w > 0 ? Math.PI / 2 : -Math.PI / 2) + 0.15 * Math.sin(t * 6 + b.fase * 20);
            if (ar.u >= 0) flanco = Math.sin(ar.u * Math.PI);
            if (comecou(b.id, ar.u >= 0) && dist < ONDA_MICRO.arranqueAte) onda(x, z, ONDA_MICRO.arranque);
          } else {
            // O lagostim anda devagar no leito, quase parado.
            x += Math.cos(t * 0.11 + b.fase * 6.28) * 0.12;
            z += Math.sin(t * 0.13 + b.fase * 6.28) * 0.12;
            rumo = b.fase * Math.PI * 2 + 0.4 * Math.sin(t * 0.2);
          }
          const real = AGUA_MICRO.peixeMin + AGUA_MICRO.peixeVar * b.fase;
          const L = peixe ? tamanhoDeLeitura(real, PISO_LEITURA.peixe, alturaCam) : AGUA_MICRO.lagostim[0];
          const W = peixe ? L * AGUA_MICRO.largura : AGUA_MICRO.lagostim[1];
          if (peixe) {
            const [sx, sz] = AGUA_MICRO.sombraDesloc, k = L / real;
            o.position.set(x + sx * k, chao - AGUA_MICRO.sombraFundo, z + sz * k);
            o.rotation.set(0, -rumo, 0);
            o.scale.set(L * 1.1, 1, W * 1.25);
            o.updateMatrix();
            aguaMicro.setMatrixAt(na, o.matrix);
            dadosAgua.setXYZW(na++, TIPO.sombra, AGUA_MICRO.alfaSombra, flanco, b.fase);
          }
          o.position.set(x, chao - AGUA_MICRO.fundo, z);
          o.rotation.set(0, -rumo, 0);
          o.scale.set(L, 1, W);
          o.updateMatrix();
          aguaMicro.setMatrixAt(na, o.matrix);
          dadosAgua.setXYZW(na++, peixe ? TIPO.peixe : TIPO.lagostim, peixe ? AGUA_MICRO.alfaPeixe : AGUA_MICRO.alfaLagostim, flanco, b.fase);
          continue;
        }
        let x = b.x, z = b.z, y = chao + f.alto + b.voo;
        if (b.esp === 'passaro') {
          // R18: no alto da copa (ou no chão), e a subida e a descida suaves (≤ 4 m/s).
          const alvo = (b.poleiroY ?? chao + f.alto) + b.voo;
          const yAntes = alturaPassaro.get(b.id);
          y = yAntes === undefined ? alvo : yAntes + Math.max(-4 * dt, Math.min(4 * dt, alvo - yAntes));
          alturaPassaro.set(b.id, y);
          if (nf >= MAX) continue;
          // R18b: o pássaro com forma, a qualquer distância.
          let ave = especieAve.get(b.id);
          if (!ave) {
            ave = aveDe(m.bioma(b.casaX, b.casaZ), b.fase);
            especieAve.set(b.id, ave);
          }
          const fugindo = b.estado === 'fugindo';
          const subindo = Math.abs(alvo - y) > 0.05;
          const p = poseDoPassaro(t, b.fase, fugindo || subindo, b.voo, b.poleiroY === null);
          if (p.asa > 0) y += 0.04 * Math.sin(t * Math.PI * 2 * 8 + b.fase * 6) * (fugindo ? 1 : 0.3);
          const rumo = fugindo ? Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x) : b.fase * Math.PI * 2 + 0.3 * Math.sin(t * 0.4);
          const s = tamanhoDeLeitura(ave.tam, PISO_LEITURA.passaro, alturaCam) / COMPRIMENTO_MALHA.passaro;
          const i = forma(x, y, z, rumo, s, s, s);
          rgb(formas.instanceColor as THREE.InstancedBufferAttribute, i, ave.dorso);
          rgb(instCorA, i, ave.ventre, p.bica);
          rgb(instCorB, i, ave.asa);
          rgb(instCorC, i, ave.mancha, MANCHA[ave.onde]);
          instPose.setXYZW(i, DESENHO.passaro, p.asa, p.batida, p.cabeca);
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
          const s = tamanhoDeLeitura(sp.tam, PISO_LEITURA.sapo, alturaCam) / COMPRIMENTO_MALHA.sapo;
          const i = forma(x, y, z, rumo, s, s, s);
          rgb(formas.instanceColor as THREE.InstancedBufferAttribute, i, sp.dorso);
          rgb(instCorA, i, sp.ventre, 0);
          rgb(instCorB, i, sp.dorso);
          rgb(instCorC, i, sp.mancha, MANCHA.cabeca);
          instPose.setXYZW(i, DESENHO.sapo, salto, 0, 0);
          nSapos++;
          continue;
        }
        // Movimento mínimo: a cigarra voa em volta, o rato pula ao fugir.
        if (b.esp === 'cigarra') {
          x += Math.cos(t * 0.8) * 0.6;
          z += Math.sin(t * 1.1) * 0.6;
          y += 0.3 * Math.sin(t * 2.3);
        } else if (b.estado === 'fugindo' && b.esp === 'rato') {
          y += Math.abs(Math.sin(t * 14)) * 0.12;
        }
        if (longe) {
          if (np < MAX_PONTOS) ponto(np++, x, y, z, corEsp);
          continue;
        }
        if (nf >= MAX) continue;
        const rumo = b.estado === 'fugindo' ? Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x) : b.fase * Math.PI * 2 + 0.3 * Math.sin(t * 0.4);
        const i = forma(x, y, z, rumo, f.e[0], f.e[1], f.e[2]);
        formas.setColorAt(i, corEsp);
        instPose.setXYZW(i, DESENHO.ico, 0, 0, 0);
      }
      formas.count = nf;
      formas.visible = nf > 0;
      formas.instanceMatrix.needsUpdate = true;
      if (formas.instanceColor) formas.instanceColor.needsUpdate = true;
      instPose.needsUpdate = true;
      instCorA.needsUpdate = true;
      instCorB.needsUpdate = true;
      instCorC.needsUpdate = true;
      buracos.count = nb;
      buracos.visible = nb > 0;
      buracos.instanceMatrix.needsUpdate = true;
      geoPontos.setDrawRange(0, np);
      pontos.visible = np > 0;
      (geoPontos.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geoPontos.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      aguaMicro.count = na;
      aguaMicro.visible = na > 0;
      aguaMicro.instanceMatrix.needsUpdate = true;
      dadosAgua.needsUpdate = true;
      if (estadoAntes.size > MAX * 4) {
        for (const id of estadoAntes.keys()) if (!sim.bichos.has(id)) estadoAntes.delete(id);
      }
      if (cicloAntes.size > MAX * 4) {
        for (const id of cicloAntes.keys()) if (!sim.bichos.has(id)) cicloAntes.delete(id);
      }
      if (alturaPassaro.size > MAX * 2) {
        for (const id of alturaPassaro.keys()) if (!sim.bichos.has(id)) alturaPassaro.delete(id);
      }
      if (especieAve.size > MAX * 4) {
        for (const id of especieAve.keys()) if (!sim.bichos.has(id)) especieAve.delete(id);
      }
      while (ondasAgua.length && tempo - ondasAgua[0].t >= VIDA_EPICENTRO) ondasAgua.shift();
      ultimos = { formas: nf, passaros: nAves, sapos: nSapos, pontos: np, buracos: nb, agua: na, ondas: ondasAgua.length };
      return comidos;
    },
    alvoDoBote(de, dir, alcance, ctx) {
      // O voo do bote dura ~0,5 s (`acoes.json`, fases do pulo): mira onde o bicho vai estar.
      return sim.alvoDoBote(de, dir, alcance, 0.5, ctx);
    },
    chamar(x, z, m) {
      return sim.chamar(x, z, m);
    },
    leitura(alturaCamera) {
      alturaCam = alturaCamera;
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
    estado() {
      return {
        ...sim.estado(),
        desenho: { ...ultimos, alturaCamera: +alturaCam.toFixed(2), triangulosPorForma: geoFormas.getAttribute('position').count / 3 },
      };
    },
  };
}
