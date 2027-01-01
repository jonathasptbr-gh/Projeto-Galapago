/**
 * A COR DA ÁGUA E A FUNDURA QUE SE VÊ (docs/guias/agua.md#corpo-e-fundo), no Natural. O lago é raso, mas a água o pinta
 * fundo: `aguaAMais` soma à fundura de verdade um tanto em manchas largas. Esse tanto é só do LEITO. O que está acima dele
 * (a peça do fundo, a perna, a pedra da margem) diz no alfa da cena quanto o perde, e quem compõe o desconta
 * (`aguaAcimaDoLeito`): sem isso o vermelho de tudo sumiria a um palmo da tona, e o tronco sairia verde.
 */

/**
 * O alfa da cena diz à água o que há atrás dela. Abaixo de 0,5 a onda o entorta: `ALFA_LEITO`, o chão do fundo. Acima, fica no
 * lugar: `ALFA_CHAO`, o chão que a cheia cobre, que se vê tão fundo quanto o leito ao lado, e 1, tudo
 * o que não é chão.
 */
export const ALFA_LEITO = 0.25, ALFA_CHAO = 0.6;
/** Abaixo disto é chão: o alfa da cena tem 8 bits e volta com esta folga. */
export const ACIMA_MINIMO = 0.01;
/** Da altura 0 (o leito) à tona, a peça do fundo sobe este tanto no alfa. A soma fica abaixo de 0,5: a onda ainda a entorta. */
export const ALFA_DA_PECA = 0.23;
/** A fundura (u) que se vê em que o corpo da água chega à cor funda. */
const COR_FUNDA = 1.25;
/** A luz com que a lâmina acende o corpo da água, na conta de quem não tem a luz dela. */
const LUZ_DO_CORPO = 0.8;

/**
 * `aguaCores`: a cor da água do lugar. `tinta` é quanto ela tem de lodo e de folhas (`fundosEm`), e o resto é a clara.
 * Devolve a rasa, a funda e a absorção, uma por coluna. `aguaCorpo`: a cor do corpo à fundura que se vê, e
 * `aguaCorpoAceso`, com a turva e a luz.
 */
export const GLSL_CORES_DA_AGUA = `uniform vec3 uAguaRasa;
uniform vec3 uAguaFunda;
uniform vec3 uAguaAbsorcao;
uniform mat3 uAguaLodo;
uniform mat3 uAguaFolhas;
// No lago fundo de verdade ela quase some, mas nunca cai mais do que a fundura sobe: o fundo não sai mais claro que o raso ao lado.
float aguaAMais(float p, vec2 xz) {
  float m = 0.5 + 0.3 * sin(xz.x * 0.52 + xz.y * 0.31 + 1.4 * sin(xz.y * 0.37 - xz.x * 0.19)) + 0.2 * sin(xz.y * 0.83 - xz.x * 0.47 + 1.1 * sin(xz.x * 0.61));
  return smoothstep(0.06, 0.32, p) * (1.0 - 0.8 * smoothstep(0.35, 1.6, p)) * mix(0.2, 0.95, clamp(m, 0.0, 1.0));
}
mat3 aguaCores(vec2 tinta) {
  return mat3(uAguaRasa, uAguaFunda, uAguaAbsorcao) * (1.0 - tinta.x - tinta.y) + uAguaLodo * tinta.x + uAguaFolhas * tinta.y;
}
vec3 aguaCorpo(mat3 cores, float funda) { return mix(cores[0], cores[1], clamp(funda / ${COR_FUNDA}, 0.0, 1.0)); }
vec3 aguaCorpoAceso(mat3 cores, float funda, vec3 turva, float turvo, vec3 luz) { return mix(aguaCorpo(cores, funda), turva, turvo) * luz * ${LUZ_DO_CORPO}; }
`;

/**
 * Quem compõe. `aguaAtras`: a cor da cena atrás da água e o alfa dela. Só o que a onda entorta se desvia, e o alfa do desviado
 * vem sem filtro: a mistura do leito com o objeto ao lado se leria como uma peça perto da tona, um fio claro em volta dele.
 * `aguaAcimaDoLeito`: `fundo` é essa cor, `some`, o que a fundura a mais absorve, e `corpo`, a cor da água. O resultado passa de
 * zero para baixo no que é escuro, e é o certo: a água por cima ainda soma a dela.
 */
export const GLSL_ACIMA_DO_LEITO = `vec4 aguaAtras(sampler2D cena, vec2 tela, vec2 uv, vec2 desvio) {
  vec4 aqui = texture2D(cena, uv), la = texture2D(cena, uv + desvio);
  float alfa = texelFetch(cena, ivec2(clamp(uv + desvio, vec2(0.0), vec2(0.9999)) * tela), 0).a;
  return max(aqui.a, max(la.a, alfa)) < 0.5 ? vec4(la.rgb, alfa) : aqui;
}
float aguaAcima(float alfa) { return alfa < 0.5 ? clamp((alfa - ${ALFA_LEITO}) / ${ALFA_DA_PECA}, 0.0, 1.0) : clamp((alfa - ${ALFA_CHAO}) / ${(1 - ALFA_CHAO).toFixed(1)}, 0.0, 1.0); }
vec3 aguaAcimaDoLeito(vec3 fundo, float acima, vec3 some, vec3 corpo) {
  vec3 razao = exp(some * acima);
  return fundo * razao - corpo * (razao - 1.0);
}
`;
