import * as THREE from 'three';
import { ESTILO_PADRAO, type EstiloChao } from './estilo';

/**
 * CHÃO E GRAMA PINTADOS (E5 da adaptação, `docs/conceito/estilo.md`).
 *
 * Os uniforms moram no objeto do CHÃO (`chao_view.ts`) e a grama os herda pela
 * mesma referência (`grama_view.ts`): as manchas quente/fria e as clareiras de
 * terra saem da MESMA função nos dois shaders, então o piso por baixo e a
 * lâmina por cima concordam. `uEstiloChao` 0 = o visual antigo, idêntico; a
 * troca é só de uniform (nenhum programa recompila).
 *
 * Custo: na grama o ruído é lido na BASE da instância (vértice), não por
 * fragmento — o carpete tem muita sobreposição de alfa. No chão são duas
 * leituras de ruído por pixel.
 */

/** Uniforms do estilo do chão (os nomes que os dois shaders declaram). */
export const NOMES_ESTILO_CHAO = [
  'uEstiloChao',
  'uChaoQuente',
  'uChaoFrio',
  'uChaoMancha',
  'uChaoManchaEscala',
  'uChaoGrao',
  'uChaoTerra',
  'uChaoTerraForca',
  'uChaoTerraEscala',
  'uChaoTerraLimiar',
] as const;

/** Declarações + ruído + as duas máscaras. Entra nos dois estágios. */
export const GLSL_ESTILO_CHAO = `uniform float uEstiloChao;
uniform vec3 uChaoQuente;
uniform vec3 uChaoFrio;
uniform float uChaoMancha;
uniform float uChaoManchaEscala;
uniform float uChaoGrao;
uniform vec3 uChaoTerra;
uniform float uChaoTerraForca;
uniform float uChaoTerraEscala;
uniform float uChaoTerraLimiar;
float estiloHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// Ruído de valor com período de 289 células (precisão longe da origem).
float estiloRuido(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = estiloHash(mod(i, 289.0));
  float b = estiloHash(mod(i + vec2(1.0, 0.0), 289.0));
  float c = estiloHash(mod(i + vec2(0.0, 1.0), 289.0));
  float d = estiloHash(mod(i + vec2(1.0, 1.0), 289.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// 0 = mancha fria, 1 = mancha quente (manchas largas, de pincel).
float estiloQuente(vec2 xz) {
  vec2 p = xz * uChaoManchaEscala;
  float n = estiloRuido(p) * 0.65 + estiloRuido(p * 2.3 + 7.1) * 0.35;
  return smoothstep(0.3, 0.7, n);
}
// Clareira de terra (0–1), já multiplicada pelo estilo: no antigo é 0.
float estiloTerra(vec2 xz) {
  vec2 p = xz * uChaoTerraEscala + vec2(31.7, 12.3);
  float n = estiloRuido(p) * 0.7 + estiloRuido(p * 2.7 + 3.3) * 0.3;
  return smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + 0.12, n) * uEstiloChao;
}
// Tinta multiplicativa da mancha (1 no antigo).
vec3 estiloTinta(float quente) {
  return mix(vec3(1.0), mix(uChaoFrio, uChaoQuente, quente), uChaoMancha * uEstiloChao);
}
`;

/** Só o matiz: a cor dividida pela luminância (a tinta não escurece nem clareia). */
export function matiz(hex: string, alvo = new THREE.Vector3()): THREE.Vector3 {
  const c = new THREE.Color(hex);
  const l = Math.max(1e-3, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return alvo.set(c.r / l, c.g / l, c.b / l);
}

/** Os uniforms do estilo do chão com os números padrão e o estilo DESLIGADO. */
export function uniformsEstiloChao(cfg: EstiloChao = ESTILO_PADRAO.chao): Record<string, THREE.IUniform> {
  const u: Record<string, THREE.IUniform> = {
    uEstiloChao: { value: 0 },
    uChaoQuente: { value: new THREE.Vector3(1, 1, 1) },
    uChaoFrio: { value: new THREE.Vector3(1, 1, 1) },
    uChaoMancha: { value: 0 },
    uChaoManchaEscala: { value: 0.05 },
    uChaoGrao: { value: 1 },
    uChaoTerra: { value: new THREE.Color(0.4, 0.3, 0.2) },
    uChaoTerraForca: { value: 0 },
    uChaoTerraEscala: { value: 0.09 },
    uChaoTerraLimiar: { value: 0.7 },
  };
  configurarEstiloChao(u, cfg);
  return u;
}

/** Escreve os números do estilo (`dados/estilo.json` → `chao`) nos uniforms. */
export function configurarEstiloChao(u: Record<string, THREE.IUniform>, c: EstiloChao): void {
  matiz(c.quente, u.uChaoQuente.value as THREE.Vector3);
  matiz(c.frio, u.uChaoFrio.value as THREE.Vector3);
  u.uChaoMancha.value = c.mancha;
  u.uChaoManchaEscala.value = c.manchaEscala;
  u.uChaoGrao.value = c.grao;
  (u.uChaoTerra.value as THREE.Color).set(c.terra);
  u.uChaoTerraForca.value = c.terraForca;
  u.uChaoTerraEscala.value = c.terraEscala;
  u.uChaoTerraLimiar.value = c.terraLimiar;
}
