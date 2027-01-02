/**
 * O RELEVO DO CASCO FENDIDO, desenhado uma vez: duas unhas fundas com um fio de terra entre elas, a borda levantada aos pedaços e
 * os torrões que saltaram. Uma linha para a
 * pisada da corrida, uma para a que arrastou, com o sulco e o monte atrás, e uma para o sulco da pata travada. Puro.
 */
import { clamp, smoothstep } from './rng';
import { ruidoValor } from './mapa/ruido';

/** Texels de um desenho, e quantos há de cada jeito. */
export const LADO_CASCO = 96, VARIANTES_CASCO = 4, JEITOS_CASCO = 3;
/** A parte do desenho que é a pata: ela inteira vai de −PATA a PATA; no arrastado, começa em FRENTE e o comprimento do desenho já conta o sulco. */
export const PATA = 0.5;
/** No arrastado, o meio da pata e a meia pata, em partes do desenho. */
export const PATA_ARRASTA = { meio: 0.52, meia: 0.3 } as const;

const ruido = (x: number, y: number, k: number): number => ruidoValor(x, y, 7013 + k * 131);
/** Duas unhas: 0 fora, 1 no fundo. `x` à frente, de −1 a 1; `y` de lado. */
function unhas(x: number, y: number, k: number): { dentro: number; fora: number } {
  let d = 9;
  for (const l of [-1, 1]) {
    // A ponta se afina e vira para dentro.
    const meio = l * (0.5 - 0.13 * Math.max(0, x) ** 2), larga = 0.43 * (1 - 0.42 * Math.max(0, x) ** 2.2);
    d = Math.min(d, Math.hypot(x + 0.05 * l * (k % 2 ? 1 : -1), (y - meio) / larga));
  }
  return { dentro: 1 - smoothstep(0.8, 1.04, d), fora: Math.max(0, Math.hypot(x, y * 1.02) - 1) };
}

/** Altura (−1 o fundo, 1 o alto da borda), quanto é terra mexida (0 a 1) e o grão (0 a 1), em `x`, `y` de −1 a 1. */
function ponto(x: number, y: number, k: number, arrasta: boolean): [number, number, number] {
  const torto = 0.16 * (ruido(x * 4, y * 4, k) - 0.5) + 0.1 * (ruido(x * 11, y * 11, k + 5) - 0.5), meia = arrasta ? PATA_ARRASTA.meia : PATA, px = (x - (arrasta ? PATA_ARRASTA.meio : 0)) / meia + torto, py = y / PATA + 0.2 * (ruido(x * 5 + 31, y * 5, k + 6) - 0.5);
  const { dentro, fora } = unhas(px, py, k), grao = ruido(x * 22, y * 22, k + 40), largo = ruido(x * 5.5 + 9, y * 5.5, k + 9);
  let poco = Math.max(dentro * clamp(0.86 + 0.14 * px, 0.6, 1), (1 - smoothstep(0.75, 1.05, Math.hypot(px, py))) * 0.42), longe = fora * PATA, sulco = 0;
  if (arrasta && px < 0) {
    // O sulco das duas unhas, que se esvazia para trás, riscado pelo arrasto.
    const t = clamp((0.52 - x) / 1.0, 0, 1), lado = Math.abs(py) * (1 + 0.28 * t * t);
    sulco = (1 - smoothstep(0.8, 1.02 + 0.1 * largo, lado)) * (1 - smoothstep(0.55, 0.95, t)) * (0.9 - 0.3 * t) * (1 - 0.25 * ruido(x * 2, y * 26, k + 3)) * (lado < 0.14 ? 0.7 : 1);
    poco = Math.max(poco, sulco);
    longe = Math.min(longe, Math.max(0, lado - 1) * PATA + Math.max(0, -0.42 - x));
  }
  // A borda: alta atrás, para onde o casco empurra, e quebrada em torrões.
  const atras = arrasta ? 0.55 : 0.75 + 0.35 * clamp(-px, -1, 1), monte = arrasta ? Math.exp(-(((x + 0.6) / 0.17) ** 2) - ((y / 0.5) ** 2)) * (0.7 + 0.6 * largo) : 0;
  const anel = smoothstep(0, 0.05, longe) * (1 - smoothstep(0.09, 0.27 + 0.1 * largo, longe)) * atras * (0.35 + 1.05 * largo);
  const quantos = 9, cx = Math.floor((x + 1) * quantos), cy = Math.floor((y + 1) * quantos);
  let torrao = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = ruido((cx + i) * 7.31 + 0.5, (cy + j) * 5.17 + 0.5, k + 70), b = ruido((cx + i) * 3.77, (cy + j) * 9.13, k + 71), tx = (cx + i + 1.3 * a - 0.15) / quantos - 1, ty = (cy + j + 1.3 * b - 0.15) / quantos - 1;
    const perto = 1 - smoothstep(0.1, 0.42, longe), r = (0.025 + 0.055 * b) * (0.7 + 0.6 * ruido(x * 15, y * 15, k + 12)) * (a + 0.55 * perto > 0.98 ? 1 : 0);
    if (r) torrao = Math.max(torrao, Math.sqrt(Math.max(0, 1 - ((x - tx) ** 2 + (y - ty) ** 2) / r ** 2)) * (0.5 + 0.5 * b));
  }
  const some = (1 - smoothstep(0.84, 0.97, Math.abs(x))) * (1 - smoothstep(0.84, 0.97, Math.abs(y))), cheio = Math.max(anel, monte, torrao * 0.9 * (1 - smoothstep(0, 0.2, poco))) * (1 - smoothstep(0.05, 0.4, poco)) * some;
  const h = clamp(cheio - poco * (0.93 + 0.14 * (grao - 0.5)) + 0.12 * (grao - 0.5) * smoothstep(0.02, 0.2, cheio + poco), -1, 1);
  return [h, Math.max(1 - smoothstep(0.02, 0.1 + 0.1 * largo, longe), smoothstep(0.02, 0.35, poco), smoothstep(0.05, 0.5, cheio)) * some, grao];
}

/**
 * O sulco da pata travada. `k` 0 e 1 são as pontas: atrás do meio, onde cravou; à frente, a terra que ele empurrou. 2 e 3 são o
 * miolo, que se repete. Na emenda o risco só depende de `y`, para uma coisa continuar a outra.
 */
function pontoDoSulco(x: number, y: number, k: number): [number, number, number] {
  const ponta = k < 2, solto = smoothstep(0, 0.3, ponta ? Math.abs(x) : 1 - Math.abs(x)), preso = (n: number, e: number, j: number): number => { const fixo = ruido(3.7, y * n, e); return fixo + (ruido(x * n + 17 * k, y * n, j) - fixo) * solto; };
  const px = ponta ? x / PATA : 0, py = y / PATA + 0.12 * (preso(5, 6, 6 + k) - 0.5), r = Math.hypot(px, py), lado = Math.abs(py), largo = preso(5.5, 9, 9 + k), grao = ruido(x * 22 + 40 * k, y * 22, 44);
  const risca = 1 - 0.3 * ruido(0.5, y * 30, 3) - 0.14 * solto * ruido(x * 3, y * 30, 21 + k), poco = (1 - smoothstep(0.78, 1.04, r)) * risca * (lado < 0.14 ? 0.72 : 1), longe = Math.max(0, r - 1) * PATA;
  const monte = ponta && x > 0 ? Math.exp(-(((r - 1.42) / 0.3) ** 2)) * smoothstep(0.1, 0.9, px / (r || 1)) * (0.9 + 0.5 * largo) : 0;
  const anel = smoothstep(0, 0.05, longe) * (1 - smoothstep(0.08, 0.2 + 0.1 * largo, longe)) * (0.3 + 0.9 * largo) * 0.6, pelota = solto * smoothstep(0.66, 0.8, ruido(x * 12 + 9 * k, y * 12, 33)) * (1 - smoothstep(0.1, 0.34, longe)) * 0.7;
  const some = (1 - smoothstep(0.84, 0.97, Math.abs(y))) * (ponta ? 1 - smoothstep(0.84, 0.97, Math.abs(x)) : 1), cheio = Math.max(anel, monte, pelota) * (1 - smoothstep(0.05, 0.4, poco)) * some;
  return [clamp(cheio - poco + 0.12 * (grao - 0.5) * smoothstep(0.02, 0.2, cheio + poco), -1, 1), Math.max(1 - smoothstep(0.02, 0.08 + 0.1 * largo, longe), smoothstep(0.05, 0.5, cheio)) * some, grao];
}

/** O atlas RGBA: altura, terra mexida, grão. Uma linha por jeito, uma coluna por desenho. */
export function atlasDoCasco(): { dados: Uint8Array; largura: number; altura: number } {
  const largura = LADO_CASCO * VARIANTES_CASCO, altura = LADO_CASCO * JEITOS_CASCO, dados = new Uint8Array(largura * altura * 4);
  for (let j = 0; j < altura; j++) for (let i = 0; i < largura; i++) {
    const k = Math.floor(i / LADO_CASCO), jeito = Math.floor(j / LADO_CASCO), x = (2 * ((i % LADO_CASCO) + 0.5)) / LADO_CASCO - 1, y = (2 * ((j % LADO_CASCO) + 0.5)) / LADO_CASCO - 1, p = jeito === 2 ? pontoDoSulco(x, y, k) : ponto(x, y, k, jeito === 1), o = (j * largura + i) * 4;
    dados[o] = Math.round((p[0] * 0.5 + 0.5) * 255);
    dados[o + 1] = Math.round(p[1] * 255);
    dados[o + 2] = Math.round(p[2] * 255);
    dados[o + 3] = 255;
  }
  return { dados, largura, altura };
}
