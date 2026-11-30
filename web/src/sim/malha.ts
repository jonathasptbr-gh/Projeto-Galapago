/**
 * MALHA DE POLÍGONOS DA CLAREIRA (2026-12-01, terceiro pedido do operador).
 *
 * A transparência deixou de ser uma bolha em volta do animal e virou um
 * CAMINHO de polígonos: o mapa é coberto por uma malha de células de 3 a 6
 * lados, arestas de tamanhos diferentes, e a clareira liga/desliga a
 * transparência COMPLETA de cada célula. Quem seleciona as células ativas é
 * `sim/clareira.ts`; aqui só nasce e é provada a malha.
 *
 * Como: sementes num grid sacudido (jitter determinístico) e células de
 * VORONOI recortadas no retângulo do mapa. Voronoi dá exatamente o que o
 * operador descreveu — polígonos convexos, lados variados, arestas
 * irregulares, vizinhos encaixados. Células com mais de 6 lados são divididas
 * por uma diagonal interna (as duas metades também ficam convexas), então o
 * resultado fica na faixa 3..6.
 *
 * Nada de `Math.random`: a semente fixa dá a MESMA malha em qualquer aparelho,
 * e a prova consegue medir cobertura, lados e determinismo.
 *
 * Tudo em unidades de MUNDO (`x`, `z`), o mesmo espaço do chão e da câmera.
 */

import { MAP } from '../types';

/** Semente fixa de design: a malha é a mesma em todo aparelho e em todo quadro. */
export const SEMENTE_MALHA = 20261201;

/** Sacudida das sementes, em fração da célula do grid (0,7 = ±35%). */
export const JITTER_MALHA = 0.7;

/** Um polígono convexo de 3..6 lados, em coordenadas de mundo. */
export interface Poligono {
  /** Índice estável na malha (a máscara usa). */
  id: number;
  /** Vértices em ordem (horária ou anti-horária, sempre convexos). */
  pontos: [number, number][];
  /** Centro médio dos vértices (dentro do polígono, por ser convexo). */
  centro: [number, number];
  /** Caixa alinhada: [x0, z0, x1, z1]. */
  caixa: [number, number, number, number];
  /** `pontos.length` (3..6). */
  lados: number;
}

/** A malha inteira, já no espaço do mapa. */
export interface Malha {
  poligonos: Poligono[];
  largura: number;
  altura: number;
  origem: [number, number];
  espacamento: number;
}

/** LCG determinístico (o mesmo de `vegetacao.ts`). */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function area(pontos: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    const q = pontos[(i + 1) % pontos.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

/**
 * Recorta o polígono convexo pela metade de plano mais perto de `p` que de `q`:
 * `(x − (p+q)/2) · (q−p) <= 0`. Sutherland-Hodgman, preservando a ordem.
 */
function recortar(
  pontos: [number, number][],
  p: [number, number],
  q: [number, number]
): [number, number][] {
  const ax = q[0] - p[0];
  const az = q[1] - p[1];
  const c = (q[0] * q[0] + q[1] * q[1] - p[0] * p[0] - p[1] * p[1]) / 2;
  const out: [number, number][] = [];
  for (let i = 0; i < pontos.length; i++) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    const da = ax * a[0] + az * a[1] - c;
    const db = ax * b[0] + az * b[1] - c;
    if (da <= 1e-9) out.push(a);
    if ((da < -1e-9 && db > 1e-9) || (da > 1e-9 && db < -1e-9)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  // Remove duplicados/colineares acumulados pelo recorte.
  const limpo: [number, number][] = [];
  for (const v of out) {
    const u = limpo[limpo.length - 1];
    if (!u || Math.hypot(v[0] - u[0], v[1] - u[1]) > 1e-6) limpo.push(v);
  }
  if (limpo.length > 2) {
    const a = limpo[0];
    const b = limpo[limpo.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1e-6) limpo.pop();
  }
  return limpo;
}

/** Monta o polígono final (centro, caixa, área) ou `null` se degenerado. */
function criar(pontos: [number, number][], id: number): Poligono | null {
  if (pontos.length < 3 || Math.abs(area(pontos)) < 1e-6) return null;
  let sx = 0;
  let sz = 0;
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const p of pontos) {
    sx += p[0];
    sz += p[1];
    if (p[0] < x0) x0 = p[0];
    if (p[1] < z0) z0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > z1) z1 = p[1];
  }
  return {
    id,
    pontos,
    centro: [sx / pontos.length, sz / pontos.length],
    caixa: [x0, z0, x1, z1],
    lados: pontos.length,
  };
}

/**
 * Divide um polígono de mais de 6 lados por uma diagonal interna. A diagonal
 * entre os vértices 0 e `gap` gera duas peças convexas; `gap = 4` deixa as duas
 * com no máximo 6 lados (e nunca menos de 3). Recursivo para n > 8.
 */
function dividir(pontos: [number, number][]): [number, number][][] {
  const n = pontos.length;
  if (n <= 6) return [pontos];
  const gap = Math.min(4, n - 3);
  const a = pontos.slice(0, gap + 1);
  const b = [...pontos.slice(gap), pontos[0]];
  return [...dividir(a), ...dividir(b)];
}

/** Hash estável de um ponto (para sortear a divisão em triângulos). */
function hashMalha(x: number, z: number): number {
  let h =
    Math.imul(Math.round(x * 997), 0x27d4eb2d) ^
    Math.imul(Math.round(z * 991), 0x165667b1) ^
    Math.imul(SEMENTE_MALHA, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * De vez em quando divide uma célula de 4–6 lados em TRIÂNGULO + resto, pela
 * diagonal 0–2. É o que garante os 3 lados pedidos: Voronoi puro quase não cria
 * triângulos, e a variedade 3–6 é o desenho que o operador quer ver. As duas
 * peças continuam convexas e a divisão é determinística (hash do centro).
 */
function talvezTres(pontos: [number, number][]): [number, number][][] {
  const n = pontos.length;
  if (n < 4) return [pontos];
  let cx = 0;
  let cz = 0;
  for (const p of pontos) {
    cx += p[0];
    cz += p[1];
  }
  cx /= n;
  cz /= n;
  const prob = n === 4 ? 0.22 : n === 5 ? 0.12 : 0.08;
  if (hashMalha(cx, cz) >= prob) return [pontos];
  const tri: [number, number][] = [pontos[0], pontos[1], pontos[2]];
  const resto: [number, number][] = [pontos[0], pontos[2], ...pontos.slice(3)];
  return [tri, resto];
}

/** Ponto dentro do polígono convexo (sinal das arestas; aceita qualquer giro). */
export function dentroDoPoligono(p: Poligono, x: number, z: number): boolean {
  const pts = p.pontos;
  let positivo = false;
  let negativo = false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const v = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (v > 1e-9) positivo = true;
    else if (v < -1e-9) negativo = true;
    if (positivo && negativo) return false;
  }
  return true;
}

/**
 * Gera a malha. `largura`/`altura` são em células (unidades de mundo) e
 * `origem` é o canto `[x0, z0]`. `espacamento` é o lado médio da célula do
 * grid de sementes: menor = mais polígonos, mais finos.
 */
export function gerarMalha(
  largura: number,
  altura: number,
  origem: [number, number] = [MAP.X0, MAP.Z0],
  espacamento = 1.25,
  semente = SEMENTE_MALHA
): Malha {
  const w = Math.max(0.5, Number.isFinite(largura) ? largura : MAP.W);
  const h = Math.max(0.5, Number.isFinite(altura) ? altura : MAP.H);
  const esp = Math.min(4, Math.max(0.5, Number.isFinite(espacamento) ? espacamento : 1.25));
  const x0 = origem[0];
  const z0 = origem[1];
  const x1 = x0 + w;
  const z1 = z0 + h;

  // Sementes num grid sacudido que CABE no mapa (o centro da célula é jitter).
  const cols = Math.max(1, Math.round(w / esp));
  const rows = Math.max(1, Math.round(h / esp));
  const cw = w / cols;
  const ch = h / rows;
  const r = sorteio(semente);
  const sementes: [number, number][] = [];
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const jx = 0.5 + (r() - 0.5) * JITTER_MALHA;
      const jz = 0.5 + (r() - 0.5) * JITTER_MALHA;
      sementes.push([x0 + (ix + jx) * cw, z0 + (iz + jz) * ch]);
    }
  }

  // Hash espacial: só vizinhos a até ~3 células podem cortar a célula.
  const ladoHash = Math.max(0.5, esp * 2.5);
  const grade = new Map<string, number[]>();
  const chave = (x: number, z: number) =>
    `${Math.floor((x - x0) / ladoHash)},${Math.floor((z - z0) / ladoHash)}`;
  for (let i = 0; i < sementes.length; i++) {
    const s = sementes[i];
    const k = chave(s[0], s[1]);
    const lista = grade.get(k);
    if (lista) lista.push(i);
    else grade.set(k, [i]);
  }

  const brutos: [number, number][][] = [];
  for (let i = 0; i < sementes.length; i++) {
    const p = sementes[i];
    let celula: [number, number][] = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    const hx = Math.floor((p[0] - x0) / ladoHash);
    const hz = Math.floor((p[1] - z0) / ladoHash);
    for (let gz = hz - 1; gz <= hz + 1 && celula.length >= 3; gz++) {
      for (let gx = hx - 1; gx <= hx + 1 && celula.length >= 3; gx++) {
        const lista = grade.get(`${gx},${gz}`);
        if (!lista) continue;
        for (const j of lista) {
          if (j === i) continue;
          celula = recortar(celula, p, sementes[j]);
          if (celula.length < 3) break;
        }
      }
    }
    if (celula.length >= 3) {
      for (const parte of dividir(celula)) {
        for (const pedaco of talvezTres(parte)) if (pedaco.length >= 3) brutos.push(pedaco);
      }
    }
  }

  const poligonos: Poligono[] = [];
  for (const pontos of brutos) {
    const p = criar(pontos, poligonos.length);
    if (p) poligonos.push(p);
  }
  return { poligonos, largura: w, altura: h, origem: [x0, z0], espacamento: esp };
}
