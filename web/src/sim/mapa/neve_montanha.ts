/**
 * A NEVE PERENE DA MONTANHA: onde ela fica o ano todo e até onde desce em cada
 * estação. Cada ponto tem uma FRIEZA, em u de altura: a do chão mais o que o
 * lugar guarda de neve (dobra, fenda, pé de parede, face sem sol, atrás da
 * rocha), menos o que a encosta íngreme não segura, com um ruído que quebra a
 * divisa em manchas. Tem neve onde a frieza passa da linha da estação.
 *
 * Quem a desenha e a pisa é a `Superficie`, que a trata como o piso da neve.
 * Puro em `(x, z, semente)` e no chão dado.
 */
import { misturaDeEstacao } from '../tempo';
import { sal } from './campo';
import { RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { clamp01, ruidoValor, smoothstep } from './ruido';

/** A linha da neve (u de frieza) em cada estação: primavera, verão, outono, inverno. */
export const LINHA_DA_NEVE: readonly number[] = [80, 90, 82, 52];
/** Meia faixa (u de frieza) em que a mancha acaba: curta, para a borda ser de neve rala e não de tinta desbotada. */
const BORDA = 3;
/** A neve no miolo (0..1): afunda a pata, mas a ponta da rocha aparece. */
export const NEVE_CHEIA = 0.85;

/** Quanto (u) o ruído sobe ou desce a divisa. */
const RUIDO = 15;
/** Quanto (u) valem a dobra do morro, a cova miúda, a face sem sol e o lado de trás da rocha. */
const DA_DOBRA = 9;
const DA_COVA = 20;
const DA_SOMBRA = 9;
export const DA_ROCHA = 16;
/** Quanto a crista miúda, varrida pelo vento, perde do que a cova ganha. */
const VARRIDA = 0.35;
/** Inclinação (graus) em que a neve começa a escorrer e em que não fica quase nada, e quanto (u) isso tira. */
const ESCORRE: readonly [number, number] = [36, 56];
const NA_PAREDE = 95;
/** Alcance (u) da cova miúda e da dobra do morro, e a cova (u) que já vale inteira. */
const PERTO = 1.5;
const LONGE = 9;
const COVA_CHEIA = 0.4;
const DOBRA_CHEIA = 1.6;

const S_NEVE = 64013;

/** A linha da neve (u de frieza) na posição contínua do ano (`EstadoTempo.posicaoEstacao`). */
export function linhaDaNeve(posicao: number): number {
  const m = misturaDeEstacao(posicao, LINHA_DA_NEVE.length);
  return LINHA_DA_NEVE[m.de] + (LINHA_DA_NEVE[m.para] - LINHA_DA_NEVE[m.de]) * m.t;
}

/** A neve perene (0..1) de um ponto de `frieza` com a linha em `linha`; `borda` é a meia faixa em que ela acaba. */
export function nevePerene(frieza: number, linha: number, borda = BORDA): number {
  return NEVE_CHEIA * smoothstep(linha - borda, linha + borda, frieza);
}

/**
 * Em quantos texels, de cada lado, a neve acaba onde a frieza muda depressa. A
 * faixa nunca é mais estreita que a grade consegue desenhar: de tudo a nada num
 * texel só, a divisa sairia em degraus retos.
 */
const TEXELS_DA_BORDA = 1.3;

/** A neve perene de cada texel, em `out`, da `frieza` de `friezaDaArea` (a frieza de todos e, depois, a borda de todos). */
export function nevePereneDaArea(frieza: Float32Array, linha: number, out: Float32Array): void {
  for (let k = 0; k < out.length; k++) out[k] = frieza[k] <= SEM_NEVE ? 0 : nevePerene(frieza[k], linha, frieza[out.length + k]);
}

/** Altura (u) do chão abaixo da qual não há neve perene nem se faz conta, e a partir da qual o lugar conta inteiro. */
export const NEVE_DE = 20;
const CONTA_INTEIRA = 32;
const NO_BAIXO = 60;
/** A frieza (u) do lugar que nunca tem neve perene: a menor que o mapa guarda. */
const SEM_NEVE = -20;
/** De quanto (u) fora da água a quanto dentro dela a neve acaba, e a frieza (u) que a água tira. */
const NA_AGUA: readonly [number, number] = [-0.7, 0.1];
const DA_AGUA = 160;

/** A frieza (u) do ponto; `chao` é a altura do chão desenhado. */
export function friezaEm(x: number, z: number, semente: number, chao: (x: number, z: number) => number): number {
  const y = chao(x, z);
  const a = chao(x - PERTO, z), b = chao(x + PERTO, z), c = chao(x, z - PERTO), d = chao(x, z + PERTO);
  let gx = (b - a) / (2 * PERTO), gz = (d - c) / (2 * PERTO);
  // Na montanha de pedra o chão é plano até encostar na parede: vale o lado mais manso, senão o pé dela não teria neve.
  if (PAREDOES_NOVOS.ligada) {
    gx = (Math.abs(y - a) < Math.abs(b - y) ? y - a : b - y) / PERTO;
    gz = (Math.abs(y - c) < Math.abs(d - y) ? y - c : d - y) / PERTO;
  }
  const graus = (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
  const cova = Math.max(-VARRIDA, Math.min(1, ((a + b + c + d) / 4 - y) / COVA_CHEIA));
  const volta = (somaDaMontanha(x + LONGE, z, semente) + somaDaMontanha(x - LONGE, z, semente)
    + somaDaMontanha(x, z + LONGE, semente) + somaDaMontanha(x, z - LONGE, semente)) / 4;
  const dobra = clamp01((volta - somaDaMontanha(x, z, semente)) / DOBRA_CHEIA);
  // O sol passa do lado de +z: a face que desce para −z fica na sombra.
  const sombra = Math.max(-0.6, Math.min(1, gz / 0.7));
  const s = sal(S_NEVE, semente), r = 0.5 * ruidoValor(x / 23, z / 23, s) + 0.3 * ruidoValor(x / 7.7, z / 7.7, s + 1) + 0.2 * ruidoValor(x / 2.3, z / 2.3, s + 2);
  return y + 2 * RUIDO * (r - 0.5) + DA_COVA * cova + DA_DOBRA * dobra + DA_SOMBRA * sombra
    - NA_PAREDE * smoothstep(ESCORRE[0], ESCORRE[1], graus) - NO_BAIXO * (1 - smoothstep(NEVE_DE, CONTA_INTEIRA, y));
}

/** Os pesos da média de cada texel com os vizinhos, numa direção, e quantos vizinhos ela alcança de cada lado. */
const PESOS = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16] as const;
const VIZINHOS = 2;
/** Os texels lidos em volta da área: os da média e mais um, para a borda. */
const VOLTA = VIZINHOS + 1;

/** A média de cada texel com os vizinhos; a volta de `VIZINHOS` texels, que só serve a ela, sai. */
function media(v: Float32Array, L: number, A: number): Float32Array {
  const M = VIZINHOS, l = L - 2 * M, a = A - 2 * M, meio = new Float32Array(l * A), out = new Float32Array(l * a);
  for (let j = 0; j < A; j++) for (let i = 0; i < l; i++) for (let q = 0; q < PESOS.length; q++) meio[j * l + i] += PESOS[q] * v[j * L + i + q];
  for (let j = 0; j < a; j++) for (let i = 0; i < l; i++) for (let q = 0; q < PESOS.length; q++) out[j * l + i] += PESOS[q] * meio[(j + q) * l + i];
  return out;
}

/** Uma rocha que faz sombra na neve: o centro e o raio (u). */
export interface RochaNaNeve { x: number; z: number; raio: number }

/**
 * A frieza por texel, e depois dela a meia faixa (u de frieza) em que a neve de cada texel acaba, de um retângulo de `largura × altura` células a partir de
 * `(x0, z0)`, `res` texels por célula; `undefined` fora do alcance da neve. É
 * a média de cada texel com os vizinhos: detalhe menor que a grade viraria
 * quadrado. `agua`: quanto (u) o ponto está dentro da água (negativo fora), onde não há neve.
 */
export function friezaDaArea(
  x0: number, z0: number, largura: number, altura: number, res: number, semente: number,
  chao: (x: number, z: number) => number, rochas: () => readonly RochaNaNeve[],
  agua: (x: number, z: number) => number = () => -Infinity,
): Float32Array | undefined {
  const m = primeiraMontanha(semente), x1 = x0 + largura, z1 = z0 + altura;
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) >= RAIO_MACICO) return undefined;
  // O chão lido uma vez por canto de célula: a conta de cada texel o pede cinco vezes.
  const F = 4, M = VOLTA, n = largura + 2 * F + 1, h = new Float32Array(n * (altura + 2 * F + 1));
  let alto = -Infinity;
  for (let j = 0, k = 0; j <= altura + 2 * F; j++) for (let i = 0; i < n; i++, k++) alto = Math.max(alto, h[k] = chao(x0 - F + i, z0 - F + j));
  if (alto < NEVE_DE) return undefined;
  const lido = (x: number, z: number): number => {
    const u = x - x0 + F, v = z - z0 + F, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * n + i;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz;
  };
  const L = largura * res + 2 * M, A = altura * res + 2 * M, bruta = new Float32Array(L * A), xDe = (i: number): number => x0 + (i - M + 0.5) / res, zDe = (j: number): number => z0 + (j - M + 0.5) / res;
  for (let j = 0; j < A; j++) for (let i = 0; i < L; i++) {
    const x = xDe(i), z = zDe(j);
    bruta[j * L + i] = lido(x, z) < NEVE_DE ? SEM_NEVE : Math.max(SEM_NEVE, friezaEm(x, z, semente, lido));
  }
  // Atrás da rocha (o lado sem sol) a neve dura: uma mancha do tamanho dela. As de rochas juntas não se somam.
  const guarda = new Float32Array(L * A);
  for (const p of rochas()) {
    const cz = p.z - 0.8 * p.raio, r = 1.7 * p.raio;
    for (let j = Math.max(0, Math.floor((cz - r - z0) * res) + M); j <= Math.min(A - 1, Math.floor((cz + r - z0) * res) + M); j++) {
      for (let i = Math.max(0, Math.floor((p.x - r - x0) * res) + M); i <= Math.min(L - 1, Math.floor((p.x + r - x0) * res) + M); i++) {
        const d = Math.hypot(xDe(i) - p.x, zDe(j) - cz);
        guarda[j * L + i] = Math.max(guarda[j * L + i], DA_ROCHA * (1 - smoothstep(0.5 * r, r, d)));
      }
    }
  }
  for (let k = 0; k < bruta.length; k++) if (bruta[k] > SEM_NEVE) {
    bruta[k] = Math.max(SEM_NEVE, bruta[k] + guarda[k] - DA_AGUA * smoothstep(NA_AGUA[0], NA_AGUA[1], agua(xDe(k % L), zDe(Math.floor(k / L)))));
  }
  // Um texel de volta ainda sobra em cada lado: a borda da beira é a mesma que a janela vizinha acha.
  const m1 = media(bruta, L, A), l = largura * res, a = altura * res, l1 = l + 2, out = new Float32Array(2 * l * a);
  for (let j = 0; j < a; j++) for (let i = 0; i < l; i++) {
    const k = (j + 1) * l1 + i + 1;
    out[j * l + i] = m1[k];
    out[(a + j) * l + i] = Math.max(BORDA, (TEXELS_DA_BORDA * Math.hypot(m1[k + 1] - m1[k - 1], m1[k + l1] - m1[k - l1])) / 2);
  }
  return out;
}
