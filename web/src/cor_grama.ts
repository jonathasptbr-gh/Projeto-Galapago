/**
 * A COR DO GRAMADO, uma conta só para a lâmina, o piso debaixo dela, a lama
 * que sobe entre as lâminas e o que o vento levanta. Só texto de shader: não
 * importa nada, para o chão e a grama lerem daqui sem ciclo.
 */

/** LC5: a sombra do bosque (`sim/mapa/mata_zonas`) no tom da grama: abaixo de 0 ela escurece, sempre verde. */
const CHAO_DO_BOSQUE = 'mix(vec3(1.0), vec3(0.42, 0.52, 0.4), clamp(-vQuente, 0.0, 1.0))';
/** A mancha quente/fria da grama sobre a cor `cor`, com a sombra do bosque. */
export const tingirGrama = (cor: string): string => `      ${cor} *= mix(vec3(1.0), estiloTinta(max(vQuente, 0.0)), uGramaMatiz) * ${CHAO_DO_BOSQUE};`;

/** O tom do cartão pintado, na média: a cor sem lâmina o desconta. */
const LAMINA_FUNDO_TOM = 0.85;

/** Os uniforms que `GLSL_COR_MEDIA_GRAMA` lê: os da grama, que o chão recebe por referência. */
export const UNIFORMES_COR_MEDIA = ['uGramaA', 'uGramaB', 'uGramaVariacao', 'uGramaMatiz', 'uGramaBaseTom', 'uGramaBaseCor', 'uGramaPontaTom'] as const;

/**
 * A cor do gramado num lugar, sem a lâmina: a mancha e o bosque de lá (`vQuente`,
 * o `aEstilo.x` dos fios), o tufo `sorte` e o ponto `altura` do gradiente. Pede
 * os uniforms da grama e `GLSL_ESTILO_CHAO` antes. Também pinta o que o vento do
 * pulo levanta (`ar_vento_view`).
 */
export const GLSL_COR_MEDIA_GRAMA = `vec3 corMediaDaGrama(float vQuente, float sorte, float altura) {
      vec3 cor = mix(uGramaA, uGramaB, 0.5 + (sorte - 0.5) * uGramaVariacao);
${tingirGrama('cor')}
      cor *= mix(uGramaBaseTom * mix(vec3(1.0), uGramaBaseCor, uGramaMatiz), vec3(uGramaPontaTom), altura);
      cor *= ${LAMINA_FUNDO_TOM.toFixed(3)} * mix(1.0, 0.93, uGramaVariacao);
      return cor;
}
`;

/** A que altura da lâmina o piso do gramado tira a cor. */
const PISO_DO_GRAMADO = 0.3;
/** `corDoPiso`: a cor do chão sob a grama, a mesma no chão e na casca de lama. Pede `GLSL_ESTILO_CHAO` antes. */
export const GLSL_COR_DO_PISO = `uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaVariacao;
uniform float uGramaMatiz;
uniform float uGramaBaseTom;
uniform vec3 uGramaBaseCor;
uniform float uGramaPontaTom;
${GLSL_COR_MEDIA_GRAMA}
vec3 corDoPiso(float quente, vec2 xz) {
  return corMediaDaGrama(quente, 0.5, ${PISO_DO_GRAMADO.toFixed(2)}) * corDoCampo(estiloCampo(xz));
}
`;
