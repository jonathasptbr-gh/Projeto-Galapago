import * as THREE from 'three';
import type { EstadoQueima, Fogo } from './sim/fogo';

/**
 * O CHÃO QUEIMADO: uma textura de um texel por célula com a cor da marca do
 * fogo (`sim/fogo`), que o material do chão (`chao_view`) lê com filtro linear
 * e recorta com o ruído do detalhe. A mancha segue o relevo e a luz do chão e
 * não mostra a grade. Sem marca na janela, o fragmento não lê textura nenhuma.
 */

/** A cor (linear) de cada estado da célula. */
const COR: Record<Exclude<EstadoQueima, 'viva'>, readonly [number, number, number]> = {
  queimando: [0.32, 0.09, 0.03],
  carbonizada: [0.05, 0.045, 0.04],
  cinza: [0.3, 0.29, 0.27],
  rebrota: [0.22, 0.2, 0.15],
};
/** Abaixo desta marca (`Fogo.queimado`) a mancha começa a se abrir, até sumir com a rebrota. */
const MARCA_CHEIA = 0.6;

function textura(L: number, A: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(L * A * 4), L, A, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Os uniformes de `GLSL_QUEIMA_CHAO`; em `uQueimaChaoCaixa`, a origem (xz) e 1/tamanho da janela (0: sem marca). */
export const UNIFORMES_QUEIMA_CHAO = {
  tQueimaChao: { value: textura(1, 1) },
  uQueimaChaoCaixa: { value: new THREE.Vector4() },
  // VF1d (só no ramo do ensaio): o ruído de 4 canais e, em `uVfRica`, 1 para a textura guardar (calor, cinza, broto); xy: o sol no chão.
  tVfRuido: { value: textura(1, 1) },
  uVfRica: { value: new THREE.Vector3() },
};

/**
 * `queimaDoChao(p, ruido)`: a cor da marca em `p` (xz de mundo) e quanto dela
 * cobre o chão. A textura guarda a cor já multiplicada pela cobertura, para o
 * filtro não puxar preto da célula vizinha sem fogo. `comQueima` a pinta sobre
 * a cor `cor` do chão ou da casca de lama; `brasaDaQueima` é o que ela acende.
 */
export const GLSL_QUEIMA_CHAO = `uniform sampler2D tQueimaChao;
uniform vec4 uQueimaChaoCaixa;
uniform sampler2D tVfRuido;
uniform vec3 uVfRica;
// VF1d: carvão, cinza em manchas, terra tostada e relevo falso pela luz. q = (calor, cinza, broto, cobertura).
vec3 queimadaRica(vec3 cor, vec4 q, vec2 p, out vec3 brasa) {
  vec4 g = texture2D(tVfRuido, p * 0.045), m = texture2D(tVfRuido, p * 0.19 + g.xy * 0.12), f = texture2D(tVfRuido, p * 0.83 + 0.37);
  vec4 fs = texture2D(tVfRuido, (p + uVfRica.xy * 0.045) * 0.83 + 0.37), ms = texture2D(tVfRuido, (p + uVfRica.xy * 0.16) * 0.19 + g.xy * 0.12);
  float alto = f.r * 0.62 + f.b * 0.3 + f.a * 0.08, relevo = clamp(1.0 + (alto - fs.r * 0.62 - fs.b * 0.3 - fs.a * 0.08) * 3.2 + (m.r - ms.r) * 2.4, 0.35, 1.9);
  vec3 carvao = mix(vec3(0.012, 0.011, 0.012), vec3(0.062, 0.054, 0.05), smoothstep(0.25, 0.8, alto));
  vec3 terra = mix(vec3(0.055, 0.032, 0.02), vec3(0.15, 0.09, 0.05), f.g);
  vec3 c = mix(carvao, terra, smoothstep(0.56, 0.74, m.g + (f.r - 0.5) * 0.3) * (0.55 + 0.45 * q.b));
  float po = g.r * 0.5 + m.b * 0.32 + f.b * 0.2 + (q.g - 0.5) * 0.55, cinza = smoothstep(0.47, 0.66, po) * (0.62 + 0.38 * smoothstep(0.3, 0.6, f.r));
  c = mix(c, mix(vec3(0.23, 0.232, 0.24), vec3(0.54, 0.545, 0.56), smoothstep(0.55, 0.85, po + (f.g - 0.5) * 0.3)), cinza * 0.9 * (1.0 - 0.75 * q.b));
  c *= relevo;
  c = mix(c, mix(terra * 1.15, vec3(0.13, 0.17, 0.04), smoothstep(0.35, 0.65, m.r + (q.b - 0.5) * 0.6)) * relevo, smoothstep(0.15, 0.95, q.b) * 0.85);
  brasa = vec3(1.0, 0.24, 0.03) * smoothstep(0.7, 0.92, texture2D(tVfRuido, p * 1.3 + m.rg * 0.5).b * 0.5 + m.g * 0.55) * q.r * q.r * 0.8 * q.a;
  return mix(cor, c, q.a);
}
vec4 queimaDoChao(vec2 p, float ruido) {
  vec2 q = (p - uQueimaChaoCaixa.xy) * uQueimaChaoCaixa.zw;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return vec4(0.0);
  vec4 t = texture2D(tQueimaChao, q);
  return vec4(t.rgb / max(t.a, 0.004), smoothstep(0.35, 0.65, t.a + (ruido - 0.5) * 0.6));
}
vec3 comQueima(vec3 cor, vec4 queima, float ruido, float grao) {
  return mix(cor, queima.rgb * (0.4 + 0.6 * ruido + 0.5 * grao), queima.a * 0.9);
}
vec3 brasaDaQueima(vec4 queima) {
  return queima.rgb * clamp((queima.r - 1.6 * queima.g) * 5.7, 0.0, 1.0) * queima.a;
}
`;

/** As células com marca na textura. */
let pintadas: number[] = [];

/** Leva a marca do fogo à textura do chão. Só sobe quando um byte muda. */
export function pintarQueimaChao(fogo: Fogo | null): void {
  const caixa = UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value;
  const marcadas = fogo ? fogo.ativos().filter((i) => fogo.calor[i] > 0 || (fogo.queimado[i] > 0 && !fogo.exposta[i])) : [];
  if (!fogo || !marcadas.length) {
    caixa.set(0, 0, 0, 0);
    return;
  }
  const { largura: L, altura: A } = fogo;
  let t = UNIFORMES_QUEIMA_CHAO.tQueimaChao.value;
  let mudou = false;
  if (t.image.width !== L || t.image.height !== A) {
    t.dispose();
    t = UNIFORMES_QUEIMA_CHAO.tQueimaChao.value = textura(L, A);
    pintadas = [];
  }
  const dados = t.image.data as Uint8Array;
  const por = (o: number, v: number): void => {
    if (dados[o] === v) return;
    dados[o] = v;
    mudou = true;
  };
  const agora = new Set(marcadas);
  for (const i of pintadas) if (!agora.has(i)) for (let k = 0; k < 4; k++) por(i * 4 + k, 0);
  for (const i of marcadas) {
    const estado = fogo.estado({ x: i % L, y: Math.floor(i / L) });
    if (estado === 'viva') continue;
    const a = estado === 'queimando' ? 1 : Math.min(1, fogo.queimado[i] / MARCA_CHEIA);
    const cor = COR[estado];
    for (let k = 0; k < 3; k++) por(i * 4 + k, Math.round(cor[k] * a * 255));
    por(i * 4 + 3, Math.round(a * 255));
  }
  pintadas = marcadas;
  if (mudou) t.needsUpdate = true;
  caixa.set(fogo.origem[0], fogo.origem[1], 1 / L, 1 / A);
}
