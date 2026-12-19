/**
 * AC7 — O CONTORNO DO CARTÃO (ferramenta offline, fora do jogo): um polígono
 * convexo (no espaço do `uv`, 0..1) que cobre tudo o que o `alphaTest` do
 * cartão pode deixar passar. O jogo só lê o resultado gravado
 * (`grama_textura.CARTAO_CONTORNO`); daqui sai a conta que o gerou, e o teste
 * (`tests/ac7_cartao_ajustado.test.ts`) a refaz.
 *
 * Conservador, para nada da lâmina ser cortado:
 *
 * - **todos os mips que o cartão usa na tela** (`CONTORNO_NIVEIS`: 0..4; do 5
 *   em diante a textura inteira cabe em ≤ 4 texels e o cartão inteiro em
 *   poucos pixels): a cadeia em caixa 2×2 (a do `generateMipmap`) e, em cada
 *   nível, o filtro bilinear de verdade (centro do texel, `ClampToEdge`),
 *   numa grade de `CONTORNO_GRADE` pontos por lado. O trilinear mistura dois
 *   níveis: passa do corte só se um deles passa, então a união basta;
 * - **margem** (`CONTORNO_MARGEM`, em texels do nível 0) em volta do casco,
 *   que cobre o vão da grade, o arredondamento do filtro na GPU e uma cadeia
 *   de mips um pouco diferente da caixa;
 * - **simplificado por fora**: cada passo tira a aresta cujo prolongamento
 *   das vizinhas soma menos área, sem sair do quadrado (fora dele o
 *   `ClampToEdge` repetiria a base da lâmina), até `CONTORNO_VERTICES`.
 */
export const CONTORNO_CORTE = 0.3;
export const CONTORNO_NIVEIS = 4;
export const CONTORNO_GRADE = 256;
export const CONTORNO_MARGEM = 1.5;
export const CONTORNO_VERTICES = 4;

/** Um nível da cadeia de mips do ALFA (0..1), lado × lado. */
export interface NivelAlfa {
  lado: number;
  alfa: Float32Array;
}

/** A cadeia do alfa em caixa 2×2, do nível 0 até `ate` (inclusive). */
export function mipsDoAlfa(t: { dados: Uint8Array; lado: number }, ate = CONTORNO_NIVEIS): NivelAlfa[] {
  const alfa = new Float32Array(t.lado * t.lado);
  for (let i = 0; i < alfa.length; i++) alfa[i] = t.dados[i * 4 + 3] / 255;
  const niveis: NivelAlfa[] = [{ lado: t.lado, alfa }];
  while (niveis.length <= ate && niveis[niveis.length - 1].lado > 1) {
    const { lado, alfa: a } = niveis[niveis.length - 1];
    const m = lado >> 1;
    const b = new Float32Array(m * m);
    for (let y = 0; y < m; y++) {
      for (let x = 0; x < m; x++) {
        const k = 2 * y * lado + 2 * x;
        b[y * m + x] = (a[k] + a[k + 1] + a[k + lado] + a[k + lado + 1]) / 4;
      }
    }
    niveis.push({ lado: m, alfa: b });
  }
  return niveis;
}

/** O alfa bilinear do nível em (u, v) ∈ [0, 1]² (centro do texel, `ClampToEdge`). */
export function alfaBilinear(n: NivelAlfa, u: number, v: number): number {
  const L = n.lado;
  const x = u * L - 0.5;
  const y = v * L - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number): number =>
    n.alfa[Math.min(L - 1, Math.max(0, j)) * L + Math.min(L - 1, Math.max(0, i))];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

type Ponto = [number, number];

/** Casco convexo (cadeia monótona), anti-horário, sem pontos colineares. */
export function cascoConvexo(pontos: Ponto[]): Ponto[] {
  const p = [...pontos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cruz = (o: Ponto, a: Ponto, b: Ponto): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo: Ponto[] = [];
  for (const q of p) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], q) <= 0) baixo.pop();
    baixo.push(q);
  }
  const cima: Ponto[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], q) <= 0) cima.pop();
    cima.push(q);
  }
  return baixo.slice(0, -1).concat(cima.slice(0, -1));
}

/** Área de um polígono simples (positiva se anti-horário). */
export function areaPoligono(p: readonly (readonly [number, number])[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/**
 * Tira, por fora, a aresta (i, i+1) do polígono convexo: i e i+1 viram o
 * encontro das retas (i−1 → i) e (i+2 → i+1). Devolve o ponto e a área que
 * entra, ou null se as retas não se encontram à frente ou o ponto sai do
 * quadrado [0, 1]².
 */
function tirarAresta(p: readonly Ponto[], i: number): { ponto: Ponto; area: number } | null {
  const n = p.length;
  const a = p[(i - 1 + n) % n];
  const b = p[i];
  const c = p[(i + 1) % n];
  const d = p[(i + 2) % n];
  const r: Ponto = [b[0] - a[0], b[1] - a[1]];
  const s: Ponto = [c[0] - d[0], c[1] - d[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  // b + t·r = c + w·s
  const t = ((c[0] - b[0]) * s[1] - (c[1] - b[1]) * s[0]) / den;
  const w = ((c[0] - b[0]) * r[1] - (c[1] - b[1]) * r[0]) / den;
  if (t < 0 || w < 0) return null;
  const ponto: Ponto = [b[0] + t * r[0], b[1] + t * r[1]];
  const eps = 1e-9;
  if (ponto[0] < -eps || ponto[0] > 1 + eps || ponto[1] < -eps || ponto[1] > 1 + eps) return null;
  ponto[0] = Math.min(1, Math.max(0, ponto[0]));
  ponto[1] = Math.min(1, Math.max(0, ponto[1]));
  return { ponto, area: Math.abs(areaPoligono([b, ponto, c])) };
}

/** Simplifica por fora (o resultado contém o polígono de entrada) até `n` vértices. */
export function simplificarPorFora(poligono: readonly Ponto[], n: number): Ponto[] {
  let p = poligono.map((q) => [q[0], q[1]] as Ponto);
  while (p.length > n) {
    let melhor = -1;
    let menor = Infinity;
    let ponto: Ponto = [0, 0];
    for (let i = 0; i < p.length; i++) {
      const r = tirarAresta(p, i);
      if (r && r.area < menor) {
        menor = r.area;
        melhor = i;
        ponto = r.ponto;
      }
    }
    if (melhor < 0) break;
    const j = (melhor + 1) % p.length;
    const novo: Ponto[] = [];
    for (let i = 0; i < p.length; i++) {
      if (i === melhor) novo.push(ponto);
      else if (i !== j) novo.push(p[i]);
    }
    p = cascoConvexo(novo);
  }
  return p;
}

/**
 * O contorno do cartão (uv, anti-horário, ≤ `vertices` pontos). Determinístico:
 * a textura é de semente fixa, então o polígono é o mesmo em todo aparelho.
 */
export function contornoDoCartao(
  t: { dados: Uint8Array; lado: number },
  opcoes: { niveis?: number; grade?: number; margem?: number; vertices?: number; corte?: number } = {}
): Ponto[] {
  const niveis = mipsDoAlfa(t, opcoes.niveis ?? CONTORNO_NIVEIS);
  const G = opcoes.grade ?? CONTORNO_GRADE;
  const corte = (opcoes.corte ?? CONTORNO_CORTE) - 0.5 / 255;
  const pontos: Ponto[] = [];
  for (const n of niveis) {
    for (let j = 0; j <= G; j++) {
      for (let i = 0; i <= G; i++) {
        if (alfaBilinear(n, i / G, j / G) >= corte) pontos.push([i / G, j / G]);
      }
    }
  }
  if (pontos.length === 0) return [[0, 0], [1, 0], [1, 1], [0, 1]];
  const m = (opcoes.margem ?? CONTORNO_MARGEM) / t.lado;
  const comMargem: Ponto[] = [];
  for (const [u, v] of cascoConvexo(pontos)) {
    for (const [du, dv] of [[-m, -m], [m, -m], [m, m], [-m, m]]) {
      comMargem.push([Math.min(1, Math.max(0, u + du)), Math.min(1, Math.max(0, v + dv))]);
    }
  }
  return simplificarPorFora(cascoConvexo(comMargem), opcoes.vertices ?? CONTORNO_VERTICES);
}
