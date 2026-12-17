/**
 * SOPRO DO BOTE (B38, operador 2026-12-17) — LÓGICA PURA.
 *
 * Com a habilidade VENTO, o bote solta uma rajada LOCAL visível: uma onda que
 * sai da linha do bote (da decolagem ao pouso) e corre para fora, dobrando a
 * grama e balançando arbustos e copas por perto, e some em ~1,6 s.
 *
 * Por que precisa disto: as fontes do bote (`Vento.adicionarFonte`) só entram
 * no campo da CPU (`Vento.vetor`: fogo, partículas); os materiais da grama, da
 * flora e das copas leem só as bandas, as brisas e a força de fundo
 * (`sim/vento_porte`). Por isso o bote "a 2,2" nunca mexeu nada na tela.
 *
 * O desenho lê DOIS `vec4` (`uSopro`), que o `main` enche a cada quadro:
 * `[0] = (ax, az, bx, bz)` — a linha do bote (m, coordenadas da cena) e
 * `[1] = (idade s, força, alcance m, 0)` — força 0: sem sopro. O empurrão
 * num ponto é RADIAL a partir da linha (para fora dela), na crista da onda
 * (que anda a `SOPRO_VELOCIDADE`) com um pequeno retorno atrás (o balanço de
 * volta), caindo com a idade e com a distância. O shader repete a conta de
 * `soproEm` com os mesmos números (`GLSL_SOPRO`, dentro do `GLSL_VENTO_PORTE`).
 * Custo: dois uniformes e, fora do alcance ou sem sopro, um teste por vértice.
 */

/** Velocidade (m/s) da crista da onda, a partir da linha do bote. */
export const SOPRO_VELOCIDADE = 3.2;
/** Meia largura (m) da crista. */
export const SOPRO_CRISTA = 0.9;
/** Vida (s) do sopro: some de vez aqui (começa a sumir em 35% dela). */
export const SOPRO_VIDA = 1.7;
/** Alcance (m) a partir da linha: nada além disto (começa a cair em 55%). */
export const SOPRO_ALCANCE = 5.5;
/** O balanço de volta atrás da crista (fração da crista) e a distância dele (m). */
export const SOPRO_VOLTA = 0.35;
export const SOPRO_VOLTA_ATRAS = 1.3;
/** Ponta da planta: deslocamento por (força × altura), e o teto (fração da altura). */
export const SOPRO_PONTA = 0.3;
export const SOPRO_PONTA_TETO = 0.85;
/** Copa da árvore: deslocamento (u) por força, e o teto (u). */
export const SOPRO_COPA = 0.25;
export const SOPRO_COPA_TETO = 0.8;
/**
 * B41 (operador, 2026-12-17: "as árvores saltam para o lado"): a copa e o
 * tronco respondem como mola amortecida à crista que passa — período (s),
 * amortecimento e entrada (s, a curva começa parada): o pico vem ~0,5 s
 * depois da crista, volta devagar com um balanço pequeno do outro lado
 * (~20 %) e assenta em ~3 s.
 */
export const SOPRO_ARVORE_PERIODO = 2.4;
export const SOPRO_ARVORE_AMORTECE = 0.45;
export const SOPRO_ARVORE_ENTRADA = 0.45;
/** As folhas: mais rápidas (pico em ~0,25 s: reagem antes) e um pouco mais soltas que a copa. */
export const SOPRO_FOLHAS_PERIODO = 1.1;
export const SOPRO_FOLHAS_AMORTECE = 0.35;
export const SOPRO_FOLHAS_ENTRADA = 0.25;
/** Deslocamento a mais das folhas (u por força), por cima da copa. */
export const SOPRO_FOLHAS = 0.09;
/**
 * B41: o uniforme do sopro vive mais que a onda da grama (`SOPRO_VIDA`), para
 * a árvore ter tempo de voltar: a crista chega a 4 m em ~1,25 s e a mola
 * assenta ~3 s depois. A grama e o resto leem `soproEm`, que some em
 * `SOPRO_VIDA` como antes.
 */
export const SOPRO_VIDA_ARVORE = 4.6;
/** Teto (u) do a-mais das folhas. */
export const SOPRO_FOLHAS_TETO = 0.3;

export interface Mola { a: number; wd: number; entrada: number; pico: number }

/** A mola (período, amortecimento, entrada) com o pico medido, para a curva ir a 1. */
function criarMola(periodo: number, amortece: number, entrada: number): Mola {
  const w0 = (2 * Math.PI) / periodo;
  const a = amortece * w0;
  const wd = w0 * Math.sqrt(1 - amortece * amortece);
  let pico = 0;
  for (let t = 0; t < periodo; t += periodo / 2000) pico = Math.max(pico, liso(0, entrada, t) * Math.exp(-a * t) * Math.sin(wd * t));
  return { a, wd, entrada, pico };
}

/** A resposta (pico 1) da mola `tau` s depois da crista: começa parada, sobe, volta e assenta. */
export function respostaDaMola(tau: number, periodo: number, amortece: number, entrada: number): number {
  if (!(tau > 0)) return 0;
  const m = criarMola(periodo, amortece, entrada);
  // (só para os testes: o jogo usa as molas já medidas, `soproElasticoEm`)
  return (liso(0, entrada, tau) * Math.exp(-m.a * tau) * Math.sin(m.wd * tau)) / m.pico;
}

const liso = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Enche `saida` (8 números, os dois `vec4` de `uSopro`) com o sopro de agora:
 * a linha de `a` a `b` (m), a `idade` (s) e a `forca`. Sem sopro (idade além
 * da vida, força ≤ 0 ou algum número inválido): força 0.
 */
export function dadosDoSopro(
  saida: Float32Array,
  a: { x: number; y: number },
  b: { x: number; y: number },
  idade: number,
  forca: number
): void {
  saida.fill(0);
  const ok = [a.x, a.y, b.x, b.y, idade, forca].every(Number.isFinite);
  // B41: vive até `SOPRO_VIDA_ARVORE` (a mola da árvore volta); a onda some em `SOPRO_VIDA`.
  if (!ok || forca <= 0 || idade < 0 || idade >= SOPRO_VIDA_ARVORE) return;
  saida[0] = a.x;
  saida[1] = a.y;
  saida[2] = b.x;
  saida[3] = b.y;
  saida[4] = idade;
  saida[5] = forca;
  saida[6] = SOPRO_ALCANCE;
}

/**
 * O empurrão (vetor xz, adimensional: força × forma da onda) do sopro no
 * ponto (x, z) do mundo. Para fora da linha; zero sem sopro ou fora do alcance.
 */
export function soproEm(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA) return { x: 0, z: 0 };
  const abx = d[2] - d[0];
  const abz = d[3] - d[1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = Math.min(1, Math.max(0, ((x - d[0]) * abx + (z - d[1]) * abz) / l2));
  const dx = x - (d[0] + abx * t);
  const dz = z - (d[1] + abz * t);
  const r = Math.hypot(dx, dz);
  if (r > alcance || r < 1e-3) return { x: 0, z: 0 };
  const frente = idade * SOPRO_VELOCIDADE;
  const q = (r - frente) / SOPRO_CRISTA;
  const q2 = (r - frente + SOPRO_VOLTA_ATRAS) / SOPRO_CRISTA;
  const onda = Math.exp(-q * q) - SOPRO_VOLTA * Math.exp(-q2 * q2);
  const k = forca * onda * (1 - liso(0.35 * SOPRO_VIDA, SOPRO_VIDA, idade)) * (1 - liso(0.55 * alcance, alcance, r));
  return { x: (dx / r) * k, z: (dz / r) * k };
}

/** O deslocamento (m) da ponta de uma planta de `altura` m pelo sopro (com o teto). */
export function soproNaPonta(d: ArrayLike<number>, x: number, z: number, altura: number): { x: number; z: number } {
  const s = soproEm(d, x, z);
  const h = Math.max(altura, 0.05);
  let px = s.x * SOPRO_PONTA * h;
  let pz = s.z * SOPRO_PONTA * h;
  const l = Math.hypot(px, pz);
  const teto = SOPRO_PONTA_TETO * h;
  if (l > teto) {
    px *= teto / l;
    pz *= teto / l;
  }
  return { x: px, z: pz };
}

/**
 * B48 (operador, 2026-12-17, sobre a 0.1.122): a BATIDA na árvore. Correndo,
 * o esbarrão numa árvore não gera vento (nada de sopro, linhas ou folhas do
 * pulo): só aquela árvore balança, isolada, pela mesma mola do B41 (curva com
 * um tempinho e volta devagar). Fica fora do `uSopro` — a grama, a flora, o
 * pêndulo e o vento visível leem só o `uSopro` (`soproEm`) e não a veem; só a
 * copa, o tronco e os frutos (`soproCopa`) a somam.
 *
 * `uBatida` = `BATIDA_VAGAS` pares de `vec4`: `(x, z, dx, dz)` — a base da
 * árvore (m, cena) e o rumo do empurrão (unitário, de quem bateu para a
 * árvore) — e `(idade s, força, raio m, 0)`. Força 0: vaga livre.
 */
export const BATIDA_VAGAS = 2;
/** Força da batida (como a do sopro: × `SOPRO_COPA` na copa). */
export const BATIDA_FORCA = 1.3;
/** Raio (m) em volta da base: só a árvore batida (cai a partir da metade). */
export const BATIDA_RAIO = 0.9;

export interface Batida { x: number; z: number; dx: number; dz: number; idade: number; forca: number }

/** O uniforme da batida (as copas, os troncos e os frutos o ligam em `ligarVentoCopa`). */
export const UNIFORME_BATIDA = { value: new Float32Array(8 * BATIDA_VAGAS) };

/**
 * Uma batida nova na árvore em `arvore` (m, cena), vinda de `de`: entra numa
 * vaga livre ou na mais velha. A mesma árvore batida há pouco (< 0,6 s) não
 * recomeça a curva. Devolve a lista (a mesma, alterada).
 */
export function baterArvore(lista: Batida[], de: { x: number; z: number }, arvore: { x: number; z: number }, forca = BATIDA_FORCA): Batida[] {
  let dx = arvore.x - de.x;
  let dz = arvore.z - de.z;
  const l = Math.hypot(dx, dz);
  if (!(l > 1e-4) || !Number.isFinite(l)) {
    dx = 1;
    dz = 0;
  } else {
    dx /= l;
    dz /= l;
  }
  const mesma = lista.find((b) => Math.hypot(b.x - arvore.x, b.z - arvore.z) < 0.3);
  if (mesma && mesma.idade < 0.6) return lista;
  const nova: Batida = { x: arvore.x, z: arvore.z, dx, dz, idade: 0, forca };
  if (mesma) Object.assign(mesma, nova);
  else if (lista.length < BATIDA_VAGAS) lista.push(nova);
  else {
    let i = 0;
    for (let k = 1; k < lista.length; k++) if (lista[k].idade > lista[i].idade) i = k;
    lista[i] = nova;
  }
  return lista;
}

/** Um passo: as batidas envelhecem e as que assentaram saem. */
export function passoDasBatidas(lista: Batida[], dt: number): Batida[] {
  for (const b of lista) b.idade += Math.max(0, dt);
  for (let i = lista.length - 1; i >= 0; i--) if (!(lista[i].idade < SOPRO_VIDA_ARVORE)) lista.splice(i, 1);
  return lista;
}

/** Enche `saida` (os `vec4` de `uBatida`) com as batidas de agora. */
export function dadosDaBatida(saida: Float32Array, lista: readonly Batida[]): void {
  saida.fill(0);
  for (let i = 0; i < Math.min(lista.length, BATIDA_VAGAS); i++) {
    const b = lista[i];
    if (![b.x, b.z, b.dx, b.dz, b.idade, b.forca].every(Number.isFinite) || b.forca <= 0) continue;
    if (b.idade < 0 || b.idade >= SOPRO_VIDA_ARVORE) continue;
    saida.set([b.x, b.z, b.dx, b.dz, b.idade, b.forca, BATIDA_RAIO, 0], i * 8);
  }
}

/** A batida elástica (vetor xz, força × mola) no ponto, como o shader (`batidaElastica`). */
export function batidaElasticaEm(d: ArrayLike<number>, x: number, z: number, m: Mola): { x: number; z: number } {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < BATIDA_VAGAS; i++) {
    const o = i * 8;
    const idade = d[o + 4];
    const forca = d[o + 5];
    const raio = d[o + 6];
    if (!(forca > 0) || !(idade > 0) || idade >= SOPRO_VIDA_ARVORE) continue;
    const r = Math.hypot(x - d[o], z - d[o + 1]);
    if (!(r < raio)) continue;
    const mola = (liso(0, m.entrada, idade) * Math.exp(-m.a * idade) * Math.sin(m.wd * idade)) / m.pico;
    const k = forca * mola * (1 - liso(0.5 * raio, raio, r)) * (1 - liso(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
    sx += d[o + 2] * k;
    sz += d[o + 3] * k;
  }
  return { x: sx, z: sz };
}

/** A batida na copa (u do mundo): a mola lenta da árvore + a rápida das folhas, com os tetos. */
export function batidaNaCopa(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const s = batidaElasticaEm(d, x, z, MOLA_ARVORE);
  const f = batidaElasticaEm(d, x, z, MOLA_FOLHAS);
  const fo = comTeto(f.x * SOPRO_FOLHAS, f.z * SOPRO_FOLHAS, SOPRO_FOLHAS_TETO);
  return comTeto(s.x * SOPRO_COPA + fo.x, s.z * SOPRO_COPA + fo.z, SOPRO_COPA_TETO);
}

const f4 = (n: number): string => n.toFixed(4);
/** B41: as duas molas (copa/tronco e folhas), com o pico para normalizar a 1. */
const MOLA_ARVORE = criarMola(SOPRO_ARVORE_PERIODO, SOPRO_ARVORE_AMORTECE, SOPRO_ARVORE_ENTRADA);
export const MOLA_FOLHAS = criarMola(SOPRO_FOLHAS_PERIODO, SOPRO_FOLHAS_AMORTECE, SOPRO_FOLHAS_ENTRADA);

/**
 * O mesmo em GLSL: `soproEm(p)`, `soproPonta(p, altura)` (m, com o teto) e
 * `soproCopa(p)` (u do mundo, com o teto). Vai dentro do `GLSL_VENTO_PORTE`.
 */
export const GLSL_SOPRO = `uniform vec4 uSopro[2];
vec2 soproEm(vec2 p) {
  vec4 s1 = uSopro[1];
  if (s1.y <= 0.0 || s1.x >= ${f4(SOPRO_VIDA)}) return vec2(0.0);
  vec2 sa = uSopro[0].xy;
  vec2 sab = uSopro[0].zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec2(0.0);
  float sf = s1.x * ${f4(SOPRO_VELOCIDADE)};
  float sq = (sr - sf) / ${f4(SOPRO_CRISTA)};
  float sq2 = (sr - sf + ${f4(SOPRO_VOLTA_ATRAS)}) / ${f4(SOPRO_CRISTA)};
  float sOnda = exp(-sq * sq) - ${f4(SOPRO_VOLTA)} * exp(-sq2 * sq2);
  float sk = s1.y * sOnda * (1.0 - smoothstep(${f4(0.35 * SOPRO_VIDA)}, ${f4(SOPRO_VIDA)}, s1.x))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr));
  return sd / sr * sk;
}
vec2 soproPonta(vec2 p, float altura) {
  float sh = max(altura, 0.05);
  vec2 s = soproEm(p) * (${f4(SOPRO_PONTA)} * sh);
  float sl = length(s);
  float steto = ${f4(SOPRO_PONTA_TETO)} * sh;
  return sl > steto ? s * (steto / sl) : s;
}
vec2 soproElastico(vec2 p, float ma, float mwd, float mon, float mpico) {
  vec4 s1 = uSopro[1];
  if (s1.y <= 0.0 || s1.x >= ${f4(SOPRO_VIDA_ARVORE)}) return vec2(0.0);
  vec2 sa = uSopro[0].xy;
  vec2 sab = uSopro[0].zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec2(0.0);
  float tau = s1.x - sr / ${f4(SOPRO_VELOCIDADE)};
  if (tau <= 0.0) return vec2(0.0);
  float mola = smoothstep(0.0, mon, tau) * exp(-ma * tau) * sin(mwd * tau) / mpico;
  float chegada = sr / ${f4(SOPRO_VELOCIDADE)};
  float sk = s1.y * mola * (1.0 - smoothstep(${f4(0.35 * SOPRO_VIDA)}, ${f4(SOPRO_VIDA)}, chegada))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr))
    * (1.0 - smoothstep(${f4(0.8 * SOPRO_VIDA_ARVORE)}, ${f4(SOPRO_VIDA_ARVORE)}, s1.x));
  return sd / sr * sk;
}
uniform vec4 uBatida[${2 * BATIDA_VAGAS}];
vec2 batidaVaga(vec2 p, vec4 a, vec4 b, float ma, float mwd, float mon, float mpico) {
  if (b.y <= 0.0 || b.x <= 0.0 || b.x >= ${f4(SOPRO_VIDA_ARVORE)}) return vec2(0.0);
  float br = length(p - a.xy);
  if (br >= b.z) return vec2(0.0);
  float mola = smoothstep(0.0, mon, b.x) * exp(-ma * b.x) * sin(mwd * b.x) / mpico;
  return a.zw * (b.y * mola * (1.0 - smoothstep(0.5 * b.z, b.z, br))
    * (1.0 - smoothstep(${f4(0.8 * SOPRO_VIDA_ARVORE)}, ${f4(SOPRO_VIDA_ARVORE)}, b.x)));
}
vec2 batidaElastica(vec2 p, float ma, float mwd, float mon, float mpico) {
  return batidaVaga(p, uBatida[0], uBatida[1], ma, mwd, mon, mpico)
    + batidaVaga(p, uBatida[2], uBatida[3], ma, mwd, mon, mpico);
}
vec2 soproFolhas(vec2 p) {
  vec2 s = (soproElastico(p, ${f4(MOLA_FOLHAS.a)}, ${f4(MOLA_FOLHAS.wd)}, ${f4(MOLA_FOLHAS.entrada)}, ${f4(MOLA_FOLHAS.pico)})
    + batidaElastica(p, ${f4(MOLA_FOLHAS.a)}, ${f4(MOLA_FOLHAS.wd)}, ${f4(MOLA_FOLHAS.entrada)}, ${f4(MOLA_FOLHAS.pico)})) * ${f4(SOPRO_FOLHAS)};
  float sl = length(s);
  return sl > ${f4(SOPRO_FOLHAS_TETO)} ? s * (${f4(SOPRO_FOLHAS_TETO)} / sl) : s;
}
vec2 soproCopa(vec2 p) {
  vec2 s = (soproElastico(p, ${f4(MOLA_ARVORE.a)}, ${f4(MOLA_ARVORE.wd)}, ${f4(MOLA_ARVORE.entrada)}, ${f4(MOLA_ARVORE.pico)})
    + batidaElastica(p, ${f4(MOLA_ARVORE.a)}, ${f4(MOLA_ARVORE.wd)}, ${f4(MOLA_ARVORE.entrada)}, ${f4(MOLA_ARVORE.pico)})) * ${f4(SOPRO_COPA)}
    + soproFolhas(p);
  float sl = length(s);
  return sl > ${f4(SOPRO_COPA_TETO)} ? s * (${f4(SOPRO_COPA_TETO)} / sl) : s;
}
`;

/**
 * B41: o empurrão ELÁSTICO (vetor xz, força × mola, adimensional) no ponto:
 * para fora da linha do bote, com a mola (`respostaDaMola`) contando da
 * chegada da crista ao ponto — sem salto: sobe, volta devagar e assenta. A
 * força cai com a distância e com a idade da crista na chegada (as mesmas do
 * B38) e tudo some em `SOPRO_VIDA_ARVORE`.
 */
export function soproElasticoEm(
  d: ArrayLike<number>, x: number, z: number, m: Mola,
): { x: number; z: number } {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA_ARVORE) return { x: 0, z: 0 };
  const abx = d[2] - d[0];
  const abz = d[3] - d[1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = Math.min(1, Math.max(0, ((x - d[0]) * abx + (z - d[1]) * abz) / l2));
  const dx = x - (d[0] + abx * t);
  const dz = z - (d[1] + abz * t);
  const r = Math.hypot(dx, dz);
  if (r > alcance || r < 1e-3) return { x: 0, z: 0 };
  const chegada = r / SOPRO_VELOCIDADE;
  const tau = idade - chegada;
  const mola = tau > 0 ? (liso(0, m.entrada, tau) * Math.exp(-m.a * tau) * Math.sin(m.wd * tau)) / m.pico : 0;
  const k = forca * mola * (1 - liso(0.35 * SOPRO_VIDA, SOPRO_VIDA, chegada)) * (1 - liso(0.55 * alcance, alcance, r))
    * (1 - liso(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
  return { x: (dx / r) * k, z: (dz / r) * k };
}

function comTeto(px: number, pz: number, teto: number): { x: number; z: number } {
  const l = Math.hypot(px, pz);
  return l > teto ? { x: (px * teto) / l, z: (pz * teto) / l } : { x: px, z: pz };
}

/** B41: a parte rápida (u do mundo), como o shader (`soproFolhas`): a mola das folhas. */
export function soproNasFolhas(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const s = soproElasticoEm(d, x, z, MOLA_FOLHAS);
  return comTeto(s.x * SOPRO_FOLHAS, s.z * SOPRO_FOLHAS, SOPRO_FOLHAS_TETO);
}

/**
 * O sopro na copa (u do mundo), como o shader (`soproCopa`). B41: a mola lenta
 * da árvore + a rápida das folhas, num deslocamento só (a copa é rígida, V3b:
 * os frutos e o topo do tronco andam com ela): começa pela parte rápida,
 * pesa na lenta e volta devagar.
 */
export function soproNaCopa(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const s = soproElasticoEm(d, x, z, MOLA_ARVORE);
  const f = soproNasFolhas(d, x, z);
  return comTeto(s.x * SOPRO_COPA + f.x, s.z * SOPRO_COPA + f.z, SOPRO_COPA_TETO);
}
