import * as THREE from 'three';

/**
 * DS7 — O RAIO DO REFLEXO EM MEIA RESOLUÇÃO (guia em `docs/guias/agua.md#reflexo`; contra o raio andado em cada
 * pixel, em `e2e/agua_raio.spec.mjs`).
 *
 * Antes da primeira lâmina do quadro, as que refletem a cena (rios e lagos) são desenhadas num alvo com metade do lado da tela, por um
 * material que só anda o raio e guarda a DISTÂNCIA do acerto, não a cor. O pixel da tela lê as quatro distâncias em
 * volta, confere a melhor na profundidade dele e lê a cor da cena no ponto dele: a cor do que se
 * reflete sai na resolução da tela; a silhueta mais fina que o bloco engrossa.
 */
export const REDUCAO_DO_RAIO = 2;
/** Maior distância que o alvo guarda (u), em dois canais de 8 bits; acima do alcance de `MODOS_REFLEXO`. */
export const DISTANCIA_MAX_DO_RAIO = 16;
/** Vizinhos cuja distância difere menos que isto (u) são da mesma superfície, e o pixel usa a média deles. */
const MESMA_SUPERFICIE = 0.25;
/** Quantas superfícies diferentes entre os vizinhos o pixel confere antes de ficar com o céu. */
const TENTATIVAS = 2;
/**
 * Em volta da distância do vizinho o pixel anda o raio de novo, em passos menores que uma folha rasa na tela: tantos
 * passos, de tantos px, e tantas metades no que troca de lado. Um trecho que já começa dentro do objeto só vê a saída.
 */
const PASSOS_DO_VIZINHO = 4;
const PASSO_DO_VIZINHO = 1.5;
/** O passo (px) na câmera próxima: na perspectiva os vizinhos divergem mais, e o reflexo fino sairia picotado. */
const PASSO_NA_PERSPECTIVA = 3;
const REFINO_DO_VIZINHO = 2;
/** Folga da profundidade (0..1) ao dizer que a cena não cobre a água: o viés da lâmina e a inclinação dela no bloco. */
const FOLGA_VISIVEL = 2e-4;

export const raioDaAgua = {
  tAguaRaio: { value: null as THREE.Texture | null },
};
/** Só na medição (etapa `agua-raio` do TESTE DE GPU): vale o raio do quadro anterior, igual com o jogo parado. */
export const raioGuardado = { ligado: false };

/**
 * O raio parte do centro de um pixel da tela, o do canto do bloco. Do meio do bloco, a leitura da profundidade cairia
 * na divisa de quatro pixels e arredondaria sempre para o mesmo lado. Numa tela de lado ímpar o alvo sobra meio
 * bloco, e a conta o desconta. Pede `uAguaTela`.
 */
export const VERTICE_DO_RAIO = /* glsl */`
  gl_Position.xy = ((gl_Position.xy + gl_Position.w) * uAguaTela + ${REDUCAO_DO_RAIO - 1}.0 * gl_Position.w)
    / (ceil(uAguaTela / ${REDUCAO_DO_RAIO}.0) * ${REDUCAO_DO_RAIO}.0) - gl_Position.w;`;

/**
 * O refino deixa o acerto rente à borda do objeto. Arredondada para trás, a distância cai do lado de fora, o pixel a
 * recusa, e o reflexo sai com furos de 2 em 2 px: guarda-se sempre de um a dois degraus (0,2 a 0,5 mm) adiante.
 */
const DEGRAUS_ADIANTE = 2;

/** Só no passe do raio: guardar a distância e pular a água que a cena cobre. Pede `tAguaProf`. */
export const GLSL_GUARDAR_RAIO = /* glsl */`
vec4 aguaGuardarRaio(float t) {
  float n = t > 0.0 ? min(floor(t / ${DISTANCIA_MAX_DO_RAIO}.0 * 65535.0) + ${DEGRAUS_ADIANTE}.0, 65535.0) : 0.0;
  return vec4(floor(n / 256.0), mod(n, 256.0), 0.0, 255.0) / 255.0;
}
// Algum dos pixels da tela neste ponto mostra a água?
bool aguaAparece() {
  ivec2 o = ivec2(gl_FragCoord.xy) * ${REDUCAO_DO_RAIO}, fim = textureSize(tAguaProf, 0) - 1;
  for (int k = 0; k < ${REDUCAO_DO_RAIO * REDUCAO_DO_RAIO}; k++)
    if (texelFetch(tAguaProf, min(o + ivec2(k % ${REDUCAO_DO_RAIO}, k / ${REDUCAO_DO_RAIO}), fim), 0).x >= gl_FragCoord.z - ${FOLGA_VISIVEL}) return true;
  return false;
}
`;

/** Na lâmina: o reflexo do pixel, pelas distâncias em volta. Pede `aguaRaioNaTela`, `aguaNaTela`, `aguaProfCena` e `aguaCorDoAcerto`. */
export const GLSL_LER_RAIO = /* glsl */`
uniform sampler2D tAguaRaio;
float aguaDistancia(ivec2 p, ivec2 fim) {
  vec2 c = floor(texelFetch(tAguaRaio, clamp(p, ivec2(0), fim), 0).xy * 255.0 + 0.5);
  return (c.x * 256.0 + c.y) * ${(DISTANCIA_MAX_DO_RAIO / 65535).toExponential(8)};
}
// O ponto do raio está atrás do que a cena mostra ali? prof é a profundidade da cena.
bool aguaAtras(vec3 ponto, out float prof) {
  vec3 s = aguaNaTela(ponto);
  prof = aguaProfCena(s.xy * 0.5 + 0.5);
  return s.z - prof > 0.015;
}
// O acerto deste pixel perto da distância t do vizinho. O do reflexo de uma borda anda com o pixel: sem refinar
// aqui, metade deles cairia logo fora do objeto.
vec4 aguaAcertoPerto(vec3 origem, vec3 s0, vec3 ds, float t) {
  // O quanto o raio anda na tela por u: na perspectiva (aguaNaTela), a derivada no ponto.
  vec2 anda = ds.xy;
  float px = ${PASSO_DO_VIZINHO.toFixed(2)};
  if (uAguaOlho > 0.0) {
    vec3 s = s0 + ds * t;
    anda = (ds.xy * s.z - s.xy * ds.z) * uAguaOlho / max(s.z * s.z, 1e-4);
    px = ${PASSO_NA_PERSPECTIVA.toFixed(2)};
  }
  float passo = px / max(length(anda * uAguaTela) * 0.5, 1e-3);
  float ant = max(t - ${(PASSOS_DO_VIZINHO / 2).toFixed(1)} * passo, 0.04), prof;
  bool atrasAnt = aguaAtras(s0 + ds * ant, prof);
  for (int k = 0; k < ${PASSOS_DO_VIZINHO}; k++) {
    float aqui = ant + passo;
    bool atras = aguaAtras(s0 + ds * aqui, prof);
    if (atras != atrasAnt) {
      float lo = ant, hi = aqui;
      for (int m = 0; m < ${REFINO_DO_VIZINHO}; m++) {
        float meio = 0.5 * (lo + hi), profMeio;
        if (aguaAtras(s0 + ds * meio, profMeio) == atrasAnt) lo = meio;
        else {
          hi = meio;
          prof = profMeio;
        }
      }
      vec4 cor = aguaCorDoAcerto(origem, s0, ds, hi, prof);
      if (cor.a > 0.0) return cor;
    }
    ant = aqui;
    atrasAnt = atras;
  }
  return vec4(0.0);
}
vec4 aguaReflexoTela(vec3 origem, vec3 dir) {
  // Cada distância é a do pixel do canto do bloco dela (VERTICE_DO_RAIO).
  vec2 p = (gl_FragCoord.xy - 0.5) / ${REDUCAO_DO_RAIO}.0;
  // Quase toda a água aberta: nenhum raio em volta acertou, e uma leitura filtrada já diz.
  if (dot(textureLod(tAguaRaio, (p + 0.5) / vec2(textureSize(tAguaRaio, 0)), 0.0).xy, vec2(1.0)) < 5e-4) return vec4(0.0);
  vec3 s0, ds;
  aguaRaioNaTela(origem, dir, s0, ds);
  ivec2 fim = textureSize(tAguaRaio, 0) - 1, b = ivec2(floor(p));
  vec2 f = fract(p);
  vec4 t;
  t.x = aguaDistancia(b, fim);
  // O pixel de onde o raio partiu: a distância é a dele. Recusada por um fio, procura o acerto ali perto.
  if (f.x + f.y < 0.25) {
    if (t.x <= 0.0) return vec4(0.0);
    float prof;
    aguaAtras(s0 + ds * t.x, prof);
    vec4 cor = aguaCorDoAcerto(origem, s0, ds, t.x, prof);
    return cor.a > 0.0 ? cor : aguaAcertoPerto(origem, s0, ds, t.x);
  }
  t.yzw = vec3(aguaDistancia(b + ivec2(1, 0), fim), aguaDistancia(b + ivec2(0, 1), fim), aguaDistancia(b + ivec2(1, 1), fim));
  // O peso de cada vizinho; zero onde o raio dele não acertou nada.
  vec4 peso = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * step(vec4(1e-3), t);
  for (int k = 0; k < ${TENTATIVAS}; k++) {
    float maior = max(max(peso.x, peso.y), max(peso.z, peso.w));
    if (maior <= 0.0) break;
    float perto = peso.x == maior ? t.x : peso.y == maior ? t.y : peso.z == maior ? t.z : t.w;
    vec4 iguais = step(abs(t - perto), vec4(${MESMA_SUPERFICIE}));
    vec4 deles = peso * iguais;
    vec4 cor = aguaAcertoPerto(origem, s0, ds, dot(deles, t) / dot(deles, vec4(1.0)));
    if (cor.a > 0.0) return cor;
    peso *= 1.0 - iguais;
  }
  return vec4(0.0);
}
`;

let alvo: THREE.WebGLRenderTarget | null = null;
const _limpo = new THREE.Color();

/** O material do raio de cada lâmina; `null` = não é água ou não reflete a cena. */
type MaterialDe = (m: THREE.Material) => THREE.Material | null;

/** Alguma lâmina do quadro (a lista que o three está desenhando) anda o raio? */
export function algumaComRaio(renderer: THREE.WebGLRenderer, cena: THREE.Scene, materialDe: MaterialDe): boolean {
  return renderer.renderLists.get(cena, 0).transparent.some(({ material }) => !!material && !!materialDe(material));
}

/**
 * Desenha o raio das lâminas do quadro (as da lista que o three está desenhando) no alvo reduzido de uma tela
 * `w`×`h`.
 * Troca o alvo do desenho: quem chama religa o da cena.
 */
export function desenharRaioDaAgua(
  renderer: THREE.WebGLRenderer, cena: THREE.Scene, camera: THREE.Camera, w: number, h: number,
  materialDe: MaterialDe,
): void {
  alvo ??= new THREE.WebGLRenderTarget(1, 1, {
    format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false,
    // O filtro serve à leitura que diz "ninguém em volta acertou"; as distâncias se leem por texel.
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  const lado = Math.ceil(w / REDUCAO_DO_RAIO), altura = Math.ceil(h / REDUCAO_DO_RAIO);
  if (raioGuardado.ligado && raioDaAgua.tAguaRaio.value && alvo.width === lado && alvo.height === altura) return;
  alvo.setSize(lado, altura);
  raioDaAgua.tAguaRaio.value = alvo.texture;
  renderer.setRenderTarget(alvo);
  renderer.getClearColor(_limpo);
  const alfa = renderer.getClearAlpha();
  renderer.setClearColor(0, 0);
  renderer.clear(true, false, false);
  renderer.setClearColor(_limpo, alfa);
  // Direto, sem `render`: isto roda no meio do desenho da cena (`onBeforeRender` da água).
  for (const { object, geometry, material, group } of renderer.renderLists.get(cena, 0).transparent) {
    const raio = material && materialDe(material);
    if (!raio || !geometry) continue;
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    renderer.renderBufferDirect(camera, cena, geometry, raio, object, group as unknown as THREE.GeometryGroup);
  }
}
