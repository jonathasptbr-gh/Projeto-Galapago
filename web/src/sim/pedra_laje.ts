/**
 * O CHÃO FIRME DE PEDRA da montanha (MA3b), gerado em código: lajes rentes,
 * encostadas umas nas outras, que o shader do terreno (`terreno_relevo_view`)
 * lê por baixo do cascalho. Não se mexe nem sai do plano: a textura traz a
 * NORMAL da rocha, e é o sol da hora que mostra a quina e a fenda. Puro e
 * determinístico; repete sem emenda.
 */
import { clamp01, smoothstep, sorteio } from './rng';

/** Lado (px) da textura, quanto (u) do chão ela cobre e quantas placas há em cada lado. */
export const LADO_LAJE = 512;
export const COBRE_LAJE = 7;
const PLACAS = 11;
/** Quantas das divisas entre duas placas somem: as duas viram uma laje só, de contorno irregular. */
const JUNTA = 0.42;
/** Meia largura (fração de placa) da fenda e até onde vai a quina gasta. */
const FENDA = 0.022;
const QUINA = 0.16;

/** Ruído suave que repete a cada `n` células, com a tabela `g` (`n`×`n`): -0,5 a 0,5. */
function suave(g: Float32Array, n: number, u: number, v: number): number {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, a = smoothstep(0, 1, fx), b = smoothstep(0, 1, fy);
  const em = (p: number, q: number): number => g[(q % n) * n + (p % n)];
  return (em(i, j) * (1 - a) + em(i + 1, j) * a) * (1 - b) + (em(i, j + 1) * (1 - a) + em(i + 1, j + 1) * a) * b - 0.5;
}

/** RG: a inclinação da rocha em x e z (0,5 é plana); B: o tom; A: 0 na fenda, 1 na laje. */
export function lajeDoChao(): Uint8Array {
  const L = LADO_LAJE, out = new Uint8Array(L * L * 4), r = sorteio(0x4c1f), n = PLACAS * PLACAS;
  const tabela = (k: number): Float32Array => Float32Array.from({ length: k * k }, () => r());
  const px = tabela(PLACAS), pz = tabela(PLACAS), tom = tabela(PLACAS), torto = [tabela(9), tabela(9), tabela(37), tabela(37)], grao = [tabela(31), tabela(83)], falha = tabela(23);
  const volta = (v: number): number => (v + PLACAS) % PLACAS;
  // As placas que se juntam numa laje: cada uma aponta para a primeira do grupo dela.
  const grupo = Int32Array.from({ length: n }, (_, k) => k), raiz = (k: number): number => { while (grupo[k] !== k) k = grupo[k]; return k; };
  for (let k = 0; k < n; k++) for (const [i, j] of [[1, 0], [0, 1]]) {
    if (r() < JUNTA) grupo[raiz(k)] = raiz(volta(Math.floor(k / PLACAS) + j) * PLACAS + volta((k % PLACAS) + i));
  }
  const grupoDe = Int32Array.from({ length: n }, (_, k) => raiz(k));
  const altura = new Float32Array(L * L), fenda = new Float32Array(L * L), cor = new Float32Array(L * L);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const a = x / L, b = y / L, o = y * L + x;
    // A divisa anda torta, em duas escalas.
    const u = a * PLACAS + 0.9 * suave(torto[0], 9, a, b) + 0.22 * suave(torto[2], 37, a, b), v = b * PLACAS + 0.9 * suave(torto[1], 9, a, b) + 0.22 * suave(torto[3], 37, a, b);
    const cu = Math.floor(u), cv = Math.floor(v);
    let k = 0, dx = 0, dz = 0, perto = Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = volta(cv + j) * PLACAS + volta(cu + i), qx = cu + i + px[q] - u, qz = cv + j + pz[q] - v, d = qx * qx + qz * qz;
      if (d < perto) { perto = d; k = q; dx = qx; dz = qz; }
    }
    const meu = grupoDe[k];
    // Distância à divisa mais próxima com outra laje (a mediatriz entre as duas placas).
    let beira = 1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = volta(cv + j) * PLACAS + volta(cu + i);
      if (grupoDe[q] === meu) continue;
      const ex = cu + i + px[q] - u - dx, ez = cv + j + pz[q] - v - dz, l = Math.hypot(ex, ez);
      beira = Math.min(beira, ((dx + ex / 2) * ex + (dz + ez / 2) * ez) / l);
    }
    // A fenda abre e fecha ao longo da divisa.
    const aberta = beira < QUINA ? smoothstep(-0.2, 0.25, suave(falha, 23, a, b)) : 0, g = suave(grao[0], 31, a, b), f = suave(grao[1], 83, a, b);
    altura[o] = -2.4 * aberta * (1 - smoothstep(0, QUINA, beira)) + 2.6 * g + 0.9 * f;
    fenda[o] = 1 - aberta * (1 - smoothstep(FENDA * 0.3, FENDA * 1.8, beira));
    cor[o] = 0.5 + 0.45 * (tom[meu] - 0.5) + 0.5 * g + 0.4 * f;
  }
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const o = y * L + x, k = o * 4, em = (i: number, j: number): number => altura[((y + j + L) % L) * L + ((x + i + L) % L)];
    // A normal pende para onde a rocha desce.
    out[k] = Math.round(clamp01(0.5 + 0.9 * (em(-1, 0) - em(1, 0))) * 255);
    out[k + 1] = Math.round(clamp01(0.5 + 0.9 * (em(0, -1) - em(0, 1))) * 255);
    out[k + 2] = Math.round(clamp01(cor[o]) * 255);
    out[k + 3] = Math.round(fenda[o] * 255);
  }
  return out;
}
