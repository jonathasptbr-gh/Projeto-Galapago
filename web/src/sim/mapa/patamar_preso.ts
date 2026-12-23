/**
 * MA4: há em volta do ponto um patamar de onde não se volta? A área menor que o
 * recanto da regra do pulo (`REGRA_MONTANHA.recanto`) o jogo já recusa; a maior
 * não pode existir. Olha o chão numa malha de `PASSO` u: as áreas ligadas a pé
 * e, entre elas, os pulos que a regra deixa. Puro.
 */
import { REGRA_MONTANHA, REGRA_RELEVO } from '../mundo';

/** Meio lado (u) do quadrado olhado, a malha (u) e o alcance (u) do pulo. */
const MEIO = 84;
const PASSO = 1;
const PULO = 3;
/** Do recanto da regra, quanto da área já conta: a malha grossa perde a beira. */
const FOLGA_DA_AREA = 0.5;
const N = (2 * MEIO) / PASSO;
const DIRECOES = [[1, 0], [0, 1], [1, 1], [1, -1]].flatMap(([a, b]) => [[a, b], [-a, -b]]);

export function patamarSemVolta(cx: number, cz: number, chao: (x: number, z: number) => number): boolean {
  const n = N + 1, h = new Float32Array(n * n), area = new Int32Array(N * N).fill(-1), limite = Math.tan((REGRA_RELEVO.andarMaxGraus * Math.PI) / 180) * PASSO;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) h[k++] = chao(cx - MEIO + i * PASSO, cz - MEIO + j * PASSO);
  const anda = (i: number, j: number): boolean => {
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
    return Math.hypot(b - a, d - b) <= limite && Math.hypot(d - c, c - a) <= limite;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!anda(i, j)) area[j * N + i] = -2;
  const tam: number[] = [], sai: boolean[] = [], fila = new Int32Array(N * N);
  for (let t = 0; t < N * N; t++) {
    if (area[t] !== -1) continue;
    const a = tam.length;
    let fim = 1, naBeira = false;
    fila[0] = t;
    area[t] = a;
    for (let q = 0; q < fim; q++) {
      const w = fila[q], i = w % N, j = (w - i) / N;
      if (i === 0 || j === 0 || i === N - 1 || j === N - 1) naBeira = true;
      for (const v of [i > 0 ? w - 1 : w, i < N - 1 ? w + 1 : w, j > 0 ? w - N : w, j < N - 1 ? w + N : w]) if (area[v] === -1) { area[v] = a; fila[fim++] = v; }
    }
    tam.push(fim * PASSO * PASSO);
    sai.push(naBeira);
  }
  const grande = REGRA_MONTANHA.recanto * FOLGA_DA_AREA;
  if (tam.every((q, a) => sai[a] || q < grande)) return false;
  // De quem se pula para quem; a volta se espalha a partir das que chegam à beira do quadrado.
  const pulos = new Set<number>();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = area[j * N + i];
    if (a < 0 || sai[a]) continue;
    for (const [dx, dz] of DIRECOES) for (let q = 1; q * Math.hypot(dx, dz) * PASSO <= PULO; q++) {
      const pi = i + dx * q, pj = j + dz * q;
      if (pi < 0 || pj < 0 || pi >= N || pj >= N) break;
      const b = area[pj * N + pi], sobe = h[pj * n + pi] - h[j * n + i];
      // A queda alta em área pequena a regra recusa.
      if (b < 0 || b === a || sobe > REGRA_RELEVO.puloSobe || -sobe > REGRA_MONTANHA.puloDesce || (-sobe > REGRA_RELEVO.puloSobe && tam[b] < REGRA_MONTANHA.recanto)) continue;
      pulos.add(a * tam.length + b);
    }
  }
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const p of pulos) {
      const b = p % tam.length, a = (p - b) / tam.length;
      if (!sai[a] && sai[b]) sai[a] = mudou = true;
    }
  }
  return tam.some((q, a) => !sai[a] && q >= grande);
}
