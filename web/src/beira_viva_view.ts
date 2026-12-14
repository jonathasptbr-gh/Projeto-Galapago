/**
 * BEIRA VIVA no desenho (R7, opção D): a mesma conta de `sim/beira_viva` em
 * GLSL, para a lâmina da água fixa, o chão da beira e a casca de lama lerem o
 * MESMO campo (micro-relevo e mini-maré). O ruído usa o hash inteiro da água
 * (exato em qualquer GPU) e os números vêm das constantes da regra pura.
 *
 * Perfis só por uniforms: `uBeiraMare` liga a maré (ALTA e MÉDIA; no BAIXA a
 * maré fica parada e sobra o micro-contorno) e some com a cheia (A7e/A7f: na
 * cheia a borda é a da lâmina da grade, não pode haver duas linhas).
 */

import {
  AVANCO_MAX, INCL_MIN, MARE_AMP, MARE_ONDA, MARE_PERIODO, MARE_PESOS, MARE_RAZAO, MICRO_ESCALAS,
  MICRO_GANHO, MICRO_PESOS_FINO, MICRO_PESOS_LARGO, RECUO_MAX,
} from './sim/beira_viva';

/** Uniforms compartilhados por todos os materiais que leem a beira viva. */
export const uniformsBeira = {
  /** Relógio (s): o mesmo da água (`uAguaTempo`). */
  uBeiraTempo: { value: 0 },
  /** 0..1: maré ligada pelo perfil × (1 − peso da cheia). */
  uBeiraMare: { value: 1 },
};

let mareDoPerfil = 1;
let pesoDaCheia = 0;
const aplicarMare = (): void => {
  uniformsBeira.uBeiraMare.value = mareDoPerfil * (1 - pesoDaCheia);
};

let tempoFixo: number | null = null;

/** O relógio da beira (chamado junto com a luz da água, a cada quadro). */
export function atualizarBeiraViva(tempo: number): void {
  uniformsBeira.uBeiraTempo.value = tempoFixo ?? tempo;
}

/** Captura: congela o relógio da maré em `t` s (`null` volta ao relógio da água). */
export function fixarTempoDaBeira(t: number | null): void {
  tempoFixo = t;
  if (t !== null) uniformsBeira.uBeiraTempo.value = t;
}

/** Perfil de qualidade: maré ligada (ALTA e MÉDIA) ou parada (BAIXA). */
export function definirMareDoPerfil(ligada: boolean): void {
  mareDoPerfil = ligada ? 1 : 0;
  aplicarMare();
}

/** A7e: a maré some com a cheia (0 sem cheia, 1 cheia inteira). */
export function definirCheiaDaBeira(peso: number): void {
  pesoDaCheia = Number.isFinite(peso) ? Math.min(1, Math.max(0, peso)) : 0;
  aplicarMare();
}

const f = (n: number): string => {
  const s = n.toString();
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};

/** Declarações GLSL (uniforms e funções) da beira viva. */
export const BEIRA_VIVA_GLSL = `
uniform float uBeiraTempo;
uniform float uBeiraMare;
float beiraHash(vec2 p) {
  highp ivec2 c = ivec2(floor(p)) + ivec2(1048576);
  highp uvec2 q = uvec2(c);
  q = 1103515245u * ((q >> 1u) ^ q.yx);
  highp uint n = 1103515245u * (q.x ^ (q.y >> 3u));
  return float(n >> 8u) * (1.0 / 16777216.0);
}
float beiraRuido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(beiraHash(i), beiraHash(i + vec2(1.0, 0.0)), u.x),
             mix(beiraHash(i + vec2(0.0, 1.0)), beiraHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Forma do micro-relevo (-1..1) entre o grão largo (0) e o fino (1).
float beiraForma(vec2 p, float grao) {
  float o1 = beiraRuido(p * ${f(MICRO_ESCALAS[0])});
  vec2 r = mat2(0.8, 0.6, -0.6, 0.8) * p;
  float o2 = beiraRuido(r * ${f(MICRO_ESCALAS[1])} + 3.1);
  float o3 = beiraRuido(vec2(r.y, -r.x) * ${f(MICRO_ESCALAS[2])} + 7.7);
  float g = clamp(grao, 0.0, 1.0);
  vec3 w = mix(vec3(${MICRO_PESOS_LARGO.map(f).join(', ')}), vec3(${MICRO_PESOS_FINO.map(f).join(', ')}), g);
  float s = dot(w, vec3(o1, o2, o3) * 2.0 - 1.0);
  return clamp(${f(MICRO_GANHO)} * s, -1.0, 1.0);
}
// Fases das duas ondas da maré: andam ao longo da margem.
vec2 beiraFase(vec2 p) {
  float f1 = dot(p, vec2(0.6, 0.8)) / ${f(MARE_ONDA)} + 1.2 * beiraRuido(p * 0.08 + vec2(0.0, 5.3));
  float f2 = dot(p, vec2(-0.8, 0.6)) / ${f(0.55 * MARE_ONDA)} + beiraRuido(p * 0.13 + vec2(1.7, 0.0));
  return 6.2831853 * vec2(f1, f2);
}
float beiraMare(vec2 fase, float t, float fator) {
  float w = ${f((2 * Math.PI) / MARE_PERIODO)};
  return ${f(MARE_AMP)} * fator * uBeiraMare *
    (${f(MARE_PESOS[0])} * sin(w * t - fase.x) + ${f(MARE_PESOS[1])} * sin(${f(MARE_RAZAO)} * w * t - fase.y));
}
float beiraAnda(float subida, float incl) {
  return clamp(subida / max(${f(INCL_MIN)}, incl), -${f(RECUO_MAX)}, ${f(AVANCO_MAX)});
}
`;

/** Teto do avanço (u) no GLSL, para a lâmina limitar pelo anel seco. */
export const AVANCO_MAX_GLSL = f(AVANCO_MAX);
