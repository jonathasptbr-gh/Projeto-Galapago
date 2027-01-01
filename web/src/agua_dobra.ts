/**
 * O RASTRO NOVO do Natural (docs/guias/agua.md#rastro-e-obstáculos): as duas dobras do V e as dos anéis, e a trilha de espuma
 * de quem nada. Sai com o traço branco, pela chave dele, e do mesmo jeito: quem calcula a água (`LACO_RASTRO`) acha a
 * distância até a crista e a força; quem compõe corta no pixel cheio, entorta o fundo, escurece e risca.
 */
import { CHAVE_DO_TRACO } from './agua_traco';

/** Meia largura da dobra (u), e onde corre o fio claro dela, do lado de fora. */
const MEIA = 0.11, FIO = 0.04;
/** O quanto se desenha de um lado e do outro da crista (u): é o que o alvo de 8 bits guarda. */
export const DOBRA_FAIXA = 0.22;
/** Meia largura da trilha ao nascer e o que ela abre por segundo (u, no porte 1), até quando (s) ela é cheia e quando some. */
const TRILHA = { meia: 0.26, abre: 0.1, cheia: 0.6, some: 3 };

/**
 * No programa que calcula a água. `aguaDobraJunta`: uma crista a `n` u (n > 0: por fora), de força `f`. Fica a mais perto,
 * e a fraca não apaga a forte. A força morre antes do fim da faixa, e a distância segue além dela: onde a escolhida troca
 * ou acaba, a distância salta, e o filtro do alvo riscaria um fio falso. `aguaCaminhoJunta`: o caminho dela a `d` u, com a idade e o porte.
 */
export const DECLARA_DOBRA = `#ifdef ${CHAVE_DO_TRACO}
float dobraN = -${DOBRA_FAIXA};
float dobraForca = 0.0;
float dobraNota = 0.0;
float trilhaForca = 0.0;
// Quanto ela cabe aqui; o resto é da espuma de sempre.
float dobraCabe = 0.0;
// O contorno do animal, à parte do das pedras: a trilha nasce encostada nele.
float tracoCorpo = 1.0;
// O que sobra dele para riscar: nadando, dá lugar à espuma e às dobras; devagar, na corrente mansa ou no raso, fica.
float tracoContorno = 1.0;
void aguaDobraJunta(float n, float f) {
  f = min(f, 1.0) * (1.0 - smoothstep(${(DOBRA_FAIXA - 0.05).toFixed(2)}, ${DOBRA_FAIXA}, abs(n)));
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
      // Perto do animal, só do meio dele para trás, no rumo do nado: o passo mais novo ainda está à frente dele.
      if (trilhaForca > 0.0) {
        vec2 doCorpo = (vAguaXZ - uAguaCriatura.xy) / max(uAguaCriatura.w, 0.1);
        trilhaForca *= max(1.0 - smoothstep(-0.2, 0.1, dot(doCorpo, uAguaNado.xy)), smoothstep(0.7, 1.1, length(doCorpo)));
      }
      // Rente ao corpo só a borda de fora: as de dentro se embolavam com o contorno dele.
      dobraForca *= smoothstep(0.02, 0.3, tracoObjeto) * mix(smoothstep(0.05, 0.3, tracoCorpo), 1.0, smoothstep(-0.06, 0.0, dobraN));
      float dobraFim = dobraCabe * (1.0 - 0.6 * vTurvoAgua) * smoothstep(0.05, 0.35, vMargemAgua) * smoothstep(0.05, 0.24, vProfAgua);
      trilhaForca *= dobraFim;
      dobraForca *= dobraFim;
      tracoObjeto = min(tracoObjeto, tracoContorno + trilhaForca);
#endif
`;

/**
 * `aguaRastro`: desvio do fundo (px da tela), quanto escurece e quanto é branco. `n`, `f`, `trilha`: os do alvo; `g`: o
 * que `n` anda em um pixel, nos dois rumos, e `px` o que o mundo anda (u), lidos fora de todo desvio. `corre`: a
 * corrente (rumo e u/s), que leva a espuma em duas fases que se revezam.
 */
export const GLSL_DOBRA = `// A espuma da trilha no ponto: fitas curvas em rede, que com a idade afinam, se rasgam e sobram em tufos.
float aguaFitas(vec2 p, float trilha, float px) {
  vec2 q = p + 0.16 * sin(p.yx * vec2(6.1, 5.3) + 1.8 * sin(p * vec2(2.7, 3.1)));
  vec2 rede = sin(q * vec2(12.5, 14.5) + 1.7 * sin(q.yx * vec2(5.1, 4.3)));
  vec2 tufo = sin(p * vec2(4.3, 5.1) + 1.5 * sin(p.yx * vec2(2.9, 3.5))), rasgo = sin(p * vec2(9.7, 10.3) + 2.0 * sin(p.yx * vec2(6.1, 5.3)));
  float velha = 1.05 - trilha, limiar = max(1.16 - 0.72 * trilha + velha * (0.35 * rasgo.x * rasgo.y - 0.5 * clamp(3.0 * tufo.x * tufo.y, -1.0, 1.0)), 0.42), m = 0.03 + 6.0 * px;
  return smoothstep(limiar - m, limiar + m, 1.0 - abs(rede.x * rede.y)) * smoothstep(0.0, 0.3, trilha);
}
vec4 aguaRastro(float n, float f, float trilha, vec2 g, float px, vec2 p, vec3 corre, float t) {
  vec4 r = vec4(0.0);
  if (f > 0.004) {
    float anda = length(g), gn = clamp(anda, 0.002, 0.05);
    // n é distância: não anda mais que o mundo (√2 px, com a vista girada). Se anda, é o filtro do alvo entre duas cristas que se cruzam, e ali não há fio.
    f *= 1.0 - smoothstep(1.5 * px, 2.2 * px, anda);
    float s = clamp(n / ${MEIA}, -1.0, 1.0), corpo = f * (1.0 - smoothstep(0.35, 1.0, abs(s)));
    // Um vinco macio: puxa o fundo para a crista de um lado e do outro, claro por fora e escuro por dentro.
    r.xy = g / (gn * gn) * sin(s * 3.1416) * corpo * 0.16;
    r.z = 0.26 * corpo * (1.0 - smoothstep(-0.7, 0.2, s));
    // O branco falha ao longo da crista, e no fim só sobram traços e arcos soltos; o vinco segue inteiro.
    float q = 0.5 + 0.5 * sin(p.x * 2.3 + p.y * 1.1 + 1.7 * sin(p.y * 1.9 - p.x * 0.7 + t * 0.25));
    float fio = 1.0 - smoothstep(0.006, 0.006 + 1.6 * gn, abs(n - ${FIO}));
    r.w = (corpo * 0.16 * smoothstep(-0.3, 0.5, s) + 0.13 * fio * min(3.0 * f, 1.0)) * smoothstep(0.75 - f, 1.15 - f, q);
  }
  if (trilha > 0.004) {
    float fase = fract(t / 3.0);
    vec2 anda = corre.xy * corre.z * 3.0, p0 = p - anda * (fase - 0.5), p1 = p - anda * (fract(fase + 0.5) - 0.5);
    r.w = max(r.w, corre.z > 0.05 ? mix(aguaFitas(p1 + 3.7, trilha, px), aguaFitas(p0, trilha, px), 1.0 - abs(2.0 * fase - 1.0)) : aguaFitas(p, trilha, px));
  }
  return r;
}
`;
