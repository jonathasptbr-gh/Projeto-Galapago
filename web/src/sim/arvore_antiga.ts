/**
 * A CAÍDA ANTIGA COM O TRONCO DA ESPÉCIE (RT5b). Lógica pura.
 *
 * O tronco da árvore em pé (`Troncos_<Espécie>_<n>`) deitado rente ao chão,
 * seco e com musgo, sem folha: os galhos que saem dele partiram, uns no toco e
 * uns mais longos. Cada forma antiga guarda o que a distingue — a rolada, as
 * raízes nuas da arrancada, a quebra oca da partida. A longa, do corte de
 * serra (`Troncos_caidos_1`), segue com o desenho dela.
 *
 * O eixo, o comprimento e o raio (contato, ponte, abrigo) são os da forma
 * (`caidos_malha.COMPRIMENTO_CAIDO`, `caidas.RAIO_CAIDO`); aqui só o desenho.
 */
import { SEP, centrosDosVertices } from './arvore_deitada';
import { COMPRIMENTO_CAIDO, MUSGO, Oficina, RAIZES_ANTIGA, SECO_CLARO, bocaOca, musgo, pontaQuebrada, raizeiraNua, type MalhaCaido } from './caidos_malha';
import { misturarHex } from './cor';
import { DOBRA_DA_CASCA, amaciarNormais } from './normal_macia';
import { clamp, smoothstep, sorteio } from './rng';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

/** O que cada forma antiga guarda (u, escala 1 da malha). */
interface FormaAntiga {
  raio: number;
  /** Onde o tronco começa no eixo. */
  x0: number;
  pe: 'quebrado' | 'raizes';
  /** Onde parte em dois (fração do comprimento). */
  quebra?: number;
  /** Quantos galhos ficam compridos (os outros viram toco) e quantas almofadas de musgo. */
  longos: number;
  musgo: number;
}
export const ANTIGAS: Readonly<Record<string, FormaAntiga>> = {
  Troncos_caidos: { raio: 0.27, x0: 0, pe: 'quebrado', longos: 2, musgo: 6 },
  Troncos_caidos_2: { raio: 0.14, x0: 0.12, pe: 'raizes', longos: 5, musgo: 4 },
  Troncos_caidos_3: { raio: 0.16, x0: 0, pe: 'quebrado', quebra: 0.54, longos: 3, musgo: 9 },
};

/** A malha da antiga feita da árvore em pé da `copa` (`Folhas_*`), ou a mesma, se a forma tem desenho próprio. */
export function nomeDaAntigaInteira(malha: string, copa: string): string {
  return ANTIGAS[malha] ? `${malha}${SEP}${copa.replace(/^Folhas_/, 'Troncos_')}` : malha;
}

/** Um vértice da árvore em pé: o lugar, o centro da peça ali e a cor. */
interface Vertice { p: V3; c: V3; cor: string }
interface Peca { tris: Vertice[][]; baixo: V3; alto: V3; grosso: number }

export function pecasDoTronco(tronco: { v: ArrayLike<number>; c: readonly string[] }): Peca[] {
  const { centros, peca } = centrosDosVertices(tronco.v);
  const de = (a: ArrayLike<number>, i: number): V3 => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  const pecas = new Map<number, Peca>();
  for (let i = 0; i < tronco.c.length; i += 3) {
    const t = [i, i + 1, i + 2].map((k) => ({ p: de(tronco.v, k), c: de(centros, k), cor: tronco.c[k] }));
    let g = pecas.get(peca[i]);
    if (!g) pecas.set(peca[i], (g = { tris: [], baixo: t[0].c, alto: t[0].c, grosso: 0 }));
    g.tris.push(t);
    for (const q of t) {
      if (q.c[1] < g.baixo[1]) g.baixo = q.c;
      if (q.c[1] > g.alto[1]) g.alto = q.c;
    }
  }
  for (const g of pecas.values()) {
    const meio = mul(soma(g.baixo, g.alto), 0.5), perto = g.tris.flat().map((q) => Math.hypot(...sub(q.p, q.c)));
    g.grosso = perto.reduce((s, d) => s + d, 0) / perto.length;
    // A peça deitada (raiz, galho reto de lado) tem as pontas pelo comprimento, não pela altura.
    const longe = g.tris.flat().reduce((a, q) => (Math.hypot(...sub(q.c, meio)) > Math.hypot(...sub(a, meio)) ? q.c : a), meio);
    const outro = g.tris.flat().reduce((a, q) => (Math.hypot(...sub(q.c, longe)) > Math.hypot(...sub(a, longe)) ? q.c : a), longe);
    [g.baixo, g.alto] = longe[1] < outro[1] ? [longe, outro] : [outro, longe];
  }
  return [...pecas.values()];
}

/** O fuste, do pé ao alto: a peça mais robusta e baixa do meio e as que emendam nela, ponta com ponta. As raízes, que correm para longe no chão, não contam. */
export function cadeiaDoFuste(pecas: readonly Peca[]): Peca[] {
  const altura = (g: Peca): number => g.alto[1] - g.baixo[1];
  const doMeio = pecas.filter((g) => Math.hypot(g.baixo[0], g.baixo[2]) < 0.35 && !g.tris.some((t) => t.some((q) => q.p[1] < 0.4 && Math.hypot(q.p[0], q.p[2]) > 0.6)));
  const maior = (gs: readonly Peca[], nota: (g: Peca) => number): Peca => gs.reduce((a, g) => (nota(g) > nota(a) ? g : a));
  const cadeia = [maior(doMeio, (g) => (altura(g) * g.grosso ** 2) / (1 + g.baixo[1]))];
  const perto = (a: V3, b: V3, g: Peca): boolean => Math.hypot(...sub(a, b)) < Math.max(0.12, 1.2 * g.grosso);
  for (;;) {
    const pe = cadeia[0];
    const antes = doMeio.filter((g) => !cadeia.includes(g) && altura(g) > 0.2 && perto(g.alto, pe.baixo, pe) && g.grosso > 0.8 * pe.grosso);
    if (!antes.length) break;
    cadeia.unshift(maior(antes, (g) => g.grosso));
  }
  for (;;) {
    const fim = cadeia[cadeia.length - 1];
    const segue = pecas.filter((g) => !cadeia.includes(g) && altura(g) > 0.2 && perto(g.baixo, fim.alto, fim) && g.grosso > 0.45 * fim.grosso);
    if (!segue.length) return cadeia;
    cadeia.push(maior(segue, (g) => g.grosso));
  }
}

/** Corta os triângulos em `dot(p, d) = corte` e fica com o lado de baixo; devolve os pontos do corte, em volta. */
function cortar(tris: readonly Vertice[][], d: V3, corte: number): { tris: Vertice[][]; borda: Vertice[] } {
  const fica: Vertice[][] = [], borda: Vertice[] = [];
  for (const t of tris) {
    const e = t.map((q) => ponto(q.p, d) - corte);
    if (e.every((x) => x <= 0)) { fica.push(t); continue; }
    if (e.every((x) => x > 0)) continue;
    const poligono: Vertice[] = [];
    for (let k = 0; k < 3; k++) {
      const q = (k + 1) % 3;
      if (e[k] <= 0) poligono.push(t[k]);
      if ((e[k] <= 0) === (e[q] <= 0)) continue;
      const f = e[k] / (e[k] - e[q]), entre = (a: V3, b: V3): V3 => soma(a, mul(sub(b, a), f));
      const novo = { p: entre(t[k].p, t[q].p), c: entre(t[k].c, t[q].c), cor: t[k].cor };
      poligono.push(novo);
      borda.push(novo);
    }
    for (let k = 1; k + 1 < poligono.length; k++) fica.push([poligono[0], poligono[k], poligono[k + 1]]);
  }
  return { tris: fica, borda };
}

interface Anel { anel: V3[]; centro: V3 }
/** Um galho preso ao fuste: a base (na árvore em pé) e quanto a altura dele vira comprimento. */
interface Galho { base: V3; passo: number }
/** O ponto do meio de uma face cortada: dobra menos que isto (rad) e não faz quina. */
const RETO = 0.12;
/** Os pontos do corte já deitados, em volta do centro deles, sem repetir nem sobrar no meio de uma face. */
function anelDe(pontos: readonly V3[], eixo: V3): Anel {
  const centro = mul(pontos.reduce<V3>((s, p) => soma(s, p), [0, 0, 0]), 1 / pontos.length);
  const u = unit(cruz(eixo, Math.abs(eixo[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cruz(eixo, u);
  const em = pontos.map((p) => ({ p, a: Math.atan2(ponto(sub(p, centro), w), ponto(sub(p, centro), u)) })).sort((a, b) => a.a - b.a);
  const anel = em.filter((q, i) => i === 0 || q.a - em[i - 1].a > 0.12).map((q) => q.p);
  for (let i = anel.length - 1; i >= 0 && anel.length > 5; i--) {
    const antes = unit(sub(anel[i], anel.at(i - 1)!)), depois = unit(sub(anel[(i + 1) % anel.length], anel[i]));
    if (ponto(antes, depois) > Math.cos(RETO)) anel.splice(i, 1);
  }
  return { anel, centro };
}

/** Quanto a casca secou (clara, para o tronco se ver no capim), e a altura (u, malha) que os galhos alcançam e onde encostam. */
const SECOU = 0.62;
const ALTO_GALHO = 0.95;
const CHAO_GALHO = 0.02;

/** O raio do tronco a `x` do pé, e a altura do eixo dele (encostado no chão). */
const raioEm = (forma: string, x: number): number => ANTIGAS[forma].raio * (1.15 - 0.35 * clamp(x / COMPRIMENTO_CAIDO[forma], 0, 1));
const ERGUE_EIXO = 0.92;
/** Na partida, onde o tronco quebra no eixo. */
const quebraEm = (forma: string): number => ANTIGAS[forma].x0 + (ANTIGAS[forma].quebra ?? 1) * (COMPRIMENTO_CAIDO[forma] - ANTIGAS[forma].x0);
/** O pedaço da ponta da partida, um pouco virado e afastado. */
const virarPonta = (p: V3, xq: number): V3 => {
  const a = 0.2, dx = p[0] - xq;
  return [xq + 0.16 + dx * 0.95 * Math.cos(a) - p[2] * Math.sin(a), p[1], 0.13 + dx * Math.sin(a) + p[2] * Math.cos(a)];
};

/** Quanto do raio a casca desenhada ocupa a `t` do comprimento: o fuste da árvore afina mais que o do contato. */
const enche = (t: number): number => Math.max(0.8, 1.07 - 0.54 * t);
/** O fuste desenhado da antiga na escala 1, um pedaço ou os dois da partida: `[x, y, z, raio]` nas pontas (`sim/agua_corte`). */
export function fusteDaAntiga(forma: string): (readonly [number, number, number, number])[][] {
  const { x0, quebra } = ANTIGAS[forma], L = COMPRIMENTO_CAIDO[forma], xq = quebraEm(forma);
  const em = (x: number, ponta: boolean): readonly [number, number, number, number] => {
    const r = raioEm(forma, x), p: V3 = [x, r * ERGUE_EIXO, 0];
    return [...(ponta ? virarPonta(p, xq) : p), r * enche(x / L)];
  };
  return quebra ? [[em(x0, false), em(xq, false)], [em(xq, true), em(L, true)]] : [[em(x0, false), em(L / 2, false), em(L, false)]];
}

/**
 * A âncora do cogumelo-ostra (`flora_f2.ancorasDoCaido`, medida no desenho
 * próprio da forma) no flanco do tronco daqui; na partida, só no pedaço do pé.
 */
export function ancoraNaAntiga(forma: string, a: readonly number[]): V3 {
  const F = ANTIGAS[forma], L = COMPRIMENTO_CAIDO[forma];
  const x = 0.35 + clamp(a[0] / L, 0, 1) * (L * (F.quebra ?? 0.95) - 0.6), raio = raioEm(forma, x);
  return [x, raio * ERGUE_EIXO, (a[2] < 0 ? -1 : 1) * (raio * 0.8 + 0.01)];
}

/** As peças de cada tronco e a grossura do pé do fuste (o terço de baixo): as três formas da espécie usam as mesmas. */
interface TroncoLido { pecas: Peca[]; fuste: Peca[]; grosso: number }
const lidos = new WeakMap<object, TroncoLido>();

/** Lê as peças do tronco em pé, uma vez por tronco: metade da conta da antiga, que o jogo faz num quadro antes (DO1). */
export function lerTronco(tronco: { v: ArrayLike<number>; c: readonly string[] }): TroncoLido {
  let lido = lidos.get(tronco);
  if (!lido) {
    const pecas = pecasDoTronco(tronco), fuste = cadeiaDoFuste(pecas), pe = fuste[0].baixo[1], alto = fuste[fuste.length - 1].alto[1];
    const raios = fuste.flatMap((g) => g.tris.flat()).filter((q) => q.p[1] < pe + 0.3 * (alto - pe)).map((q) => Math.hypot(...sub(q.p, q.c)));
    lidos.set(tronco, (lido = { pecas, fuste, grosso: raios.reduce((s, r) => s + r, 0) / raios.length }));
  }
  return lido;
}
export const troncoLido = (tronco: object): boolean => lidos.has(tronco);

/** A malha da caída antiga `forma`, do tronco em pé da espécie. */
export function antigaInteira(forma: string, tronco: { v: ArrayLike<number>; c: readonly string[] }): MalhaCaido {
  const F = ANTIGAS[forma], L = COMPRIMENTO_CAIDO[forma], r = sorteio(0x7c1d50 + forma.length + F.longos);
  const o = new Oficina();
  const { pecas, fuste, grosso: grossoDoPe } = lerTronco(tronco);
  const alto = fuste[fuste.length - 1].alto[1];
  // O pé que abre em raízes e a ponta fina ficam de fora: apodreceram.
  const y0 = Math.max(0.05 * alto + 0.1, fuste[0].baixo[1] + 0.05), y1 = y0 + 0.88 * (alto - y0);
  const X = (y: number): number => F.x0 + ((y - y0) * (L - F.x0)) / (y1 - y0);
  const grosso = F.raio / grossoDoPe;
  const raioNoEixo = (x: number): number => raioEm(forma, x);

  // Os galhos presos ao fuste: a base de cada um encosta nele.
  const centroDoFuste = (y: number): V3 => {
    let melhor: V3 = fuste[0].baixo, d = Infinity;
    for (const g of fuste) for (const t of g.tris) for (const q of t) if (Math.abs(q.c[1] - y) < d) { d = Math.abs(q.c[1] - y); melhor = q.c; }
    return melhor;
  };
  const galhos = pecas.flatMap((g) => {
    // O pé aberto desce do fuste ao chão: não é galho, e apodreceu com a ponta.
    if (fuste.includes(g) || g.baixo[1] < y0) return [];
    const distancia = (p: V3): number => { const c = centroDoFuste(p[1]); return Math.hypot(p[0] - c[0], p[2] - c[2]); };
    const [base, ponta] = distancia(g.baixo) <= distancia(g.alto) ? [g.baixo, g.alto] : [g.alto, g.baixo];
    const preso = distancia(base) < 2.2 * grossoDoPe && base[1] > y0 + 0.06 * alto && base[1] < y1 - 0.04 * alto;
    return preso ? [{ g, base, ponta }] : [];
  });
  galhos.sort((a, b) => Math.hypot(...sub(b.ponta, b.base)) * b.g.grosso - Math.hypot(...sub(a.ponta, a.base)) * a.g.grosso);
  const abre = Math.max(1, ...galhos.map((b) => Math.hypot(b.ponta[0], b.ponta[2])));
  const k = Math.min(0.5, 1.5 / abre);

  // A quebra: o pedaço da ponta, um pouco virado e afastado.
  const yq = F.quebra ? y0 + F.quebra * (y1 - y0) : Infinity, xq = quebraEm(forma);
  const virar = (p: V3, depois: boolean): V3 => (depois ? virarPonta(p, xq) : p);
  /** O centro na deitada: a altura vira o comprimento e o lado (−x) a altura, achatada entre o chão e o teto. */
  const deitarCentro = (c: V3, galho: Galho | null): V3 => {
    if (!galho) return [X(c[1]), raioNoEixo(X(c[1])) * ERGUE_EIXO, 0];
    // A base do galho fica no meio do tronco, que na deitada é reto.
    const x0 = X(galho.base[1]), x = x0 + (c[1] - galho.base[1]) * galho.passo, eixo = raioNoEixo(x0) * ERGUE_EIXO;
    const lado = -(c[0] - galho.base[0]) * k, teto = lado > 0 ? ALTO_GALHO - eixo : eixo - CHAO_GALHO;
    return [x, eixo + lado * Math.min(1, teto / (abre * k)), (c[2] - galho.base[2]) * k];
  };
  const deitar = (q: Vertice, depois: boolean, galho: Galho | null): V3 => {
    // No fuste a altura do vértice decide o lugar dele no comprimento: um segmento encaixa no outro.
    const doFuste = !galho, c = deitarCentro(galho ? q.c : [q.c[0], q.p[1], q.c[2]], galho), d: V3 = galho ? sub(q.p, q.c) : [q.p[0] - q.c[0], 0, q.p[2] - q.c[2]], medida = Math.hypot(...d);
    // O raio do fuste é o do contato, com os sulcos da casca da espécie; o galho engrossa junto.
    const s = doFuste ? (raioNoEixo(c[0]) * clamp(medida / grossoDoPe, 0.8, 1.15)) / Math.max(medida, 1e-6) : 0.75 * grosso;
    return virar([c[0] + d[1] * s, Math.max(doFuste ? -0.05 : 0, c[1] - d[0] * s), c[2] + d[2] * s], depois);
  };
  const seca = (cor: string): string => misturarHex(cor, SECO_CLARO, SECOU);
  const casca = seca(tronco.c[0]);
  /** O limo no alto do fuste, em manchas que se espalham sem borda. */
  const limo = ([x, , z]: V3, paraCima: number): number =>
    0.5 * smoothstep(0.3, 0.95, paraCima) * smoothstep(-0.3, 0.9, Math.sin(x * 3.1 + F.musgo) + 0.5 * Math.sin(x * 7.3 + z * 9));
  const por = (tris: readonly Vertice[][], depois: boolean, galho: Galho | null): void => {
    const v = tris.flatMap((t) => t.flatMap((q) => deitar(q, depois, galho))), n = new Float32Array(v.length);
    const em = (i: number): V3 => [v[i], v[i + 1], v[i + 2]];
    for (let i = 0; i < v.length; i += 9) {
      const face = unit(cruz(sub(em(i + 6), em(i)), sub(em(i + 3), em(i))));
      for (const e of [0, 3, 6]) n.set(face, i + e);
    }
    // Redondo à luz, como o tronco de pé.
    amaciarNormais([{ posicao: v, normal: n }], DOBRA_DA_CASCA);
    tris.flat().forEach((q, i) => o.c.push(galho ? seca(q.cor) : misturarHex(seca(q.cor), MUSGO, limo(em(i * 3), n[i * 3 + 1]))));
    for (const p of v) o.v.push(p);
    for (const p of n) o.n.push(p);
  };
  const bordaDeitada = (borda: readonly Vertice[], depois: boolean, eixo: V3, galho: Galho | null): Anel =>
    anelDe(borda.map((q) => deitar(q, depois, galho)), eixo);

  const CIMA: V3 = [0, 1, 0], BAIXO: V3 = [0, -1, 0];
  const doFuste = fuste.flatMap((g) => g.tris);
  const trecho = (de: number, ate: number, depois: boolean): { pe: Anel; fim: Anel } => {
    const semPe = cortar(doFuste, BAIXO, -de), corpo = cortar(semPe.tris, CIMA, ate);
    por(corpo.tris, depois, null);
    return { pe: bordaDeitada(semPe.borda, depois, [-1, 0, 0], null), fim: bordaDeitada(corpo.borda, depois, [1, 0, 0], null) };
  };
  const primeiro = trecho(y0, Math.min(yq, y1), false);
  if (F.pe === 'raizes') raizeiraNua(o, primeiro.pe.anel, primeiro.pe.centro, F.raio * 1.1, r, RAIZES_ANTIGA);
  else pontaQuebrada(o, primeiro.pe.anel, primeiro.pe.centro, [-1, 0, 0], r, F.raio * 0.7, casca);
  if (F.quebra) {
    bocaOca(o, primeiro.fim.anel, primeiro.fim.centro, [1, 0, 0], casca);
    const segundo = trecho(yq, y1, true);
    pontaQuebrada(o, segundo.pe.anel, segundo.pe.centro, [-1, 0, 0], r, 0.14, casca);
    pontaQuebrada(o, segundo.fim.anel, segundo.fim.centro, [1, 0, 0], r, 0.14, casca);
  } else pontaQuebrada(o, primeiro.fim.anel, primeiro.fim.centro, [1, 0, 0], r, 0.16, casca);

  galhos.slice(0, F.longos + 5).forEach(({ g, base, ponta }, i) => {
    const eixo = unit(sub(ponta, base)), comp = Math.hypot(...sub(ponta, base)), depois = base[1] > yq;
    if (Math.abs(base[1] - yq) < 0.04 * alto) return;
    // O de baixo o peso da árvore quebrou no toco.
    const esmagado = -eixo[0] < -0.45;
    const fica = i < F.longos && !esmagado ? 0.5 + 0.35 * r() : 0.16 + 0.1 * r();
    const { tris, borda } = cortar(g.tris, eixo, ponto(base, eixo) + comp * fica);
    if (borda.length < 3) return;
    // O galho não passa da ponta do tronco.
    const sobe = (ponta[1] - base[1]) * fica;
    const galho = { base, passo: Math.min(k, sobe > 0 ? (L - X(base[1])) / sobe : k) };
    por(tris, depois, galho);
    const de = virar(deitarCentro(base, galho), depois), ate = virar(deitarCentro(soma(base, mul(eixo, comp * fica)), galho), depois);
    const rumo = unit(sub(ate, de)), { anel, centro } = bordaDeitada(borda, depois, rumo, galho);
    if (anel.length >= 3) pontaQuebrada(o, anel, centro, rumo, r, 0.05, casca);
  });
  // A almofada inteira cabe na casca: nem no pé nem na quebra ela passa da ponta.
  const fimDoMusgo = (F.quebra ? xq : L) - 0.3, eixo = [0, 1, 2, 3, 4, 5].map((s) => F.x0 + 0.3 + (s / 5) * (fimDoMusgo - F.x0 - 0.3));
  musgo(o, eixo.map((x): V3 => [x, raioNoEixo(x) * ERGUE_EIXO, 0]), eixo.map((x) => raioNoEixo(x) * enche(x / L)), r, F.musgo, casca);
  return o.malha();
}
