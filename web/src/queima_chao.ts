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
  uVfGrao: { value: 0.04 },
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
// VF1d: fuligem em pó. Tudo sai de sorteio por grão e de ruído de gradiente em oitavas giradas: nada se repete nem segue
// os eixos (a grade do ensaio anterior era uma textura de 1,2 m repetida). uVfRica = (rumo do pente, 1), uVfGrao = lado do grão.
uniform float uVfGrao;
float vfH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vfQ(vec2 i, vec2 f) { float a = 6.2832 * vfH(i); return dot(vec2(cos(a), sin(a)), f); }
float vfN(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(vfQ(i, f), vfQ(i + vec2(1.0, 0.0), f - vec2(1.0, 0.0)), u.x), mix(vfQ(i + vec2(0.0, 1.0), f - vec2(0.0, 1.0)), vfQ(i + 1.0, f - 1.0), u.x), u.y);
}
vec4 vfMarca(vec2 p) { vec4 t = texture2D(tQueimaChao, (p - uQueimaChaoCaixa.xy) * uQueimaChaoCaixa.zw); return vec4(t.rgb / max(t.a, 0.004), t.a); }
vec3 queimadaRica(vec3 cor, vec2 p, out vec3 brasa) {
  brasa = vec3(0.0);
  vec2 c = floor(p / uVfGrao), g = (c + 0.5) * uVfGrao, d = uVfRica.xy, l = vec2(-d.y, d.x);
  float s1 = vfH(c + 17.0), s2 = vfH(c.yx + 91.0), s3 = vfH(c + 233.0);
  float grande = vfN(mat2(0.79, 0.61, -0.61, 0.79) * g * 0.42), meio = vfN(mat2(0.33, 0.94, -0.94, 0.33) * g * 1.27 + 31.0);
  float pente = vfN(vec2(dot(g, d) * 1.1, dot(g, l) * 6.5));
  // A borda: a célula de 1 m entra torcida pelo ruído e penteada; o que resta dela vira pontinhos.
  vec4 q = vfMarca(g + d * pente * 1.5 + vec2(grande, meio) * 0.9);
  float idade = smoothstep(0.1, 0.95, q.b + grande * 0.45 + meio * 0.2);
  float tem = smoothstep(0.12, 0.88, q.a) * 1.06 - 0.03;
  vec3 tostada = mix(vec3(0.045, 0.034, 0.019), vec3(0.1, 0.075, 0.036), s3 * 0.5 + grande + 0.25);
  // Pó mesclado: o sorteio do grão só entorta o limite, que é macio; de perto lê como pó, de longe como mancha.
  float fica = smoothstep(-0.3, 0.3, tem - s1 * 0.6 - 0.2), velho = smoothstep(-0.28, 0.28, idade - s2 * 0.6 - 0.2);
  vec3 fora = mix(cor, tostada, smoothstep(0.0, 0.3, q.a) * 0.85 * (1.0 - smoothstep(0.4, 0.9, q.b)));
  // Onde a fuligem já saiu aparece a terra tostada, que só depois volta à cor do lugar.
  vec3 terra = mix(cor, tostada, (1.0 - smoothstep(0.55, 1.0, q.b + grande * 0.3 + (s1 - 0.5) * 0.3)) * smoothstep(0.3, 0.7, q.a));
  vec3 k = mix(vec3(0.0085, 0.0105, 0.0085), vec3(0.018, 0.02, 0.0165), s3 * s3 * 0.7 + 0.3 * smoothstep(-0.2, 0.3, meio));
  float po = smoothstep(-0.02, 0.4, grande * 0.9 + meio * 0.55 + pente * 0.3 + (q.g - 0.5) * 0.7);
  po *= 1.0 - smoothstep(0.12, 0.5, q.b);
  k = mix(k, mix(vec3(0.05, 0.051, 0.05), vec3(0.3, 0.297, 0.285), po * s2 * (0.4 + 0.6 * s2) + 0.12 * po), smoothstep(0.05, 0.95, po * (0.35 + 0.95 * s3)) * 0.9);
  vec2 b = floor(p / (uVfGrao * 2.0)); // a brasa é o dobro do pó: não some de longe
  brasa = vec3(1.0, 0.2, 0.02) * step(1.0 - 0.03 * q.r * smoothstep(-0.05, 0.35, meio), vfH(b.yx + 91.0)) * (0.5 + vfH(b + 233.0)) * 0.9 * fica * (1.0 - velho);
  return mix(fora, mix(k, terra, velho), fica);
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
