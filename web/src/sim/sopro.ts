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
  if (!ok || forca <= 0 || idade < 0 || idade >= SOPRO_VIDA) return;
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

const f4 = (n: number): string => n.toFixed(4);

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
vec2 soproCopa(vec2 p) {
  vec2 s = soproEm(p) * ${f4(SOPRO_COPA)};
  float sl = length(s);
  return sl > ${f4(SOPRO_COPA_TETO)} ? s * (${f4(SOPRO_COPA_TETO)} / sl) : s;
}
`;

/** O sopro na copa (u do mundo), como o shader (`soproCopa`). */
export function soproNaCopa(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const s = soproEm(d, x, z);
  let px = s.x * SOPRO_COPA;
  let pz = s.z * SOPRO_COPA;
  const l = Math.hypot(px, pz);
  if (l > SOPRO_COPA_TETO) {
    px *= SOPRO_COPA_TETO / l;
    pz *= SOPRO_COPA_TETO / l;
  }
  return { x: px, z: pz };
}
