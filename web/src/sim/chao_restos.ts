/**
 * O DESENHO DA TERRA EXPOSTA (LC10), pintado em código: um ladrilho que se
 * repete sem emenda, com torrão, rachadura e raiz. A cor é do shader do chão
 * (`chao_view`); pedra, graveto e folha são peças soltas (`mapa/terra_solta`).
 * Puro: a mesma semente dá os mesmos bytes.
 */
import { hash2 } from './mapa/ruido';
import { clamp01 } from './rng';

/** Lado (px) do ladrilho. */
export const LADO_RESTOS = 256;
/** Lado (u de mundo) que ele cobre. */
export const RESTOS_U = 6.4;
/** O valor de R que não escurece nem clareia a terra. */
export const TOM_TERRA = 0.6;
/** Quanto (px) o contorno do torrão entorta. */
const TORTO = 5;
/** Quantas raízes no ladrilho. */
const RAIZES = 9;
/** Quanto (rad) a raiz entorta no comprimento dela. */
const TORCE = 2.6;
const PX = LADO_RESTOS / RESTOS_U;
const S_RESTOS = 81043;

const volta = (v: number): number => ((v % LADO_RESTOS) + LADO_RESTOS) % LADO_RESTOS;

/** Torrões num quadriculado de `celulas`: a distância (em células) ao centro mais perto, a fresta até o segundo (zero na rachadura) e o sorteio do torrão. */
function torroes(celulas: number, sal: number): (x: number, y: number) => { perto: number; fresta: number; qual: number } {
  // Os centros saem uma vez por célula: por pixel, o sorteio pesava na entrada do jogo.
  const px = new Float32Array(celulas * celulas), py = new Float32Array(celulas * celulas), sorte = new Float32Array(celulas * celulas);
  for (let v = 0; v < celulas; v++) for (let u = 0; u < celulas; u++) {
    const k = v * celulas + u;
    px[k] = 0.1 + 0.8 * hash2(u, v, sal);
    py[k] = 0.1 + 0.8 * hash2(u, v, sal + 1);
    sorte[k] = hash2(u, v, sal + 2);
  }
  const saida = { perto: 0, fresta: 0, qual: 0 };
  return (x, y) => {
    const u = (x / LADO_RESTOS) * celulas, v = (y / LADO_RESTOS) * celulas, iu = Math.floor(u), iv = Math.floor(v);
    let a = 81, b = 81, qual = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((iv + j + celulas) % celulas) * celulas + ((iu + i + celulas) % celulas), dx = iu + i + px[k] - u, dy = iv + j + py[k] - v, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; qual = sorte[k]; } else if (d < b) b = d;
    }
    saida.perto = Math.sqrt(a);
    saida.fresta = Math.sqrt(b) - saida.perto;
    saida.qual = qual;
    return saida;
  };
}

/** RG: a luz (R) e a cobertura de raiz (G). */
export function ladrilhoDosRestos(): Uint8Array {
  const n = LADO_RESTOS, luz = new Float32Array(n * n), raiz = new Float32Array(n * n);
  const grandes = torroes(9, S_RESTOS), miudos = torroes(27, S_RESTOS + 10);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // Torrão grande com rachadura só entre alguns, e o farelo miúdo por cima.
    // O contorno deles anda um pouco para lá e para cá: reto, o torrão lia como ladrilho.
    const t = (k: number, f: number): number => TORTO * Math.sin((2 * Math.PI * k) / n + f), a = x + t(5 * y, 0) + t(11 * y + 3 * x, 1.7) / 2, b = y + t(4 * x, 2.1) + t(13 * x - 2 * y, 0.6) / 2;
    const g = grandes((a + n) % n, (b + n) % n), m = miudos((a + n) % n, (b + n) % n);
    const racha = g.qual > 0.45 ? 0.32 * (1 - clamp01(g.fresta / 0.12)) : 0;
    luz[y * n + x] = TOM_TERRA + (g.qual - 0.5) * 0.1 - racha + (m.qual - 0.5) * 0.3 - 0.4 * clamp01(m.perto - 0.3) + (hash2(x, y, S_RESTOS + 20) - 0.5) * 0.07;
  }
  /** Pinta um pedaço de raiz: `forma(dx, dy)` (px) devolve a cobertura, a luz e a sombra dela no chão. */
  const pedaco = (cx: number, cy: number, raio: number, forma: (dx: number, dy: number) => { cobre: number; luz: number; sombra: number }): void => {
    for (let j = -Math.ceil(raio); j <= raio; j++) for (let i = -Math.ceil(raio); i <= raio; i++) {
      const k = volta(Math.floor(cy) + j) * n + volta(Math.floor(cx) + i), f = forma(Math.floor(cx) + i + 0.5 - cx, Math.floor(cy) + j + 0.5 - cy);
      luz[k] *= 1 - 0.55 * clamp01(f.sombra) * (1 - f.cobre);
      if (f.cobre <= 0) continue;
      luz[k] += (f.luz - luz[k]) * f.cobre;
      raiz[k] = Math.max(raiz[k], f.cobre);
    }
  };
  const h = (i: number, s: number): number => hash2(i, s, S_RESTOS + 30);
  // Uma haste torta que afina.
  for (let i = 0; i < RAIZES; i++) {
    let x = h(i, 100) * n, y = h(i, 101) * n, rumo = h(i, 102) * Math.PI * 2;
    const passos = Math.ceil(((0.9 + 1.1 * h(i, 90)) * PX) / 2), grossa = (0.05 + 0.04 * h(i, 91)) * PX, giro = (h(i, 103) - 0.5) * TORCE;
    for (let p = 0; p < passos; p++) {
      const w = grossa * (1 - 0.72 * (p / passos)), c = Math.cos(rumo), q = Math.sin(rumo);
      pedaco(x, y, w + 3, (dx, dy) => {
        const v = -dx * q + dy * c, d = Math.hypot(dx, dy);
        return { cobre: clamp01(w - d + 0.5), luz: 0.5 * (1 - 0.42 * (v / Math.max(w, 0.5)) ** 2), sombra: clamp01(1 - (d - w) / 3) * 0.35 };
      });
      rumo += giro / passos + (h(i * 97 + p, 104) - 0.5) * TORCE * 0.16;
      x += Math.cos(rumo) * 2;
      y += Math.sin(rumo) * 2;
    }
  }
  const dados = new Uint8Array(n * n * 2), byte = (v: number): number => Math.round(clamp01(v) * 255);
  for (let k = 0; k < n * n; k++) dados.set([byte(luz[k]), byte(raiz[k])], k * 2);
  return dados;
}
