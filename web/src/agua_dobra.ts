/**
 * O RASTRO NOVO do Natural (docs/guias/agua.md#rastro-e-obstáculos): as duas dobras do V e as dos anéis, e a trilha de espuma
 * de quem nada. Sai com o traço branco, pela chave dele, e do mesmo jeito: quem calcula a água (`LACO_RASTRO`) acha a
 * distância até a crista e a força; quem compõe corta no pixel cheio, entorta o fundo, escurece e risca.
 */
import { CHAVE_DO_TRACO } from './agua_traco';
import { CAUSTICA_LADO } from './agua_caustica';

/** Meia largura da dobra (u): os fios ficam em ±isto. */
const MEIA = 0.11;
/** O quanto se desenha para dentro e para fora da crista (u); entre um e outro cabe no alvo de 8 bits. */
export const DOBRA_DENTRO = 0.42, DOBRA_FORA = 0.22;
/** A segunda dobra, só um fio fraco, por dentro da primeira (u). */
const SEGUNDA = 0.3;
/** Meia largura da trilha ao nascer e o que ela abre por segundo (u, no porte 1), até quando (s) ela é cheia e quando some. */
const TRILHA = { meia: 0.26, abre: 0.1, cheia: 0.6, some: 3 };
/** Repetições da textura de células por u, e quantos pontos dela cabem em 1 u. */
const CELULA = 0.42, PONTOS_POR_U = CELULA * CAUSTICA_LADO;

/**
 * No programa que calcula a água. `aguaDobraJunta`: uma crista a `n` u (n > 0: por fora), de força `f`. Fica a mais perto,
 * e a fraca não apaga a forte. A força morre antes do fim da faixa, e a distância segue além dela: onde a escolhida troca
 * ou acaba, a distância salta, e o filtro do alvo riscaria um fio falso. `aguaCaminhoJunta`: o caminho dela a `d` u, com a idade e o porte.
 */
export const DECLARA_DOBRA = `#ifdef ${CHAVE_DO_TRACO}
float dobraN = -${DOBRA_DENTRO};
float dobraForca = 0.0;
float dobraNota = 0.0;
float trilhaForca = 0.0;
// Quanto ela cabe aqui; o resto é da espuma de sempre.
float dobraCabe = 0.0;
// O contorno do animal, à parte do das pedras: a trilha nasce encostada nele.
float tracoCorpo = 1.0;
void aguaDobraJunta(float n, float f) {
  f = min(f, 1.0) * smoothstep(-${DOBRA_DENTRO}, -${(DOBRA_DENTRO - 0.06).toFixed(2)}, n) * (1.0 - smoothstep(${(DOBRA_FORA - 0.05).toFixed(2)}, ${DOBRA_FORA}, n));
  float nota = (f + 0.001) * (1.0 - 2.0 * abs(n));
  if (nota <= dobraNota) return;
  dobraNota = nota;
  dobraN = n;
  dobraForca = f;
}
void aguaCaminhoJunta(float d, float idade, float porte, float f) {
  float meia = (${TRILHA.meia} + ${TRILHA.abre} * idade) * porte;
  trilhaForca = max(trilhaForca, f * clamp((${TRILHA.some.toFixed(1)} - idade) / ${(TRILHA.some - TRILHA.cheia).toFixed(1)}, 0.0, 1.0) * (1.0 - smoothstep(0.35, 1.0, d / meia)));
}
#endif
`;

/**
 * Depois dos laços: a pedra e o tronco abrem um vão no rastro, a margem e a água rasa o acabam, e a trilha cobre o contorno do animal
 * por trás. `cabe`: onde ele existe (`aguaTracoOnde`).
 */
export const FECHA_DOBRA = `#ifdef ${CHAVE_DO_TRACO}
      trilhaForca *= smoothstep(0.0, 0.1, tracoCorpo) * smoothstep(0.2, 0.45, tracoObjeto);
      // Rente ao corpo só a borda de fora: as de dentro se embolavam com o contorno dele.
      dobraForca *= smoothstep(0.02, 0.3, tracoObjeto) * mix(smoothstep(0.05, 0.3, tracoCorpo), 1.0, smoothstep(-0.06, 0.0, dobraN));
      float dobraFim = dobraCabe * (1.0 - 0.6 * vTurvoAgua) * smoothstep(0.05, 0.35, vMargemAgua) * smoothstep(0.05, 0.24, vProfAgua);
      trilhaForca *= dobraFim;
      dobraForca *= dobraFim;
      tracoObjeto = min(tracoObjeto, tracoCorpo + trilhaForca);
#endif
`;

/**
 * `aguaRastro`: desvio do fundo (px da tela), quanto escurece e quanto é branco. `n`, `f`, `trilha`: os do alvo; `g`: o
 * que `n` anda em um pixel, nos dois rumos, e `px` o que o mundo anda (u), lidos fora de todo desvio. `corre`: a
 * corrente (rumo e u/s), que leva os cacos em duas fases que se revezam.
 */
export const GLSL_DOBRA = `// A espuma da trilha no ponto: as manchas, com furos, e os fios da rede, que só nelas são fortes.
float aguaCacos(vec2 p, float lod) {
  float mancha = 0.5 + 0.5 * sin(p.x * 7.3 + 2.0 * sin(p.y * 6.1)) * sin(p.y * 8.1 + 2.0 * sin(p.x * 5.3));
  return 0.35 * mancha + (0.15 + 0.95 * mancha) * textureLod(tAguaCaustica, p * ${CELULA} + 0.02 * vec2(sin(p.y * 9.0), sin(p.x * 8.0)), lod).r;
}
vec4 aguaRastro(float n, float f, float trilha, vec2 g, float px, vec2 p, vec3 corre, float t) {
  vec4 r = vec4(0.0);
  if (f > 0.004) {
    float anda = length(g), gn = clamp(anda, 0.002, 0.05), b = 1.6 * gn;
    // n é distância: não anda mais que o mundo (√2 px, com a vista girada). Se anda, é o filtro do alvo entre duas cristas que se cruzam, e ali não há fio.
    f *= 1.0 - smoothstep(1.5 * px, 2.2 * px, anda);
    float na = f * (1.0 - smoothstep(${MEIA} - gn, ${MEIA} + gn, abs(n)));
    // Um tubo d'água: puxa o fundo para a crista de um lado e do outro.
    r.xy = g / (gn * gn) * sin(clamp(n / ${MEIA}, -1.0, 1.0) * 3.1416) * na * 0.1;
    r.z = na * (0.16 + 0.2 * (1.0 - smoothstep(-0.06, 0.02, n)));
    // O fio de fora é o mais vivo; o de dentro e o da segunda dobra falham ao longo dela.
    float q = 0.5 + 0.5 * sin(p.x * 2.3 + p.y * 1.1 + 1.7 * sin(p.y * 1.9 - p.x * 0.7 + t * 0.25));
    float fora = 1.0 - smoothstep(0.012, 0.012 + b, abs(n - ${MEIA}));
    float dentro = 1.0 - smoothstep(0.005, 0.005 + b, abs(n + ${MEIA}));
    float segunda = 1.0 - smoothstep(0.004, 0.004 + b, abs(n + ${SEGUNDA}));
    r.w = f * max(fora * (0.5 + 0.5 * q), max(dentro * (0.3 + 0.3 * q), 0.3 * segunda * q));
  }
  if (trilha > 0.004) {
    float lod = log2(max(px * ${PONTOS_POR_U.toFixed(1)}, 1.0)), fase = fract(t / 3.0);
    vec2 anda = corre.xy * corre.z * 3.0, p0 = p - anda * (fase - 0.5), p1 = p - anda * (fract(fase + 0.5) - 0.5);
    float cacos = corre.z > 0.05 ? mix(aguaCacos(p1 + 3.7, lod), aguaCacos(p0, lod), 1.0 - abs(2.0 * fase - 1.0)) : aguaCacos(p, lod);
    // Perto dela quase cheia; depois os furos crescem, sobram os fios, e eles somem.
    float caco = cacos + trilha, m = 0.06 + 2.0 * px;
    r.w = max(r.w, smoothstep(1.12 - m, 1.12 + m, caco) * smoothstep(0.0, 0.12, trilha));
  }
  return r;
}
`;
