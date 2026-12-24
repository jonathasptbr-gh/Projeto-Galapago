/**
 * SERRA NOVA: a charneca do vento — o desenho da serra baixa de fora da
 * montanha por uma ordem só. O vento de sempre (`rumoDoVento`) manda: a rocha
 * aflora em degraus atravessados a ele (`bancadas_serra`), e a partir de cada
 * degrau, para sotavento, vêm o abrigo (zimbro, giesta, mirtilo, framboesa), o
 * urzal, o capim dourado e a relva curta que sobe até o degrau seguinte. O chão
 * é todo vestido: uma planta cede à outra, nunca à terra nua.
 *
 * Puro em `(x, z, semente)`. Só vale com `SERRA_VIVA.nova`.
 */
import { sal } from './campo';
import { ENTRE_FIADAS, expostoEm, naFiada, serraPorCima, umidoEm } from './serra_viva';
import { trechoAbriga } from './bancadas_serra';
import { chaveDoMundo } from './montanha';
import { hash2, ruidoValor, smoothstep } from './ruido';

/** Comprimento (u) de um trecho de degrau com o vão que o separa do vizinho, e o do degrau (u): sempre sobra passagem. */
export const TRECHO = 12.5;
const DEGRAU: readonly [number, number] = [5, 9.5];
/** Chance do trecho ter degrau: no abrigado e no exposto. */
const CHANCE: readonly [number, number] = [0.62, 0.95];
const S_TRECHO = 64007;
const S_ZONA = 64033;

/** O degrau do trecho `i` da fiada `k`: o meio e a metade do comprimento (u), ao longo dela; `null` onde a rocha não aflora. */
export function degrauDoTrecho(k: number, i: number, semente: number): { t: number; meia: number } | null {
  const s = sal(S_TRECHO, semente), h = (q: number): number => hash2(k * 32 + q, i, s);
  if (h(0) > CHANCE[1]) return null;
  const meia = (DEGRAU[0] + (DEGRAU[1] - DEGRAU[0]) * h(1)) / 2;
  return { t: (i + 0.5 + (h(2) - 0.5) * (1 - (2 * meia + 1.5) / TRECHO)) * TRECHO, meia };
}

/** O trecho exposto o bastante para o degrau dele aparecer. */
export function afloraEm(k: number, i: number, x: number, z: number, semente: number): boolean {
  return hash2(k * 32, i, sal(S_TRECHO, semente)) <= CHANCE[0] + (CHANCE[1] - CHANCE[0]) * expostoEm(x, z, semente);
}

export interface Zonas {
  /** Quanto (u) o ponto está a sotavento do último degrau. */
  d: number;
  /** 0..1: o canto protegido logo atrás da rocha. */
  abrigo: number;
  /** 0..1: o tapete de urze. */
  urze: number;
  /** 0..1: o capim alto e dourado do lugar aberto. */
  dourado: number;
  /** 0..1: a relva curta que sobe para o próximo degrau. */
  relva: number;
}

/** O que o vento e a rocha fazem do ponto. */
export function zonasDaSerra(x: number, z: number, semente: number, saida: Zonas = { d: 0, abrigo: 0, urze: 0, dourado: 0, relva: 0 }): Zonas {
  const { t, w } = naFiada(x, z, semente), k = Math.floor(w / ENTRE_FIADAS), d = w - k * ENTRE_FIADAS, i = Math.floor(t / TRECHO), s = sal(S_ZONA, semente);
  const degrau = trechoAbriga(k, i, semente) ? degrauDoTrecho(k, i, semente) : null;
  const atras = degrau ? 1 - smoothstep(degrau.meia - 0.4, degrau.meia + 0.9, Math.abs(t - degrau.t)) : 0;
  const largo = ruidoValor(x / 13, z / 13, s), medio = ruidoValor(x / 4.6, z / 4.6, s + 1), fino = ruidoValor(x / 1.5, z / 1.5, s + 2);
  const umido = umidoEm(x, z, semente);
  const torto = d + 1.6 * (medio - 0.5);
  const abrigo = atras * smoothstep(0, 0.5, d) * (1 - smoothstep(1.8, 3.6, torto));
  const relva = smoothstep(ENTRE_FIADAS - 3.2, ENTRE_FIADAS - 1.2, torto);
  // O urzal é mais cheio no meio do caminho entre dois degraus; o ruído largo o parte em mantos com beira.
  const meio = smoothstep(0.8, 3, torto) * (1 - smoothstep(8, 11, torto));
  const urze = smoothstep(0.43, 0.56, 0.58 * largo + 0.28 * medio + 0.14 * fino + 0.16 * (meio - 0.5) - 0.35 * smoothstep(0.35, 0.8, umido) - 0.2 * relva - 0.12 * abrigo);
  saida.d = d;
  saida.abrigo = abrigo;
  saida.urze = urze;
  saida.relva = relva * (1 - urze);
  saida.dourado = (1 - urze) * (1 - 0.7 * relva) * (1 - 0.8 * abrigo) * (1 - smoothstep(0.25, 0.7, umido)) * smoothstep(0.25, 0.6, 0.6 * medio + 0.4 * (1 - largo));
  return saida;
}

const aqui: Zonas = { d: 0, abrigo: 0, urze: 0, dourado: 0, relva: 0 };

/** Nó da grade do capim (u): o porte e o dourado se leem por cima dela, que cada fio pergunta os dois. */
const GRADE_DO_CAPIM = 0.5;
const nosDoCapim = new Map<number, readonly [number, number]>();
let mundoDoCapim = Number.NaN;

/** O valor `qual` (0 porte, 1 dourado) entre os quatro nós em volta. */
function doCapim(qual: 0 | 1, x: number, z: number, semente: number): number {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDoCapim || nosDoCapim.size > 120_000) { nosDoCapim.clear(); mundoDoCapim = mundo; }
  const u = x / GRADE_DO_CAPIM, v = z / GRADE_DO_CAPIM, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
  const no = (a: number, b: number): number => {
    const chave = a * 1048576 + b;
    let q = nosDoCapim.get(chave);
    if (!q) nosDoCapim.set(chave, q = [porteNoPonto(a * GRADE_DO_CAPIM, b * GRADE_DO_CAPIM, semente), douradoNoPonto(a * GRADE_DO_CAPIM, b * GRADE_DO_CAPIM, semente)]);
    return q[qual];
  };
  return (no(i, k) * (1 - fx) + no(i + 1, k) * fx) * (1 - fz) + (no(i, k + 1) * (1 - fx) + no(i + 1, k + 1) * fx) * fz;
}

/** Quanto da altura da grama fica: curta na relva e debaixo da urze, alta no abrigo e no capim dourado. */
export const porteDaCharneca = (x: number, z: number, semente: number): number => doCapim(0, x, z, semente);
/** Quanto (0..1) o capim puxa para o dourado. */
export const douradoDaCharneca = (x: number, z: number, semente: number): number => doCapim(1, x, z, semente);

function porteNoPonto(x: number, z: number, semente: number): number {
  const serra = serraPorCima(x, z, semente);
  if (serra <= 0) return 1;
  const q = zonasDaSerra(x, z, semente, aqui);
  return 1 + serra * (0.12 * q.dourado + 0.1 * q.abrigo - 0.42 * q.relva - 0.4 * q.urze - 0.1);
}

function douradoNoPonto(x: number, z: number, semente: number): number {
  const serra = serraPorCima(x, z, semente);
  if (serra <= 0) return 0;
  const q = zonasDaSerra(x, z, semente, aqui);
  return serra * (0.35 + 0.65 * q.dourado) * (1 - 0.7 * q.abrigo) * (1 - 0.6 * smoothstep(0.3, 0.8, umidoEm(x, z, semente)));
}

export type EspecieDoAbrigo = 'zimbro' | 'mirtilo' | 'framboesa' | 'giesta';
/** Chance por célula de 1 u no miolo do abrigo, e a da giesta solta no aberto. */
const NO_ABRIGO = 0.55;
const SOLTA = 0.012;

export interface PeDoAbrigo { especie: EspecieDoAbrigo; x: number; z: number; giro: number; escala: number; alto: number }

/** A moita da célula `(wx, wz)` da serra, ou `null`: cada degrau tem a sua dona, com o mirtilo na frente dela. */
export function moitaDoAbrigo(wx: number, wz: number, semente: number): PeDoAbrigo | null {
  const s = sal(S_ZONA + 40, semente), h = (q: number): number => hash2(wx, wz, s + q);
  if (h(0) >= NO_ABRIGO) return null;
  const x = wx + 0.1 + 0.8 * h(1), z = wz + 0.1 + 0.8 * h(2);
  if (serraPorCima(x, z, semente) < 0.55) return null;
  const q = zonasDaSerra(x, z, semente, aqui);
  const pe = { x, z, giro: h(3) * Math.PI * 2, alto: 0.88 + 0.26 * h(5) };
  if (h(0) < NO_ABRIGO * q.abrigo) {
    const { t, w } = naFiada(x, z, semente), dona = hash2(Math.floor(w / ENTRE_FIADAS), Math.floor(t / TRECHO), s + 9);
    if (q.d > 2.1 || h(4) < 0.3) return { ...pe, especie: 'mirtilo', escala: 0.85 + 0.4 * h(6) };
    const especie = dona < 0.42 ? 'zimbro' : dona < 0.76 ? 'giesta' : 'framboesa';
    // Uma moita grande em cada duas células: as outras são o mirtilo do pé.
    return h(7) < 0.62 ? { ...pe, especie, escala: 0.8 + 0.4 * h(6) } : null;
  }
  return h(0) < SOLTA * (1 - q.relva) && q.abrigo < 0.05 ? { ...pe, especie: h(4) < 0.6 ? 'giesta' : 'zimbro', escala: 0.75 + 0.35 * h(6) } : null;
}
