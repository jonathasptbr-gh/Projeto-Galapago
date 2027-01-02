/**
 * AS CORES COPIADAS NO PELO (`sim/camuflagem`): as da paleta em manchas macias, presas ao corpo, que sobem do chão ao alto dele. Só o
 * material de quem se camufla as leva. O olho e o brilho ficam como são: por eles quem joga o acha.
 */
import * as THREE from 'three';
import { CORES_DA_PALETA, type Paleta, type PeloTingido } from '../sim/camuflagem';
import type { Tom } from './molde';

/** Quanto cada tom do corpo se tinge; os outros, tudo. */
const TINGE: Readonly<Partial<Record<Tom, number>>> = { olho: 0, brilho: 0, focinho: 0.4, pele: 0.65, boca: 0, casco: 0.5, ponta: 0.82 };
export const tinge = (tom: Tom): number => TINGE[tom] ?? 0.94;
/**
 * A luz de quem está camuflado. Um fio claro no contorno: o bicho não o vê, e quem joga não se perde dele. No capim
 * (`tintaCapim`), a face recebe a luz de cima, como a grama: de lado, a mesma cor sairia apagada; e o fio é a cor dele, mais clara.
 */
export const LUZ_DO_CHAO = `float tintaFio = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0) * tintaAqui.w;
totalEmissiveRadiance += mix(mix(vec3(0.85), diffuseColor.rgb * 0.85, 0.3), diffuseColor.rgb * 1.8 + 0.06, tintaCapim) * uElCeu * tintaFio;
normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.7 * tintaAqui.w * tintaCapim));`;

const N = CORES_DA_PALETA;
export type UniformsDaTinta = ReturnType<typeof uniformsDaTinta>;
/** `alto`: a altura do molde (m). */
export const uniformsDaTinta = (alto: number) => ({
  /** A paleta de antes e a de agora: a cor (linear) e a parte dela, negativa na de capim. */
  uTintaCores: { value: Array.from({ length: N * 2 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  /** Quanto cada uma cobre, até onde a nova já subiu, e a altura do molde. */
  uTinta: { value: new THREE.Vector4(0, 0, 1, alto) },
});
function escrever(em: readonly THREE.Vector4[], de: number, p: Paleta | null): void {
  for (let i = 0; i < N; i++) {
    const c = p?.cores[i];
    em[de + i].set(c?.[0] ?? 0, c?.[1] ?? 0, c?.[2] ?? 0, c ? p!.partes[i] * (p!.capim[i] ? -1 : 1) : 0);
  }
}
export function porATinta(u: UniformsDaTinta, { de, deQuanto, para, quanto, onda }: Readonly<PeloTingido>): void {
  escrever(u.uTintaCores.value, 0, de);
  escrever(u.uTintaCores.value, N, para);
  const t = u.uTinta.value;
  t.set(deQuanto, quanto, onda, t.w);
}

export const TINTA_VERTICE = ['#include <common>\nattribute float aTinge;\nvarying vec4 vTinge;', '#include <begin_vertex>\nvTinge = vec4(position, aTinge);'] as const;
/** `tintaDoPelo`: a cor (rgb) no ponto, e quanto dela (w) é copiada. `pelo`: a dele, e `faceta`, o claro e o escuro das faces. */
export const TINTA_FRAGMENTO = `varying vec4 vTinge;
uniform vec4 uTintaCores[${N * 2}];
uniform vec4 uTinta;
float tintaHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float tintaRuido(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tintaHash(i), tintaHash(i + vec3(1, 0, 0)), f.x), mix(tintaHash(i + vec3(0, 1, 0)), tintaHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(tintaHash(i + vec3(0, 0, 1)), tintaHash(i + vec3(1, 0, 1)), f.x), mix(tintaHash(i + vec3(0, 1, 1)), tintaHash(i + vec3(1)), f.x), f.y), f.z);
}
/** Quanto a cor deste ponto é de capim. */
float tintaCapim = 0.0;
/** cor: a copiada, e quanto dela (w) é de capim. O pouco do branco que as outras cores deixam passar apagaria a do capim. */
vec3 tintaNoPelo(vec3 pelo, vec4 cor, float faceta, float quanto) {
  return mix(pelo, cor.rgb * faceta, vTinge.w > 0.8 ? mix(quanto * vTinge.w, quanto, 0.9 * cor.w) : quanto * vTinge.w);
}
vec4 tintaEm(int de, vec4 campo) {
  vec4 cor = vec4(0.0);
  float soma = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec4 c = uTintaCores[de + i];
    float peso = c.w != 0.0 ? exp(9.0 * (campo[i] + 0.9 * abs(c.w))) : 0.0;
    cor += vec4(c.rgb, c.w < 0.0 ? 1.0 : 0.0) * peso;
    soma += peso;
  }
  return cor / max(soma, 1e-4);
}
vec4 tintaDoPelo(vec3 pelo, float faceta) {
  if (uTinta.x + uTinta.y <= 0.0 || vTinge.w <= 0.0) return vec4(pelo, 0.0);
  vec3 p = vTinge.xyz * (2.6 / uTinta.w);
  vec4 campo = vec4(tintaRuido(p + 3.1), tintaRuido(p * 1.1 + 17.7), tintaRuido(p * 1.25 + 41.3), tintaRuido(p * 1.4 + 71.9));
  float sobe = smoothstep(0.0, 0.25, uTinta.z * 1.45 - clamp(vTinge.y / uTinta.w, 0.0, 1.0) - 0.2 * campo.y);
  float antes = uTinta.x * vTinge.w, agora = uTinta.y * vTinge.w;
  vec4 corA = antes > 0.0 ? tintaEm(0, campo) : vec4(0.0), corB = agora > 0.0 ? tintaEm(${N}, campo) : vec4(0.0);
  vec3 a = tintaNoPelo(pelo, corA, faceta, uTinta.x), b = tintaNoPelo(pelo, corB, faceta, uTinta.y);
  tintaCapim = mix(corA.w, corB.w, sobe);
  return vec4(mix(a, b, sobe), mix(antes, agora, sobe));
}`;
