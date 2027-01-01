/**
 * O RASTRO NOVO do Natural (docs/guias/agua.md#rastro-e-obstáculos): as duas dobras do V e as dos anéis, e a trilha de espuma
 * de quem nada. Sai com o traço branco, pela chave dele, e do mesmo jeito: quem calcula a água (`LACO_RASTRO`) acha a
 * distância até a crista e a força; quem compõe corta no pixel cheio, entorta o fundo, escurece e risca.
 */
import { CHAVE_DO_TRACO } from './agua_traco';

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
export const GLSL_DOBRA = `// Onda de bico (-1 a 1): os cantos dela fazem o recorte da espuma.
vec2 aguaBico(vec2 v) { return abs(fract(v) - 0.5) * 4.0 - 1.0; }
// A espuma da trilha no ponto: manchas cheias com furos e pontas; com a idade sobram pernas em zigue-zague e riscos soltos.
float aguaFitas(vec2 p, float trilha, float px) {
  vec2 q = p + 0.10 * aguaBico(p.yx * vec2(1.35, 1.15) + 0.12 * sin(p * vec2(3.1, 2.7)));
  q += 0.045 * aguaBico(q.yx * vec2(3.7, 3.1) + 0.3);
  // Duas famílias de pernas, tortas entre si; a segunda é mais fina, e some antes.
  vec2 perna = abs(aguaBico(vec2(q.x * 2.15 + q.y * 0.7, q.y * 2.3 - q.x * 0.85))) + vec2(0.0, 0.30 - 0.16 * trilha);
  // A largura delas: mancha onde engorda, fio entre uma e outra, nada nos vãos entre os tufos.
  vec2 gordo = sin(q * vec2(5.3, 6.1) + 1.6 * sin(q.yx * vec2(3.3, 2.9))), tufo = sin(p * vec2(3.1, 3.7) + 1.5 * sin(p.yx * vec2(2.3, 2.7)));
  vec2 dente = aguaBico(q * vec2(4.6, 4.1) + 0.35 * q.yx);
  float largo = -0.25 + 0.27 * trilha + 0.60 * trilha * trilha + (0.30 + 0.45 * trilha) * smoothstep(0.05, 0.5, gordo.x * gordo.y) + (0.5 - 0.25 * trilha) * tufo.x * tufo.y;
  float dentro = largo + 0.12 * (dente.x + dente.y) * (0.3 + trilha) - min(perna.x, perna.y) - 0.3 * (1.0 - smoothstep(0.0, 0.2, trilha)), m = 0.01 + 6.0 * px;
  // Aqui e ali a água transparece nas grossas.
  return smoothstep(-m, m, dentro) * (1.0 - 0.05 * smoothstep(-0.2, 1.0, gordo.x) * smoothstep(0.0, 0.5, dentro)) * smoothstep(0.0, 0.06, trilha);
}
vec4 aguaRastro(float n, float f, float trilha, vec2 g, float px, vec2 p, vec3 corre, float t) {
  vec4 r = vec4(0.0);
  if (f > 0.004) {
    float anda = length(g), gn = clamp(anda, 0.002, 0.05);
    // n é distância: não anda mais que o mundo (√2 px, com a vista girada). Se anda, é o filtro do alvo entre duas cristas que se cruzam, e ali não há fio.
    f *= 1.0 - smoothstep(1.5 * px, 2.2 * px, anda);
    // Ao longo da crista, devagar: onde o vidro abre num olho comprido, e onde cada fio falha.
    vec2 v = sin(p * vec2(2.3, 2.6) + 1.4 * sin(p.yx * vec2(1.5, 1.3) + vec2(0.2, -0.15) * t)), u = sin(p.yx * vec2(3.9, 3.4) + 1.3 * v);
    vec2 treme = sin(p * vec2(9.3, 8.1) + 2.0 * u);
    float meio = n + 0.018 * v.y + 0.006 * treme.x, abre = 0.006 + 0.027 * (v.x + v.y) + 0.006 * (u.y + treme.y), olho = abs(meio) - abre;
    float forca = min(1.6 * f, 1.0);
    // Dentro da faixa o fundo se dobra, como por um vidro grosso.
    r.xy = g / (gn * gn) * sin(n * 21.0) * forca * 0.10 * (1.0 - smoothstep(0.11, 0.16, abs(n)));
    float dentro = 1.0 - smoothstep(-0.02, 0.01, olho);
    r.z = forca * ((0.15 + 0.07 * u.x) * dentro + 0.09 * (1.0 - smoothstep(0.03, 0.12, abs(meio + 0.02))));
    // Fios de um pixel: a volta do olho e dois por fora, cada um com as suas falhas.
    vec3 fio = 1.0 - smoothstep(vec3(0.4 * gn), vec3(1.5 * gn), abs(vec3(olho, meio - 0.095 - 0.015 * u.x, meio + 0.1 + 0.015 * u.y)));
    // De longe o pixel engorda o fio: clareia menos.
    fio *= clamp(0.014 / gn, 0.4, 1.0) * vec3(0.28, 0.2, 0.16) * smoothstep(-0.1, 0.7, vec3(0.6 + u.y, u.x, u.y + v.x));
    // Onde o olho fecha, uma névoa clara.
    float nevoa = 0.10 * (1.0 - smoothstep(0.0, 0.07, abs(meio))) * (1.0 - dentro);
    r.w = forca * max(nevoa, max(fio.x, max(fio.y, fio.z)));
  }
  if (trilha > 0.004) {
    float fase = fract(t / 3.0), a = 1.0 - abs(2.0 * fase - 1.0), b = 1.0 - a;
    vec2 anda = corre.xy * corre.z * 3.0, p0 = p - anda * (fase - 0.5), p1 = p - anda * (fract(fase + 0.5) - 0.5);
    // Na corrente, cada fase se abre e se fecha como a espuma envelhece: o branco segue cheio, sem uma fase cinza sobre a outra.
    r.w = max(r.w, corre.z > 0.05 ? max(aguaFitas(p1 + 3.7, trilha * b * (1.65 - 0.65 * b), px), aguaFitas(p0, trilha * a * (1.65 - 0.65 * a), px)) : aguaFitas(p, trilha, px));
  }
  return r;
}
`;
