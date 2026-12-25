/**
 * BEIRA VIVA no desenho (R7, opção D): a mesma conta de `sim/beira_viva` em
 * GLSL, para a lâmina da água fixa, o chão da beira e a casca de lama lerem o
 * MESMO campo (micro-relevo e ondulação da margem). O ruído usa o hash
 * inteiro da água (exato em qualquer GPU) e os números vêm das constantes da
 * regra pura.
 *
 * Perfis só por uniforms: `uBeiraOnda` liga a ondulação (ALTA e MÉDIA; no
 * BAIXA ela fica parada e sobra o micro-contorno) e some com a cheia
 * (A7e/A7f: na cheia a borda é a da lâmina da grade, não pode haver duas
 * linhas).
 */

import { fracao } from './sim/cfg';
import {
  AVANCO_MAX, INCL_MIN, MICRO_ESCALAS, MICRO_GANHO, MICRO_PESOS_FINO, MICRO_PESOS_LARGO, ONDA_AMP,
  ONDA_ESPERA, ONDA_PERIODOS, ONDA_PESOS, RECUO_MAX,
} from './sim/beira_viva';

/** Uniforms compartilhados por todos os materiais que leem a beira viva. */
export const uniformsBeira = {
  /** Relógio (s): o mesmo da água (`uAguaTempo`). */
  uBeiraTempo: { value: 0 },
  /** 0..1: ondulação ligada pelo perfil × (1 − peso da cheia). */
  uBeiraOnda: { value: 1 },
};

let ondaDoPerfil = 1;
let pesoDaCheia = 0;
const aplicarOnda = (): void => {
  uniformsBeira.uBeiraOnda.value = ondaDoPerfil * (1 - pesoDaCheia);
};

let tempoFixo: number | null = null;

/** O relógio da beira (chamado junto com a luz da água, a cada quadro). */
export function atualizarBeiraViva(tempo: number): void {
  uniformsBeira.uBeiraTempo.value = tempoFixo ?? tempo;
}

/** Captura: congela o relógio da ondulação em `t` s (`null` volta ao relógio da água). */
export function fixarTempoDaBeira(t: number | null): void {
  tempoFixo = t;
  if (t !== null) uniformsBeira.uBeiraTempo.value = t;
}

/** Perfil de qualidade: ondulação ligada (ALTA e MÉDIA) ou parada (BAIXA). */
export function definirOndaDoPerfil(ligada: boolean): void {
  ondaDoPerfil = ligada ? 1 : 0;
  aplicarOnda();
}

/** A7e: a ondulação some com a cheia (0 sem cheia, 1 cheia inteira). */
export function definirCheiaDaBeira(peso: number): void {
  pesoDaCheia = fracao(peso, 0);
  aplicarOnda();
}

const f = (n: number): string => {
  const s = n.toString();
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};

/**
 * Declarações GLSL (uniforms e funções) da beira viva, com o hash e o ruído de
 * valor da água (`aguaHash`, `aguaRuido`; espelho: `sim/beira_viva.beiraRuido`),
 * que a lâmina usa em todas as camadas.
 *
 * O hash é INTEIRO (A5c, rodada 3): um de seno amplifica 1 ulp — o compilador
 * do celular reassocia dot(i + (1,0), k) e o mesmo canto sai com dois valores
 * nas duas células vizinhas: cortes retos na linha d'água e mosaico nas
 * cáusticas, só no aparelho. Somar e converter inteiros é exato: o canto vale
 * o mesmo dos dois lados. O deslocamento mantém o inteiro positivo (mundo ×
 * escala + deriva do tempo).
 */
export const BEIRA_VIVA_GLSL = `
uniform float uBeiraTempo;
uniform float uBeiraOnda;
float aguaHash(vec2 p) {
  highp ivec2 c = ivec2(floor(p)) + ivec2(1048576);
  highp uvec2 q = uvec2(c);
  q = 1103515245u * ((q >> 1u) ^ q.yx);
  highp uint n = 1103515245u * (q.x ^ (q.y >> 3u));
  return float(n >> 8u) * (1.0 / 16777216.0);
}
// O aguaHash dos quatro cantos da célula i (inteira): (0,0), (1,0), (0,1), (1,1).
vec4 aguaCantos(vec2 i) {
  highp ivec2 c = ivec2(i) + ivec2(1048576);
  highp uvec4 x = uvec4(c.x, c.x + 1, c.x, c.x + 1), y = uvec4(c.y, c.y, c.y + 1, c.y + 1);
  highp uvec4 a = 1103515245u * ((x >> 1u) ^ y), b = 1103515245u * ((y >> 1u) ^ x);
  highp uvec4 n = 1103515245u * (a ^ (b >> 3u));
  return vec4(n >> 8u) * (1.0 / 16777216.0);
}
float aguaRuido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec4 h = aguaCantos(i);
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}
// Forma do micro-relevo (-1..1) entre o grão largo (0) e o fino (1).
float beiraForma(vec2 p, float grao) {
  float o1 = aguaRuido(p * ${f(MICRO_ESCALAS[0])});
  vec2 r = mat2(0.8, 0.6, -0.6, 0.8) * p;
  float o2 = aguaRuido(r * ${f(MICRO_ESCALAS[1])} + 3.1);
  float o3 = aguaRuido(vec2(r.y, -r.x) * ${f(MICRO_ESCALAS[2])} + 7.7);
  float g = clamp(grao, 0.0, 1.0);
  vec3 w = mix(vec3(${MICRO_PESOS_LARGO.map(f).join(', ')}), vec3(${MICRO_PESOS_FINO.map(f).join(', ')}), g);
  float s = dot(w, vec3(o1, o2, o3) * 2.0 - 1.0);
  return clamp(${f(MICRO_GANHO)} * s, -1.0, 1.0);
}
// Ondulação da margem (beira_viva.tremEm): peso e fase de cada trem,
// que variam devagar ao longo da margem. O chão calcula uma vez e usa em
// três instantes.
void beiraTrem(vec2 p, out vec3 peso, out vec3 fase) {
  float n1 = aguaRuido(p * 0.05 + vec2(2.3, 8.1));
  float n2 = aguaRuido(p * 0.09 + vec2(4.7, 1.9));
  peso = vec3(${f(ONDA_PESOS[0])} * (0.55 + 0.45 * n1), ${f(ONDA_PESOS[1])} * (0.55 + 0.45 * n2),
    ${f(ONDA_PESOS[2])} * (1.0 - 0.45 * n1));
  fase = 6.2831853 * vec3(1.3 * n1, 1.1 * n2, 0.7 * (n1 + n2));
}
// beira_viva.ondulacaoEm: onda = (cos θ, sen θ, ritmo) por vértice. Três
// trens sen(kθ + fase − ωt) (k = 1, 2, 3) correm rio abaixo; a frequência da
// água parada e o dobro dela, misturadas pelo ritmo; a espera nos extremos
// encolhe com ele.
float beiraOndulacaoT(vec3 onda, vec3 peso, vec3 fase, float t, float fator) {
  float m = length(onda.xy);
  if (m < 1e-4 || fator <= 0.0) return 0.0;
  vec2 z1 = onda.xy / m;
  vec2 z2 = vec2(z1.x * z1.x - z1.y * z1.y, 2.0 * z1.x * z1.y);
  vec2 z3 = vec2(z2.x * z1.x - z2.y * z1.y, z2.x * z1.y + z2.y * z1.x);
  float r = clamp(onda.z, 0.0, 1.0);
  vec3 w = vec3(${ONDA_PERIODOS.map((p) => f((2 * Math.PI) / p)).join(', ')});
  vec3 aL = fase - w * t, aR = fase - 2.0 * w * t;
  vec3 zc = vec3(z1.x, z2.x, z3.x), zs = vec3(z1.y, z2.y, z3.y);
  vec3 lento = zs * cos(aL) + zc * sin(aL);
  vec3 rapido = zs * cos(aR) + zc * sin(aR);
  float s = dot(peso, mix(lento, rapido, r));
  float g = sign(s) * pow(min(1.0, abs(s)), mix(${f(ONDA_ESPERA)}, 1.0, r));
  return ${f(ONDA_AMP)} * fator * uBeiraOnda * clamp((m - 0.2) / 0.6, 0.0, 1.0) * g;
}
float beiraOndulacao(vec2 p, vec3 onda, float t, float fator) {
  vec3 peso, fase;
  beiraTrem(p, peso, fase);
  return beiraOndulacaoT(onda, peso, fase, t, fator);
}
float beiraAnda(float subida, float incl) {
  return clamp(subida / max(${f(INCL_MIN)}, incl), -${f(RECUO_MAX)}, ${f(AVANCO_MAX)});
}
`;

/** Teto do avanço (u) no GLSL, para a lâmina limitar pelo anel seco. */
export const AVANCO_MAX_GLSL = f(AVANCO_MAX);
