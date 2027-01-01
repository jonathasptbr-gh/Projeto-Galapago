/**
 * DOBRA DA ÁRVORE NO VENTO (B50, operador, 2026-12-17) — LÓGICA PURA.
 *
 * "O tronco é rígido conforme a espessura. A árvore não se desloca de lado:
 * ela se inclina como uma parábola. Quanto mais alto o ponto e mais longe a
 * ponta do galho, mais longe ele vai." Antes, o tronco curvava só até 2,5 u
 * e a copa inteira transladava de pé por cima: lia-se como
 * uma peça deslizando de lado.
 *
 * Agora tronco, copa, frutos e o pé das cortinas do salgueiro usam a MESMA
 * conta, em duas partes:
 *
 * 1. **Por árvore** (GLSL `dobraDaArvore`): só da base da
 *    instância, da escala e do tempo — o vento forte com a rajada NO LUGAR da
 *    árvore (a banda que passa, não a do animal: as árvores entram uma depois
 *    da outra), as ondas, a brisa e o sopro do bote (com a mola do B41). Dá um
 *    deslocamento no mundo à altura `DOBRA_ALTURA` e o par em quadratura da
 *    vibração das pontas. É o termo que a proposta nº 1 do AC14 levaria para
 *    um atributo de instância (calculado uma vez por árvore): no vértice, ele
 *    é a única coisa que depende do vento.
 * 2. **Por vértice** (GLSL `dobraNoVertice`): só pesos —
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
 * vértice lê dois texels (`campoArvores`; mais, onde há sopro ou batida) e aplica só os pesos. Também:
 * - a rigidez cresce com o CUBO da esbeltez (`DOBRA_RIGIDEZ` mais larga): o
 *   tronco grosso quase não dobra; as folhas só sentem a raiz dela;
 * - o peso da altura é a parábola até `DOBRA_ALTURA` e daí a RETA tangente
 *   (`2s − 1`): o alto da árvore alta segue inclinado com o corpo. Antes
 *   o (h/5)² da árvore alta batia no teto de 1,2 u do vértice: a copa parava
 *   e o corpo seguia curvando ("arco e flecha"). O teto agora é macio e por
 *   árvore (`CAMPO_TETO_TRONCO`), e o do vértice só sobra como folga.
 */

import { clamp, smoothstep } from './rng';
import { RAJADAS_MAX } from './vento_porte';
import { glslAlturaDoSopro, glslForcaDoSoproNaAltura } from './sopro';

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
 * árvore sai de vagas próprias (`UNIFORME_RAJADAS_ARVORE`, as mesmas bandas com a
 * entrada esticada para pelo menos `DOBRA_RAJADA_ENTRADA` u de percurso):
 * a volta de hoje é o rabo da gaussiana passando (largura 8,5 u a 3,2 u/s:
 * do pico a ~5 % em ~14,7 u, ~4,6 s), então a entrada sobe no mesmo tanto.
 * Antes, a RAJADA FORTE AGORA (entrada 3 u, ~0,9 s) e as bandas da série
 * (6 u, ~1,9 s) nasciam já empurrando as árvores perto da linha de partida.
 * A grama, a flora baixa e a microfauna seguem com as vagas de antes.
 */
export const DOBRA_RAJADA_ENTRADA = 15;
/** As vagas de rajada das árvores (`RAJADAS_MAX` × 4, como `uRajadas`); o vento enche (`vento_view`), o campo (`sim/vento_arvores`) lê. */
export const UNIFORME_RAJADAS_ARVORE = { value: new Float32Array(RAJADAS_MAX * 4) };

/** A rigidez como fator de amplitude: `(esbeltez / ref)³` (B50c), na faixa. `sx`, `sy`: largura e altura da instância. */
export function rigidezDaArvore(sx: number, sy: number): number {
  if (!(sx > 0) || !(sy > 0)) return 1;
  const e = sy / sx / DOBRA_ESBELTEZ_REF;
  return clamp(e ** DOBRA_RIGIDEZ_EXPOENTE, DOBRA_RIGIDEZ[0], DOBRA_RIGIDEZ[1]);
}

/** O vento forte da árvore (0..teto) pela força no lugar dela: entra e sai sem quina. */
export function forteDaArvore(forca: number): number {
  return smoothstep(DOBRA_FORCA[0], DOBRA_FORCA[1], Number.isFinite(forca) ? forca : 0) * DOBRA_FORCA_TETO;
}

/** As linhas da dobra na casca e na copa em pé (`world.ts`): a árvore deitada as troca pela dela (`copa_caida_view`). */
export const GLSL_DOBRA_DA_CASCA = 'vec4 dobraArv = dobraDaArvore(baseArvoreMundo, rotBase);\n        transformed += dobraNoVertice(position, position.y, dobraArv, rotBase);';
export const GLSL_DOBRA_DA_COPA = 'vec4 dobraArv = dobraDaArvore(baseCopaMundo, rotCopa);\n         vec3 dobraCopa = dobraNoVertice(position, alturaDobra, dobraArv, rotCopa);';

const f4 = (n: number): string => n.toFixed(4);

/**
 * GLSL (depois do `GLSL_CAMPO_ARVORES` de `sim/vento_arvores`, que traz
 * `campoArvores`; precisa de `uVentoDir` e `uVentoTime`):
 * - `vec4 dobraDaArvoreK(vec3 baseMundo, float rigidez)` e
 *   `dobraDaArvore(baseMundo, rot)` (a rigidez pela escala da instância): o
 *   termo por árvore (xy: deslocamento no mundo à `DOBRA_ALTURA`, já com a
 *   rigidez; zw: o par das pontas). B50c (AC14 nº 1): LÊ o campo (dois
 *   texels; mais, onde há sopro ou batida), calculado na CPU uma vez por célula; o vento não é mais
 *   calculado no vértice.
 * - `vec3 dobraNoMundo(float h, float r, vec4 arv)`: o deslocamento (u do
 *   mundo) de um ponto a `h` acima da base e a `r` do eixo, para quem está
 *   no mundo (os frutos).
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
