import * as THREE from 'three';
import { ESTILO_PADRAO, type EstiloChao } from './estilo';
import { glslCor, glslRuido } from './glsl_comum';
import { CAMPINA } from './sim/cor_do_chao';
import { CAMPO, FAIXA_RALA } from './sim/grama_estilo';

/**
 * CHÃO E GRAMA PINTADOS (E5 da adaptação, `docs/guias/arte.md#o-visual-do-jogo`).
 *
 * Os uniforms moram no objeto do CHÃO (`chao_view.ts`) e a grama os herda pela
 * mesma referência (`grama_view.ts`): as manchas quente/fria e as clareiras de
 * terra saem da MESMA função nos dois shaders, então o piso por baixo e a
 * lâmina por cima concordam.
 *
 * Custo: na grama o ruído é lido na BASE da instância (vértice), não por
 * fragmento, e vem pronto do preparo do lote (`sim/grama_estilo`): o carpete
 * tem muita sobreposição de alfa. No chão as manchas são contas por pixel.
 */

/** `estiloCampo`, com os números de `sim/grama_estilo`: a lâmina traz a mancha pronta por fio, e o piso a lê no pixel. */
function ruidoDoCampo(): string {
  const ler = ([x, z, soma, peso]: readonly number[]): string => `estiloRuido(xz * vec2(${x}, ${z}) + ${soma.toFixed(1)}) * ${peso}`;
  return `float estiloCampo(vec2 xz) { return smoothstep(${CAMPO.rampa.join(', ')}, ${ler(CAMPO.largo)} + ${ler(CAMPO.miudo)}); }`;
}

/** Uniforms do estilo do chão (os nomes que os dois shaders declaram). */
export const NOMES_ESTILO_CHAO = [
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
export const GLSL_ESTILO_CHAO = `uniform vec3 uChaoQuente;
uniform vec3 uChaoFrio;
uniform float uChaoMancha;
uniform float uChaoManchaEscala;
uniform float uChaoGrao;
uniform vec3 uChaoTerra;
uniform float uChaoTerraForca;
uniform float uChaoTerraEscala;
uniform float uChaoTerraLimiar;
${glslRuido('estiloRuido', 'estiloHash')}
// 0 = mancha fria, 1 = mancha quente (manchas largas, de pincel).
float estiloQuente(vec2 xz) {
  vec2 p = xz * uChaoManchaEscala;
  float n = estiloRuido(p) * 0.65 + estiloRuido(p * 2.3 + 7.1) * 0.35;
  return smoothstep(0.3, 0.7, n);
}
// Clareira de terra (0–1): x na faixa em que o chão bate, y na da cor, que chega à terra onde a grama acaba.
vec2 estiloTerraFaixas(vec2 xz) {
  vec2 p = xz * uChaoTerraEscala + vec2(31.7, 12.3);
  float n = estiloRuido(p) * 0.7;
  // O segundo ruído soma no máximo 0,3: abaixo disto a clareira é zero sem ele.
  if (n + 0.3 <= uChaoTerraLimiar) return vec2(0.0);
  n += estiloRuido(p * 2.7 + 3.3) * 0.3;
  return vec2(smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + 0.12, n), smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + ${FAIXA_RALA}, n));
}
// O campo: a cor em manchas largas do mundo, o mesmo no chão e na lâmina.
${ruidoDoCampo()}
vec3 corDoCampo(float campo) { return mix(${glslCor(CAMPINA[0])}, ${glslCor(CAMPINA[1])}, campo); }
// Tinta multiplicativa da mancha.
vec3 estiloTinta(float quente) {
  return mix(vec3(1.0), mix(uChaoFrio, uChaoQuente, quente), uChaoMancha);
}
`;

/** Só o matiz: a cor dividida pela luminância (a tinta não escurece nem clareia). */
export function matiz(hex: string, alvo = new THREE.Vector3()): THREE.Vector3 {
  const c = new THREE.Color(hex);
  const l = Math.max(1e-3, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return alvo.set(c.r / l, c.g / l, c.b / l);
}

/** Os uniforms do estilo do chão com os números padrão. */
export function uniformsEstiloChao(cfg: EstiloChao = ESTILO_PADRAO.chao): Record<string, THREE.IUniform> {
  const u: Record<string, THREE.IUniform> = {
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
