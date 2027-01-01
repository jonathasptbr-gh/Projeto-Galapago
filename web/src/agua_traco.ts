/**
 * O TRAÇO BRANCO do Natural (docs/guias/agua.md#traço-branco): fino e quebrado, na beira da água e em volta do que sai
 * dela. A gêmea da lâmina (`agua_menor`) grava em 1/3 do lado a distância até cada coisa; aqui ele se corta no pixel
 * cheio, na lâmina que compõe, e por isso sai nítido. A água cheia, sem o alvo, o corta pela mesma conta.
 */

/** A chave do material, que `agua_menor` põe: só o Natural a tem, e a medição a tira (`tirarTraco`). */
export const CHAVE_DO_TRACO = 'AGUA_TRACO';

/** Onde o traço existe (u): a faixa de distância da margem e até quanto de um objeto. Fora das duas a conta não roda. */
const DA_MARGEM = [0.04, 0.53] as const, DO_OBJETO = 0.16;
/** Os traços da correnteza: o lado (u) das duas grades em que nascem, a parte das células com um, a meia largura (u), a vida (s) e o quanto risca, contra 1 do da beira. */
const FIO = { lado: ['2.4', '1.9'], parte: '0.42', meia: '0.02', vida: 2.6, forca: '0.55' } as const;
/** O maior valor de cada distância que cabe no alvo de 8 bits (u). A da margem tem de passar da faixa. */
export const MARGEM_MAX_NO_ALVO = 0.6, OBJETO_MAX_NO_ALVO = 0.25;

/**
 * No programa que calcula a água: a distância ao objeto mais perto, que os laços do contato baixam; 1: longe.
 * `aguaTracoContato`: a de um objeto, a `d` da borda dele (negativo: dentro), de meia largura `raio`. Com a `marca` a cair, o
 * anel encolhe para dentro dele na mesma largura e some no meio.
 */
export const DECLARA_TRACO = `#ifdef ${CHAVE_DO_TRACO}
float tracoObjeto = 1.0;
float tracoMargem = 1.0;
float aguaTracoContato(float d, float raio, float marca) { return max(d + (raio + ${DO_OBJETO}) * (1.0 - marca), 0.0); }
#endif
`;

/**
 * `aguaTraco`: quanto (0..1) o ponto é traço. `margem` e `objeto` são as distâncias (u), e `px` o que cada uma anda em
 * um pixel, lido fora de todo desvio. `aguaTracoOnde`: onde ele cabe; some na água branca, que já tem a espuma dela, e
 * na poça de chuva, e fica fraco na água turva.
 */
export const GLSL_TRACO = `float aguaTracoFino(float d, float onde, float meia, float inteiro, float px) {
  float m = meia * inteiro;
  return (1.0 - smoothstep(m - px, m + px, abs(d - onde))) * step(0.004, m);
}
float aguaTraco(float margem, float objeto, vec2 px, vec2 p, float t) {
  if (objeto > ${DO_OBJETO} && (margem < ${DA_MARGEM[0]} || margem > ${DA_MARGEM[1]})) return 0.0;
  px = clamp(px * 0.7, vec2(1e-4), vec2(0.05));
  // A quebra anda devagar ao longo da borda.
  float q = 0.5 + 0.5 * sin(p.x * 2.3 + p.y * 1.1 + 1.7 * sin(p.y * 1.9 - p.x * 0.7 + t * 0.25));
  float q2 = 0.5 + 0.5 * sin(p.x * -1.7 + p.y * 2.7 + 1.5 * sin(p.x * 2.1 + t * 0.2) + 2.0);
  float balanca = 0.03 * sin(p.x * 1.3 + p.y * 1.7 + t * 0.6);
  float beira = max(aguaTracoFino(margem, 0.15 + balanca, 0.022, smoothstep(0.42, 0.67, q), px.x),
                    0.7 * aguaTracoFino(margem, 0.4 + 2.0 * balanca, 0.014, smoothstep(0.66, 0.91, q2), px.x));
  return max(beira, aguaTracoFino(objeto, 0.06 + 0.3 * balanca, 0.02, smoothstep(0.05, 0.3, q), px.y));
}
float aguaTracoOnde(float branca, float brava, float turvo, float poca) {
  return (1.0 - smoothstep(0.0, 0.3, branca)) * (1.0 - smoothstep(0.0, 0.5, brava)) * (1.0 - 0.6 * turvo) * (1.0 - poca);
}
// Um traço da correnteza na célula de p: nasce num ponto dela, anda um pouco no rumo da água, sem sair da célula, e some,
// afinando nas pontas. O giro é em volta desse ponto, e não do mundo: a corrente que vira não o estica.
float aguaFioDaCelula(vec2 p, vec2 dir, float vel, float t, float lado, float sal, float px) {
  vec2 c = floor(p / lado), perp = vec2(-dir.y, dir.x);
  // De lado, o ponto em que ele nasce fica a até 0,17 do lado do meio da célula por eixo: longe disso não há traço, e o sorteio nem roda.
  if (abs(dot(p - (c + 0.5) * lado, perp)) > (0.17 * (abs(dir.x) + abs(dir.y)) + 0.025) * lado + ${FIO.meia} + px) return 0.0;
  float h = aguaHash(c + sal), vida = t / ${FIO.vida.toFixed(1)} + h * 7.0, vez = floor(vida), fase = vida - vez;
  float s = aguaHash(c + sal + vez * vec2(17.0, 31.0));
  if (s > ${FIO.parte}) return 0.0;
  s /= ${FIO.parte};
  vec2 q = p - (c + 0.5 + 0.34 * (vec2(s, fract(s * 9.7)) - 0.5)) * lado;
  float longo = lado * mix(0.14, 0.24, fract(s * 5.3)), u = (dot(q, dir) - min(vel * ${FIO.vida.toFixed(1)}, 2.0 * (0.33 * lado - longo)) * (fase - 0.5)) / longo;
  if (abs(u) >= 1.0) return 0.0;
  float v = dot(q, perp) + 0.05 * (fract(s * 3.1) - 0.5) * lado * u * u;
  return aguaTracoFino(v, 0.0, ${FIO.meia}, (1.0 - u * u) * smoothstep(0.0, 0.25, fase) * (1.0 - smoothstep(0.6, 1.0, fase)), px);
}
// Os dois juntos, longe da margem e só onde o traço cabe ('onde', de aguaTracoOnde).
float aguaFios(float margem, float onde, vec2 p, vec3 fluxo, float t, float px) {
  float rio = smoothstep(0.12, 0.3, fluxo.z) * smoothstep(0.3, 0.55, margem), l = length(fluxo.xy);
  if (rio * onde <= 0.0 || l < 1e-3) return 0.0;
  px = clamp(px * 0.7, 1e-4, 0.05);
  return ${FIO.forca} * rio * max(aguaFioDaCelula(p, fluxo.xy / l, fluxo.z, t, ${FIO.lado[0]}, 0.0, px), aguaFioDaCelula(p + 0.9, fluxo.xy / l, fluxo.z, t, ${FIO.lado[1]}, 53.0, px));
}
vec3 aguaCorDoTraco(vec3 luz) { return mix(luz, vec3(dot(luz, vec3(0.2126, 0.7152, 0.0722))), 0.75) * vec3(0.98, 1.05, 1.06); }
`;

/** A força dele sobre a cor da água. */
export const FORCA_DO_TRACO = 0.92;
