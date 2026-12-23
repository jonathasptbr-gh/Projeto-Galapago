/**
 * O DESENHO DA TERRA EXPOSTA (LC10), pintado em código: um ladrilho que se
 * repete sem emenda, com torrão, rachadura, pedrinha, graveto, raiz e folha
 * seca. A cor e a quantidade de folha são do shader do chão (`chao_view`).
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
/** Quantos de cada no ladrilho; a folha entra aos poucos, pela estação. */
const QUANTOS = { raizes: 9, gravetos: 40, pedras: 170, folhas: 190 } as const;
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

/** A luz da terra sem nada em cima: a mesma nos dois ladrilhos, feita uma vez. */
let terra: Float32Array | null = null;
function soTerra(): Float32Array {
  const n = LADO_RESTOS, luz = new Float32Array(n * n);
  const grandes = torroes(9, S_RESTOS), miudos = torroes(27, S_RESTOS + 10);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // Torrão grande com rachadura só entre alguns, e o farelo miúdo por cima.
    const g = grandes(x, y), m = miudos(x, y);
    const racha = g.qual > 0.45 ? 0.32 * (1 - clamp01(g.fresta / 0.12)) : 0;
    luz[y * n + x] = TOM_TERRA + (g.qual - 0.5) * 0.2 - racha + (m.qual - 0.5) * 0.46 - 0.46 * clamp01(m.perto - 0.3) + (hash2(x, y, S_RESTOS + 20) - 0.5) * 0.07;
  }
  return luz;
}

/**
 * RGBA: a luz (R), a cobertura de pedra e madeira (G), a da folha (B) e quanto
 * é madeira (A). `parede`: o do barranco, só com torrão e pedra, porque raiz
 * pintada em pé foi recusada (a de lá é objeto).
 */
export function ladrilhoDosRestos(parede = false): Uint8Array {
  const n = LADO_RESTOS, luz = (terra ??= soTerra()).slice(), duro = new Float32Array(n * n), folha = new Float32Array(n * n), madeira = new Float32Array(n * n).fill(0.5);
  /** Pinta uma peça: `forma(dx, dy)` (px) devolve [cobertura, luz] ou a sombra dela no chão. */
  const peca = (cx: number, cy: number, raio: number, alvo: Float32Array, lenho: number, forma: (dx: number, dy: number) => { cobre: number; luz: number; sombra: number }): void => {
    for (let j = -Math.ceil(raio); j <= raio; j++) for (let i = -Math.ceil(raio); i <= raio; i++) {
      const k = volta(Math.floor(cy) + j) * n + volta(Math.floor(cx) + i), f = forma(Math.floor(cx) + i + 0.5 - cx, Math.floor(cy) + j + 0.5 - cy);
      luz[k] *= 1 - 0.55 * clamp01(f.sombra) * (1 - f.cobre);
      if (f.cobre <= 0) continue;
      luz[k] += (f.luz - luz[k]) * f.cobre;
      for (const c of [duro, folha]) c[k] = c === alvo ? Math.max(c[k], f.cobre) : c[k] * (1 - f.cobre);
      madeira[k] += (lenho - madeira[k]) * f.cobre;
    }
  };
  const h = (i: number, s: number): number => hash2(i, s, S_RESTOS + 30);
  /** Haste torta que afina: a raiz e o graveto. */
  const haste = (i: number, s: number, comp: number, grossa: number, torce: number, claro: number): void => {
    let x = h(i, s) * n, y = h(i, s + 1) * n, rumo = h(i, s + 2) * Math.PI * 2;
    const passos = Math.ceil(comp / 2), giro = (h(i, s + 3) - 0.5) * torce;
    for (let p = 0; p < passos; p++) {
      const w = grossa * (1 - 0.72 * (p / passos)), c = Math.cos(rumo), q = Math.sin(rumo);
      peca(x, y, w + 3, duro, 1, (dx, dy) => {
        const v = -dx * q + dy * c, d = Math.hypot(dx, dy);
        return { cobre: clamp01(w - d + 0.5), luz: claro * (1 - 0.42 * (v / Math.max(w, 0.5)) ** 2), sombra: clamp01(1 - (d - w) / 3) * 0.35 };
      });
      rumo += giro / passos + (h(i * 97 + p, s + 4) - 0.5) * torce * 0.16;
      x += Math.cos(rumo) * 2;
      y += Math.sin(rumo) * 2;
    }
  };
  if (!parede) for (let i = 0; i < QUANTOS.raizes; i++) haste(i, 100, (0.9 + 1.1 * h(i, 90)) * PX, (0.05 + 0.04 * h(i, 91)) * PX, 2.6, 0.5);
  for (let i = 0; i < QUANTOS.pedras; i++) {
    // Muitas miúdas e poucas maiores, achatadas e tortas.
    const r = (0.035 + 0.13 * h(i, 200) ** 3) * PX, a = h(i, 201) * Math.PI, c = Math.cos(a), s = Math.sin(a), chata = 0.62 + 0.3 * h(i, 202), tom = 0.5 + 0.32 * h(i, 203);
    peca(h(i, 204) * n, h(i, 205) * n, r * 1.7 + 2, duro, 0, (dx, dy) => {
      const u = dx * c + dy * s, v = (-dx * s + dy * c) / chata, t = Math.atan2(v, u), d = Math.hypot(u, v), beira = r * (1 + 0.13 * Math.cos(3 * t + i) + 0.07 * Math.cos(5 * t + i * 2));
      return { cobre: clamp01(beira - d + 0.5), luz: tom * (1.12 - 0.5 * (d / beira) ** 3), sombra: clamp01(1 - (d - beira) / (r * 0.6 + 1)) };
    });
  }
  if (!parede) for (let i = 0; i < QUANTOS.gravetos; i++) haste(i, 300, (0.35 + 0.65 * h(i, 290)) * PX, (0.02 + 0.02 * h(i, 291)) * PX, 0.7, 0.72);
  if (!parede) for (let i = 0; i < QUANTOS.folhas; i++) {
    // A ordem (i) vira a altura da cobertura: o shader mostra as primeiras fora do outono e todas nele.
    const meia = (0.09 + 0.06 * h(i, 400)) * PX, a = h(i, 401) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), gorda = 0.42 + 0.2 * h(i, 402), tom = 0.4 + 0.42 * h(i, 403), dobra = (h(i, 404) - 0.5) * 0.5, sempre = i < QUANTOS.folhas * 0.3 ? 1 : 0.5;
    peca(h(i, 405) * n, h(i, 406) * n, meia * 1.4 + 2, folha, 0.5, (dx, dy) => {
      const u = (dx * c + dy * s) / meia, v = (-dx * s + dy * c) / meia, w = Math.abs(u) < 1 ? gorda * (1 - u * u) ** 0.75 : u < 0 && u > -1.3 ? 0.06 : 0;
      const cobre = w > 0 ? clamp01((w - Math.abs(v)) * meia + 0.5) * sempre : 0;
      return { cobre, luz: tom * (1 + (v > 0 ? dobra : -dobra)) * (Math.abs(v) < 0.06 ? 1.15 : 1), sombra: sempre < 1 ? 0 : 0.5 * clamp01(1 - (Math.hypot(u, v / gorda) - 1) * 3) };
    });
  }
  const dados = new Uint8Array(n * n * 4), byte = (v: number): number => Math.round(clamp01(v) * 255);
  for (let k = 0; k < n * n; k++) dados.set([byte(luz[k]), byte(duro[k]), byte(folha[k]), byte(madeira[k])], k * 4);
  return dados;
}
