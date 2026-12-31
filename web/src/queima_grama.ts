import * as THREE from 'three';
import { UNIFORMES_QUEIMA_CHAO } from './queima_chao';
import type { Fogo } from './sim/fogo';

/**
 * A grama lê a queima (`sim/fogo`): uma textura com quanto do capim de cada
 * célula o fogo levou, que encurta a lâmina, o cartão e a flor até a mancha do
 * chão queimado aparecer, e a deixa crescer com a rebrota. Sem fogo na janela,
 * o vértice não lê a textura. A densidade da grama não muda.
 */

/** O que sobra de altura no capim queimado. */
const TOCO = 0.06;
/** Quanto a raiz do capim todo queimado desce (altura local): o toco some no chão, e o carpete não pinta de verde a mancha (`queima_chao`). */
const AFUNDA = 0.08;

const vazia = (): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
};

/** Os uniformes de `GLSL_QUEIMA`; em `uQueimaCaixa`, a origem (xz) e 1/tamanho da janela (0: sem fogo). */
export const UNIFORMES_QUEIMA = {
  tQueima: { value: vazia() },
  uQueimaCaixa: { value: new THREE.Vector4() },
  // VF1 (só no ramo do ensaio): quanto o capim queimado afunda, vezes o de hoje.
  uVfAfunda: { value: 1 },
  // VF1: o anel do pulo (x, z, raio, força) no tom do capim deitado.
  uVfAnel: { value: new THREE.Vector4() },
  // VF1d: 1 enquanto o capim volta (tinge de broto, não de tostado).
  uVfBroto: { value: 0 },
  uVfGrao: UNIFORMES_QUEIMA_CHAO.uVfGrao,
};

/**
 * `sobraDaQueima(p)`: a fração da altura que a planta de base `p` (xz de mundo)
 * tem; `afundaNaQueima(sobra)`: quanto a lâmina e o cartão descem com ela.
 */
export const GLSL_QUEIMA = `uniform sampler2D tQueima;
uniform vec4 uQueimaCaixa;
uniform float uVfAfunda;
varying float vVfSobra;
varying vec2 vVfP;
float sobraDaQueima(vec2 p) {
  if (uQueimaCaixa.z <= 0.0) return 1.0;
  vec2 q = (p - uQueimaCaixa.xy) * uQueimaCaixa.zw;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;
  return 1.0 - ${(1 - TOCO).toFixed(3)} * texture2D(tQueima, q).r;
}
// VF1d (uVfAfunda > 1,5): a lâmina lê a marca num ponto sorteado em volta dela e, pelo sorteio, fica inteira ou some.
float vfSorteio(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vfFica(vec2 p) {
  float a = 6.2832 * vfSorteio(p + 3.7), s = sobraDaQueima(p + vec2(cos(a), sin(a)) * 0.75 * vfSorteio(p.yx));
  float v = (s - ${TOCO.toFixed(3)}) / (1.0 - ${TOCO.toFixed(3)}), h = vfSorteio(p);
  vVfSobra = v; return h < v * 1.04 - 0.02 ? mix(0.2, 1.0, smoothstep(h, h + 0.6, v)) * mix(0.4, 1.0, smoothstep(0.55, 0.95, v)) : 0.0;
}
float afundaNaQueima(float sobra) { vVfSobra = sobra; return uVfAfunda * ${(AFUNDA / (1 - TOCO)).toFixed(4)} * (1.0 - sobra); }
`;

/** As células com valor na textura. */
let pintadas: number[] = [];

/** Leva o estado do fogo à textura. */
export function pintarQueima(fogo: Fogo | null): void {
  const caixa = UNIFORMES_QUEIMA.uQueimaCaixa.value;
  const marcadas = fogo ? fogo.ativos().filter((i) => fogo.capimQueimado(i) > 0) : [];
  if (!fogo || !marcadas.length) {
    caixa.set(0, 0, 0, 0);
    return;
  }
  const { largura: L, altura: A } = fogo;
  let mudou = false;
  let t = UNIFORMES_QUEIMA.tQueima.value;
  if (t.image.width !== L || t.image.height !== A) {
    t.dispose();
    t = new THREE.DataTexture(new Uint8Array(L * A), L, A, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    UNIFORMES_QUEIMA.tQueima.value = t;
    pintadas = [];
    mudou = true;
  }
  const dados = t.image.data as Uint8Array;
  // Só sobe quando um byte muda: a queimada fria passa dias parada.
  const agora = new Map(marcadas.map((i) => [i, Math.round(fogo.capimQueimado(i) * 255)]));
  for (const i of pintadas) if (!agora.has(i)) { dados[i] = 0; mudou = true; }
  for (const [i, v] of agora) if (dados[i] !== v) { dados[i] = v; mudou = true; }
  pintadas = marcadas;
  if (mudou) t.needsUpdate = true;
  caixa.set(fogo.origem[0], fogo.origem[1], 1 / L, 1 / A);
}
