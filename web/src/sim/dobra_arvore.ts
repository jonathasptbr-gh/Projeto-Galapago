/**
 * DOBRA DA ÁRVORE NO VENTO (B50, operador, 2026-12-17) — LÓGICA PURA.
 *
 * "O tronco é rígido conforme a espessura. A árvore não se desloca de lado:
 * ela se inclina como uma parábola. Quanto mais alto o ponto e mais longe a
 * ponta do galho, mais longe ele vai." Antes, o tronco curvava só até 2,5 u
 * (`pesoNoTronco`) e a copa inteira transladava de pé por cima: lia-se como
 * uma peça deslizando de lado.
 *
 * Agora tronco, copa, frutos e o pé das cortinas do salgueiro usam a MESMA
 * conta, em duas partes:
 *
 * 1. **Por árvore** (`dobraDaArvore`, GLSL `dobraDaArvore`): só da base da
 *    instância, da escala e do tempo — o vento forte com a rajada NO LUGAR da
 *    árvore (a banda que passa, não a do animal: as árvores entram uma depois
 *    da outra), as ondas, a brisa e o sopro do bote (com a mola do B41). Dá um
 *    deslocamento no mundo à altura `DOBRA_ALTURA` e o par em quadratura da
 *    vibração das pontas. É o termo que a proposta nº 1 do AC14 levaria para
 *    um atributo de instância (calculado uma vez por árvore): no vértice, ele
 *    é a única coisa que depende do vento.
 * 2. **Por vértice** (`dobraNoPonto`, GLSL `dobraNoVertice`): só pesos —
 *    `(h / DOBRA_ALTURA)²` da altura acima da base (base parada, topo mais
 *    longe), a vibração das pontas pela distância ao eixo (o miolo e o tronco
 *    não vibram) com a fase atrasada para fora, a descida do arco (o ponto
 *    não estica: desce `⅔ · x² / h`, o comprimento da parábola) e o teto.
 *
 * **Rigidez:** a amplitude cai com o quadrado da espessura relativa do tronco
 * (largura ÷ altura da instância, `rigidezDaArvore`): a muda esguia dobra
 * mais, a anciã grossa quase não sai do lugar.
 *
 * **Rajada macia:** a força entra por `smoothstep` (sem quina no limiar), a
 * banda da rajada é gaussiana no tempo e chega à árvore um pouco depois da
 * grama (`DOBRA_RAJADA_ATRASO`).
 *
 * **B50c (TG1, operador 2026-12-17):** o termo por árvore saiu do vértice
 * (o AC14 nº 1): é o campo `sim/vento_arvores`, calculado na CPU uma vez por
 * célula de 2 u, com o ACÚMULO de energia (o empurrão carrega devagar, a
 * volta é elástica e mais rápida) e as folhas numa camada leve à parte. O
 * vértice lê dois texels (`campoArvores`) e aplica só os pesos. Também:
 * - a rigidez cresce com o CUBO da esbeltez (`DOBRA_RIGIDEZ` mais larga): o
 *   tronco grosso quase não dobra; as folhas só sentem a raiz dela;
 * - o peso da altura é a parábola até `DOBRA_ALTURA` e daí a RETA tangente
 *   (`pesoDaDobra`): o alto da árvore alta segue inclinado com o corpo. Antes
 *   o (h/5)² da árvore alta batia no teto de 1,2 u do vértice: a copa parava
 *   e o corpo seguia curvando ("arco e flecha"). O teto agora é macio e por
 *   árvore (`CAMPO_TETO_TRONCO`), e o do vértice só sobra como folga.
 */

import { RAJADAS_MAX } from './vento_porte';
import type { AmostraCampo } from './vento_arvores';
import { alturaDoSopro, forcaDoSoproNaAltura, glslAlturaDoSopro, glslForcaDoSoproNaAltura } from './sopro';

/** A altura (u do mundo acima da base) em que o peso da dobra vale 1. */
export const DOBRA_ALTURA = 5;
/** A faixa da força (fundo + rajada no lugar) em que o vento forte entra, e o teto dele. */
export const DOBRA_FORCA: readonly [number, number] = [0.35, 1.55];
export const DOBRA_FORCA_TETO = 0.85;
/** Quanto a árvore "ouve" a rajada atrás dela (u no rumo do vento): chega depois da grama. */
export const DOBRA_RAJADA_ATRASO = 1.5;
/** Teto do deslocamento de um ponto (u do mundo). */
export const DOBRA_TETO = 1.2;
/** Esbeltez de referência (altura ÷ largura da instância), o expoente (B50c: cubo) e a faixa da rigidez. */
export const DOBRA_ESBELTEZ_REF = 1;
export const DOBRA_RIGIDEZ_EXPOENTE = 3;
export const DOBRA_RIGIDEZ: readonly [number, number] = [0.3, 1.25];
/** Vibração das pontas: amplitude (u) na calma, ganho pelo vento, ritmo (rad/s), raio (u) e atraso (rad) até a ponta. */
export const PONTA_CALMA = 0.035;
export const PONTA_GANHO = 0.07;
export const PONTA_RITMO = 1.7;
export const PONTA_RAIO = 2.5;
export const PONTA_ATRASO = 0.55;
/** A vibração das pontas tem um tanto de través (fração), que fecha a elipse. */
export const PONTA_TRAVES = 0.4;
/** A força de fundo em que a calma já está cheia (a brisa cheia do V2b). */
export const PONTA_FUNDO_CHEIO = 0.2;

/**
 * B50b: a banda de rajada nova não entra de uma vez na árvore. A rajada da
 * árvore sai de vagas próprias (`uRajadasArvore`, as mesmas bandas com a
 * entrada esticada para pelo menos `DOBRA_RAJADA_ENTRADA` u de percurso):
 * a volta de hoje é o rabo da gaussiana passando (largura 8,5 u a 3,2 u/s:
 * do pico a ~5 % em ~14,7 u, ~4,6 s), então a entrada sobe no mesmo tanto.
 * Antes, a RAJADA FORTE AGORA (entrada 3 u, ~0,9 s) e as bandas da série
 * (6 u, ~1,9 s) nasciam já empurrando as árvores perto da linha de partida.
 * A grama, a flora baixa e a microfauna seguem com as vagas de antes.
 */
export const DOBRA_RAJADA_ENTRADA = 15;
/** As vagas de rajada das árvores (`RAJADAS_MAX` × 4, como `uRajadas`); o `main` enche, o campo (`sim/vento_arvores`) lê. */
export const UNIFORME_RAJADAS_ARVORE = { value: new Float32Array(RAJADAS_MAX * 4) };

/**
 * B50b: o peso das PONTAS (0..1) de um ponto a `h` u acima da base e a `r` u
 * do eixo: 0 no pé, cresce para cima e para fora — o miolo da copa ~0,6, a
 * ponta do galho 1. B50c: é o peso da camada das FOLHAS do campo (leve e
 * rápida, sai antes do tronco) por cima da dobra do tronco.
 */
export function pontaDaDobra(h: number, r: number): number {
  const s = Math.max(0, Number.isFinite(h) ? h : 0) / DOBRA_ALTURA;
  const rr = Math.min(1, Math.max(0, Number.isFinite(r) ? r : 0) / PONTA_RAIO);
  return clamp(0.5 * s + 0.6 * rr, 0, 1);
}

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * O peso da dobra na altura `h` (u acima da base): 0 no pé, 1 em
 * `DOBRA_ALTURA`, parábola até lá e daí a reta tangente (`2s − 1`, B50c): o
 * alto da árvore alta segue o corpo, inclinado, sem o arco crescer sem fim.
 */
export function pesoDaDobra(h: number): number {
  const s = Math.max(0, Number.isFinite(h) ? h : 0) / DOBRA_ALTURA;
  return s <= 1 ? s * s : 2 * s - 1;
}

/** A rigidez como fator de amplitude: `(esbeltez / ref)³` (B50c), na faixa. `sx`, `sy`: largura e altura da instância. */
export function rigidezDaArvore(sx: number, sy: number): number {
  if (!(sx > 0) || !(sy > 0)) return 1;
  const e = sy / sx / DOBRA_ESBELTEZ_REF;
  return clamp(e ** DOBRA_RIGIDEZ_EXPOENTE, DOBRA_RIGIDEZ[0], DOBRA_RIGIDEZ[1]);
}

/** B50c: as folhas sentem só a raiz da rigidez do tronco (a árvore grossa ainda mexe as folhas). */
export function rigidezDasFolhas(rigidez: number): number {
  return Math.sqrt(Math.max(0, rigidez));
}

/** O vento forte da árvore (0..teto) pela força no lugar dela: entra e sai sem quina. */
export function forteDaArvore(forca: number): number {
  return smoothstep(DOBRA_FORCA[0], DOBRA_FORCA[1], Number.isFinite(forca) ? forca : 0) * DOBRA_FORCA_TETO;
}

/** O termo POR ÁRVORE: deslocamento (u do mundo, à `DOBRA_ALTURA`) e o par em quadratura das pontas (u). */
export interface DobraDaArvore {
  dx: number;
  dz: number;
  s: number;
  c: number;
  /** B50c: a camada das folhas (u do mundo, à `DOBRA_ALTURA`): × `pontaDaDobra` no ponto. */
  ax?: number;
  az?: number;
  /** B50d: o sopro do pulo e do bote (tronco e folhas, com a rigidez), dobrado pela altura efetiva. */
  stx?: number;
  stz?: number;
  sfx?: number;
  sfz?: number;
}

/**
 * B50c: o termo da árvore com base em (x, z) a partir da amostra do campo
 * (`CampoVentoArvores.amostra`) — o que o `dobraDaArvoreK` do shader faz com
 * os dois texels: a rigidez no tronco, a raiz dela nas folhas e na
 * vibração, e a fase das pontas pela base.
 */
export function dobraDaArvore(a: AmostraCampo, rigidez: number, tempo: number, x: number, z: number): DobraDaArvore {
  const kf = rigidezDasFolhas(rigidez);
  const amp = a.pontas * kf;
  const fase = tempo * PONTA_RITMO + x * 0.5 + z * 0.4;
  return {
    dx: a.tronco.x * rigidez,
    dz: a.tronco.z * rigidez,
    s: amp * Math.sin(fase),
    c: amp * Math.cos(fase),
    ax: a.folhas.x * kf,
    az: a.folhas.z * kf,
    stx: (a.sopro?.tronco.x ?? 0) * rigidez,
    stz: (a.sopro?.tronco.z ?? 0) * rigidez,
    sfx: (a.sopro?.folhas.x ?? 0) * kf,
    sfz: (a.sopro?.folhas.z ?? 0) * kf,
  };
}

/**
 * O deslocamento (u do mundo) de um ponto a `h` acima da base e a `r` do
 * eixo do tronco, com o termo da árvore `a` e o rumo do vento `dir`. `y` é a
 * descida do arco (≤ 0). O mesmo que `dobraNoVertice` faz no espaço local.
 */
export function dobraNoPonto(
  a: DobraDaArvore, h: number, r: number, dir: { x: number; z: number },
): { x: number; y: number; z: number } {
  const hh = Math.max(0, h);
  const s = hh / DOBRA_ALTURA;
  const w = pesoDaDobra(hh);
  const rr = Math.min(1, Math.max(0, r) / PONTA_RAIO);
  const wp = rr * rr * Math.min(s, 1.5);
  const l = Math.min(1.2, PONTA_ATRASO * (rr + s));
  const co = 1 - 0.5 * l * l;
  const si = l - (l * l * l) / 6;
  // sen(φ − λ) e cos(φ − λ) a partir do par da árvore.
  const ao = (a.s * co - a.c * si) * wp;
  const tr = PONTA_TRAVES * (a.c * co + a.s * si) * wp;
  const pk = pontaDaDobra(hh, r);
  // B50c: as folhas não crescem com a altura acima da dobra (são o galho, não o tronco).
  const wf = pk * Math.min(w, 1);
  // B50d: o sopro nasce perto do chão — a dobra dele usa a altura efetiva, e as folhas a força na altura.
  const ws = pesoDaDobra(alturaDoSopro(hh));
  const wsf = pk * Math.min(ws, 1) * forcaDoSoproNaAltura(hh);
  let x = a.dx * w + (a.ax ?? 0) * wf + (a.stx ?? 0) * ws + (a.sfx ?? 0) * wsf + dir.x * ao - dir.z * tr;
  let z = a.dz * w + (a.az ?? 0) * wf + (a.stz ?? 0) * ws + (a.sfz ?? 0) * wsf + dir.z * ao + dir.x * tr;
  const d = Math.hypot(x, z);
  if (d > DOBRA_TETO) {
    x *= DOBRA_TETO / d;
    z *= DOBRA_TETO / d;
  }
  const d2 = x * x + z * z;
  return { x, y: -(2 / 3) * d2 / Math.max(hh, 0.5), z };
}

const f4 = (n: number): string => n.toFixed(4);

/**
 * GLSL (depois do `GLSL_CAMPO_ARVORES` de `sim/vento_arvores`, que traz
 * `campoArvores`; precisa de `uVentoDir` e `uVentoTime`):
 * - `vec4 dobraDaArvoreK(vec3 baseMundo, float rigidez)` e
 *   `dobraDaArvore(baseMundo, rot)` (a rigidez pela escala da instância): o
 *   termo por árvore (xy: deslocamento no mundo à `DOBRA_ALTURA`, já com a
 *   rigidez; zw: o par das pontas). B50c (AC14 nº 1): LÊ o campo (dois
 *   texels), calculado na CPU uma vez por célula; o vento não é mais
 *   calculado no vértice.
 * - `vec3 dobraNoMundo(float h, float r, vec4 arv)`: o `dobraNoPonto` (u do
 *   mundo), para quem está no mundo (os frutos).
 * - `vec3 dobraNoVertice(vec3 p, float altura, vec4 arv, mat3 rot)`: o mesmo
 *   no espaço LOCAL (antes da matriz da instância) de um vértice `p` da malha
 *   cuja altura (na malha) é `altura` (o pé das cortinas do salgueiro troca a
 *   altura pela do galho de onde elas pendem).
 */
export const GLSL_DOBRA_ARVORE = `
// B50c: a camada das folhas (mundo, com a raiz da rigidez) e o vento da
// cortina do salgueiro, da mesma leitura do campo; o dobraDaArvoreK enche.
vec2 dobraAvanco;
float dobraCortina;
// B50d: o sopro do pulo e do bote (xy tronco com a rigidez, zw folhas com a raiz dela).
vec4 dobraSopro;
vec2 dobraRumo() {
  return length(uVentoDir) > 1e-4 ? normalize(uVentoDir) : vec2(0.0);
}
vec4 dobraDaArvoreK(vec3 dBase, float dK) {
  vec4 dA;
  vec4 dB;
  campoArvores(dBase.xz, dA, dB);
  float dKf = sqrt(max(dK, 0.0));
  float dAmp = dB.y * dKf;
  float dFase = uVentoTime * ${f4(PONTA_RITMO)} + dBase.x * 0.5 + dBase.z * 0.4;
  dobraAvanco = dA.zw * dKf;
  dobraCortina = dB.x;
  dobraSopro = vec4(campoSopro.xy * dK, campoSopro.zw * dKf);
  return vec4(dA.xy * dK, dAmp * sin(dFase), dAmp * cos(dFase));
}
vec4 dobraDaArvore(vec3 dBase, mat3 dRot) {
  float dE = length(dRot[1]) / max(length(dRot[0]), 1e-4) / ${f4(DOBRA_ESBELTEZ_REF)};
  return dobraDaArvoreK(dBase, clamp(pow(max(dE, 0.0), ${f4(DOBRA_RIGIDEZ_EXPOENTE)}), ${f4(DOBRA_RIGIDEZ[0])}, ${f4(DOBRA_RIGIDEZ[1])}));
}
vec3 dobraNoMundo(float dH, float dRaio, vec4 dArv) {
  vec2 dDir = dobraRumo();
  float dHh = max(dH, 0.0);
  float dS = dHh / ${f4(DOBRA_ALTURA)};
  float dR = min(1.0, max(dRaio, 0.0) / ${f4(PONTA_RAIO)});
  float dWp = dR * dR * min(dS, 1.5);
  float dL = min(1.2, ${f4(PONTA_ATRASO)} * (dR + dS));
  float dCo = 1.0 - 0.5 * dL * dL;
  float dSi = dL - dL * dL * dL / 6.0;
  float dAo = (dArv.z * dCo - dArv.w * dSi) * dWp;
  float dTr = ${f4(PONTA_TRAVES)} * (dArv.w * dCo + dArv.z * dSi) * dWp;
  float dPk = clamp(0.5 * dS + 0.6 * dR, 0.0, 1.0);
  float dW = dS <= 1.0 ? dS * dS : 2.0 * dS - 1.0;
  vec2 dD = dArv.xy * dW + dobraAvanco * (dPk * min(dW, 1.0)) + dDir * dAo + vec2(-dDir.y, dDir.x) * dTr;
  // B50d: o sopro nasce perto do chão: dobra pela altura efetiva; as folhas, pela força na altura.
  if (dobraSopro != vec4(0.0)) {
    float dSs = ${glslAlturaDoSopro('dHh')} / ${f4(DOBRA_ALTURA)};
    float dWs = dSs <= 1.0 ? dSs * dSs : 2.0 * dSs - 1.0;
    dD += dobraSopro.xy * dWs + dobraSopro.zw * (dPk * min(dWs, 1.0) * ${glslForcaDoSoproNaAltura('dHh')});
  }
  float dM = length(dD);
  if (dM > ${f4(DOBRA_TETO)}) { dD *= ${f4(DOBRA_TETO)} / dM; dM = ${f4(DOBRA_TETO)}; }
  return vec3(dD.x, -0.6667 * dM * dM / max(dHh, 0.5), dD.y);
}
vec3 dobraNoVertice(vec3 dP, float dAltura, vec4 dArv, mat3 dRot) {
  float dSx2 = max(dot(dRot[0], dRot[0]), 1e-8);
  float dSy = max(length(dRot[1]), 1e-4);
  vec3 dW = dobraNoMundo(dAltura * dSy, length(dP.xz) * length(dRot[0]), dArv);
  vec3 dM = vec3(dW.x, 0.0, dW.z);
  return vec3(dot(dRot[0], dM) / dSx2, dW.y / dSy, dot(dRot[2], dM) / dSx2);
}
`;
