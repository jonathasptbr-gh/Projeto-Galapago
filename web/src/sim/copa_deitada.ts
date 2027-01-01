/**
 * B49b — A COPA DEITADA COM A FOLHAGEM DA MATA (operador, 2026-12-17, teste
 * guiado do B49: "as folhas não são a mesma folhagem da mata, devem ser o
 * mesmo estilo"). LÓGICA PURA (sem `three`).
 *
 * A copa da caída recente deixou de ser um desenho à parte (cartões de cor
 * por vértice, que saíram): agora é a MESMA copa em pé da
 * espécie da árvore que caiu (`Folhas_<Espécie>_<n>`, a T3 do
 * atlas), só deitada e assentada acima do capim. O
 * jogo a desenha com o programa das copas (cor, atlas, luz, estação), com o
 * vento da árvore deitada (`sim/vento_caida`).
 *
 * A conta, vértice a vértice (a malha em pé tem a base da copa em y > 0 e o
 * eixo do tronco em x = z = 0):
 *
 * - **Deita** no sentido do tronco: a altura (y) vira o comprimento (+X, para
 *   longe da raiz), centrada no meio da copa; o lado (−x) vira a altura; z
 *   fica. É uma rotação (determinante +1), então o sentido dos triângulos não
 *   muda.
 * - **Assenta**: a altura é espremida entre `COPA_DEITADA.base` (um pouco
 *   abaixo do topo do capim: o lado de baixo da copa amassou no chão) e
 *   `COPA_DEITADA.topo`; o comprimento e a largura guardam a proporção
 *   da copa em pé, na escala do tronco (`sim/arvore_deitada`). No desenho
 *   ANTIGA, vão à medida de `COPA_CAIDA` (a do abrigo e do contato), com a
 *   escala presa em `COPA_DEITADA.escala`.
 *   O billboard do miolo não muda de tamanho (abre na tela, pela escala da
 *   instância): o tufo fica do tamanho do da mata.
 * - **Normal**: a inversa transposta da escala (a normal esférica da copa
 *   segue a forma achatada: o lado de cima acende como o topo da copa em pé).
 * - **Salgueiro**: o vértice da cortina (`p.x` > 0, a queda abaixo do galho)
 *   pende do galho deitado até o capim e, ao chegar nele, escorre para fora
 *   em leque (a gravidade da copa deitada, como no R6). Na árvore inteira
 *   (com a medida) cada cordão cai a prumo, vira e deita em curva, em volta
 *   da copa (B91, `cordoesDeitados`). O pêndulo sai: a cortina vai com o galho.
 *
 * Atlas (`uv`), billboard e sorteio da queda (`b`) e cor (`c`) ficam como na
 * copa em pé.
 *
 * B49c (TG1, operador, 2026-12-17: "copa deitada densa demais"): a deitada
 * leva só parte das folhas da árvore viva (`COPA_DEITADA.folhas`); compressão e
 * formato ficam. Sai o cartão inteiro: na T3 pelo sorteio dele (`b.w`, o
 * mesmo da queda de outono — os dois triângulos do miolo têm o mesmo), na do
 * estilo (uma folha por triângulo) por um hash do triângulo. Sorteio
 * uniforme, então a silhueta e a medida não mudam.
 *
 * RT2 (TG2, operador: "ainda densa"): ~50 %.
 */
import { COPA_CAIDA, PREFIXO_COPA_CAIDA, RECENTE, TOPO_DO_CAPIM, type FormaCopaCaida } from './caidos_malha';
import { smoothstep, sorteio } from './rng';
import { unit, type V3 } from './v3';
import { SEP, achatarEm, eixoDeitadoEm, pontoDeitado, type MedidaDeitada } from './arvore_deitada';

/** Medidas da copa deitada (u, escala 1 da instância). */
export const COPA_DEITADA = {
  /** Meia extensão ao longo do tronco e de lado (um tanto além da forma do abrigo, `COPA_CAIDA`). */
  meioComprimento: COPA_CAIDA.meioComprimento * 1.15,
  meiaLargura: COPA_CAIDA.meiaLargura * 1.2,
  /** Altura do lado de baixo (amassado no chão) e do topo da copa deitada. */
  base: TOPO_DO_CAPIM - 0.12,
  topo: COPA_CAIDA.altura + 0.2,
  /** Faixa da escala horizontal (a copa em pé é maior que a da caída). */
  escala: [0.45, 0.9] as const,
  /**
   * Onde a cortina do salgueiro deita e escorre (y): por cima do tapete de
   * capim, que a segura (no chão, sumiria nele, como a copa da 0.1.122).
   */
  chao: TOPO_DO_CAPIM - 0.1,
  /**
   * B49c: a fração das folhas (cartões) da copa em pé que a deitada leva.
   * RT2 (TG2: "ainda densa a ~70 %"): 50 %.
   */
  folhas: 0.5,
} as const;

/** O nome da malha da copa deitada (`Copas_caidas_<forma>@Folhas_<Espécie>_<n>`); sem a copa da espécie, só o da forma (a caída fica antiga). */
export function nomeDaCopaCaida(forma: FormaCopaCaida, copa?: string | null): string {
  return copa ? `${PREFIXO_COPA_CAIDA}_${forma}${SEP}${copa}` : `${PREFIXO_COPA_CAIDA}_${forma}`;
}

/** Lê o nome: a malha da forma (`Copas_caidas_<forma>`) e a copa da espécie, se houver. */
export function lerNomeDaCopaCaida(nome: string): { base: string; copa: string | null } {
  const i = nome.startsWith(PREFIXO_COPA_CAIDA) ? nome.indexOf(SEP) : -1;
  return i < 0 ? { base: nome, copa: null } : { base: nome.slice(0, i), copa: nome.slice(i + 1) };
}

/** Uma copa T3: posição, normal, cor, billboard (`b`, com o sorteio do cartão) e, se houver, atlas e pêndulo. */
export interface MalhaCopaDeitavel {
  v: number[];
  n: number[];
  c: string[];
  uv?: number[];
  b: number[];
  p?: number[];
}

/**
 * B49c: só os cartões que ficam (fração `folhas`): o sorteio do cartão (`b.w`
 * do 1º vértice). Todos os atributos por vértice vão juntos.
 */
export function rarearCopa<M extends MalhaCopaDeitavel>(m: M, folhas: number = COPA_DEITADA.folhas): M {
  if (folhas >= 1) return m;
  const nt = m.c.length / 3;
  const fica: number[] = [];
  for (let t = 0; t < nt; t++) {
    if (m.b[t * 12 + 3] < folhas) fica.push(t);
  }
  const por = <T>(a: readonly T[] | undefined, k: number): T[] | undefined => {
    if (!a) return undefined;
    const out: T[] = [];
    for (const t of fica) for (let j = t * 3 * k; j < (t + 1) * 3 * k; j++) out.push(a[j]);
    return out;
  };
  const out = { ...m, v: por(m.v, 3)!, n: por(m.n, 3)!, c: por(m.c, 1)!, b: por(m.b, 4)! };
  if (m.uv) out.uv = por(m.uv, 2);
  // B53: os que ficam são os de sorteio baixo, que o outono derruba primeiro; espalhado de
  // novo em 0–1, a caída perde as folhas no ritmo da árvore de pé, e não toda na metade dele.
  out.b = out.b.map((x, i) => (i % 4 === 3 ? x / folhas : x));
  if (m.p) out.p = por(m.p, 3);
  return out;
}

/** Os vértices do cartão que começa em `t`: 6 se os dois triângulos têm a diagonal em comum (billboard, painel de cortina), senão 3. */
export function verticesDoCartao(v: ArrayLike<number>, t: number): 3 | 6 {
  for (let k = 0; k < 3; k++) {
    if (v[(t + 3) * 3 + k] !== v[t * 3 + k] || v[(t + 4) * 3 + k] !== v[(t + 2) * 3 + k]) return 3;
  }
  return 6;
}

/** Como um ponto da árvore em pé vai à deitada: a escala, o ponto (X do pé à ponta; nada passa do `piso`) e quanto o lado (−x) encolhe ali. */
export interface ComoDeita {
  k: number;
  ponto(x: number, y: number, z: number, piso: number): V3;
  achata(x: number, X: number, piso: number): number;
}
const pelaMedida = (m: MedidaDeitada): ComoDeita => ({
  k: m.k, ponto: (x, y, z, piso) => pontoDeitado(m, x, y, z, piso), achata: (x, X, piso) => achatarEm(m, eixoDeitadoEm(X), -x, piso),
});

/** A cortina do salgueiro na árvore deitada (u da deitada, escala 1). */
export const CORTINA_DEITADA = {
  /** O trecho deitado encolhe (a mecha amontoa) e não passa disto. */
  amontoa: 0.6,
  sobraMax: 1.15,
  /** A altura em que ela começa a virar, e a camada em que cada uma pousa sobre as outras. */
  curva: 0.4,
  camada: 0.22,
  /** Quanto a ponta desce abaixo do tapete de capim: some nele, e na beira encosta na água. */
  ponta: 0.16,
  /** O começo escorre por cima do galho antes de cair a prumo (u de cordão). */
  galho: 0.7,
  /** Quanto o rumo sai do "para fora" (rad) e quanto vira por u no chão. */
  desvio: 0.9,
  enrola: 2.3,
  /** O lado da folha que sobra em altura, deitada. */
  achata: 0.55,
  passo: 0.05,
} as const;

/** Um cordão deitado: a linha dele, amostrada a cada `passo` de comprimento, e o rumo em cada ponto. */
interface Cordao {
  /** O cordão em pé: x e z do meio dele, pela queda `q` (reta). */
  meio: (q: number) => [number, number];
  /** Ponto, rumo no chão (dx, dz) e quanto desce (0 deitado, 1 a prumo). */
  linha: { p: V3; dx: number; dz: number; desce: number }[];
  /** Para onde a normal dele pende. */
  luz: V3;
}

/**
 * B91 — Os cordões da copa em pé `em` (cada um tem a sua fase) na árvore
 * deitada: caem a prumo do galho, viram perto do chão e deitam em curva, em
 * volta da copa.
 */
function cordoesDeitados(em: MalhaCopaDeitavel, como: ComoDeita): Map<number, Cordao> {
  const p = em.p!, de = new Map<number, number[]>(), sai = new Map<number, Cordao>();
  for (let i = 0; i < em.c.length; i++) {
    if (p[i * 3 + 1] <= 0) continue;
    const g = de.get(p[i * 3 + 2]);
    if (g) g.push(i); else de.set(p[i * 3 + 2], [i]);
  }
  const C = CORTINA_DEITADA;
  for (const [fase, is] of de) {
    // O meio do cordão: a reta de x e de z pela queda.
    let q = 0, x = 0, z = 0, topo = 0, qq = 0, qx = 0, qz = 0;
    for (const i of is) { q += p[i * 3]; x += em.v[i * 3]; z += em.v[i * 3 + 2]; topo += em.v[i * 3 + 1] + p[i * 3]; }
    q /= is.length; x /= is.length; z /= is.length; topo /= is.length;
    for (const i of is) { const d = p[i * 3] - q; qq += d * d; qx += d * (em.v[i * 3] - x); qz += d * (em.v[i * 3 + 2] - z); }
    const kx = qx / Math.max(qq, 1e-6), kz = qz / Math.max(qq, 1e-6);
    const meio = (d: number): [number, number] => [x + kx * (d - q), z + kz * (d - q)];
    const [ox, oz] = meio(0), g = como.ponto(ox, topo, oz, COPA_DEITADA.base);
    const r = sorteio(Math.round(fase * 1e4) + 0x5a19);
    const cama = COPA_DEITADA.chao + C.camada * r();
    // Para fora do meio da copa, com desvio, e virando sempre para o mesmo lado.
    let rumo = Math.atan2(g[2], g[0] - RECENTE.centroCopa) + (r() - 0.5) * 2 * C.desvio;
    const enrola = (r() < 0.5 ? -1 : 1) * C.enrola * (0.5 + r());
    const comprido = p[is[0] * 3 + 1] * como.k * 1.1, prumo = Math.max(0, g[1] - cama);
    const sobra = Math.max(comprido - prumo, 0), deita = Math.min(C.sobraMax * (0.75 + 0.25 * r()), sobra * C.amontoa);
    const n = Math.max(2, Math.ceil(comprido / C.passo)), passo = comprido / n;
    // Cada cordão pega a luz de um jeito: sem isso, deitados, leem como um tapete só.
    const luz: V3 = [Math.cos(rumo) * 0.7 + (r() - 0.5) * 0.9, 0, Math.sin(rumo) * 0.7 + (r() - 0.5) * 0.9];
    let P: V3 = [g[0] - RECENTE.centroCopa, Math.max(g[1] + 0.06, cama), g[2]];
    const linha: Cordao['linha'] = [];
    for (let k = 0; k <= n; k++) {
      const piso = cama - C.ponta * (k / n) ** 2;
      const desce = smoothstep(0, C.curva, P[1] - piso) * smoothstep(-0.15, C.galho, k * passo), noChao = 1 - desce;
      linha.push({ p: P, dx: Math.cos(rumo), dz: Math.sin(rumo), desce });
      // No chão, o passo encolhe para a sobra caber; no ar, inteiro.
      const anda = passo * noChao * (sobra > 0 ? deita / sobra : 0);
      P = [P[0] + Math.cos(rumo) * anda, Math.max(piso, P[1] - passo * Math.max(desce, k * passo < C.galho ? 0.12 : 0.25)), P[2] + Math.sin(rumo) * anda];
      rumo += enrola * anda;
    }
    sai.set(fase, { meio, linha, luz });
  }
  return sai;
}

/** O vértice da cortina na árvore deitada, e a normal dele. A folha (o triângulo que começa na queda `qFolha`) guarda o tamanho. */
function naCortina(c: Cordao, k: number, x: number, z: number, q: number, qFolha: number): { p: V3; n: V3 } {
  const { linha } = c, C = CORTINA_DEITADA, u = Math.min(linha.length - 1.001, (qFolha * k) / C.passo), i = Math.floor(u), f = u - i;
  const a = linha[i], b = linha[i + 1];
  const [mx, mz] = c.meio(q), lado = (x - mx) * k, alto = (z - mz) * k, sobe = Math.sqrt(Math.max(0, 1 - a.desce * a.desce));
  const ao = (q - qFolha) * k;
  // O referencial do cordão: ao longo dele, de lado (sempre no plano do chão) e o que sobra.
  const T: V3 = [a.dx * sobe, -a.desce, a.dz * sobe], L: V3 = [-a.dz, 0, a.dx], N: V3 = [a.dx * a.desce, sobe, a.dz * a.desce];
  const altoN = alto * a.desce + Math.abs(alto) * C.achata * (1 - a.desce);
  const p: V3 = [0, 1, 2].map((j) => a.p[j] + (b.p[j] - a.p[j]) * f + T[j] * ao + L[j] * lado + N[j] * altoN) as V3;
  p[1] = Math.max(COPA_DEITADA.chao - C.ponta, p[1]);
  return { p, n: unit([c.luz[0] + L[0] * lado * 3, 0.35 + 0.35 * sobe, c.luz[2] + L[2] * lado * 3]) };
}

/**
 * A copa deitada (mesmo tipo da de entrada, sem o pêndulo e com a fração `folhas` das folhas, B49c/RT2) e `tri`.
 * R37: com a `medida`, ela segue os galhos da árvore deitada inteira (`sim/arvore_deitada`) e guarda a abertura da de pé. `como`: outra
 * maneira de deitar (a da árvore cortada).
 */
export function deitarCopa<M extends MalhaCopaDeitavel>(emPe: M, folhas: number = COPA_DEITADA.folhas, medida: MedidaDeitada | null = null, como = medida && pelaMedida(medida)): Omit<M, 'p'> & { tri: number } {
  // A faixa da copa em pé (a inteira: a medida e a compressão não mudam com o B49c):
  // a altura pelo galho (a cortina conta de onde pende) e o raio.
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity, r = 0;
  for (let i = 0; i < emPe.c.length; i++) {
    const x = emPe.v[i * 3], y = emPe.v[i * 3 + 1] + (emPe.p ? Math.max(0, emPe.p[i * 3]) : 0), z = emPe.v[i * 3 + 2];
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    r = Math.max(r, Math.hypot(x, z));
  }
  const m = rarearCopa(emPe, folhas);
  const nv = m.c.length;
  const queda = (i: number): number => (m.p ? Math.max(0, m.p[i * 3]) : 0);
  const { meioComprimento: A, meiaLargura: B, base, topo, escala, chao } = COPA_DEITADA;
  const presa = (s: number): number => Math.min(escala[1], Math.max(escala[0], s));
  const sX = como ? como.k : presa(A / Math.max((y1 - y0) / 2, 1e-3));
  const sZ = como ? como.k : presa(B / Math.max(r, 1e-3));
  const sY = (topo - base) / Math.max(x1 - x0, 1e-3);
  const yMeio = (y0 + y1) / 2;
  /** Em pé → deitada: X = altura, Y = lado (−x) espremido, Z = z. */
  const deitar = (x: number, y: number, z: number): [number, number, number] => {
    if (!como) return [(y - yMeio) * sX, base + (x1 - x) * sY, z * sZ];
    const g = como.ponto(x, y, z, base);
    return [g[0] - RECENTE.centroCopa, g[1], g[2]];
  };
  const v: number[] = new Array(nv * 3);
  const n: number[] = new Array(nv * 3);
  const cordoes = como && emPe.p ? cordoesDeitados(emPe, como) : null;
  for (let i = 0; i < nv; i++) {
    const x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2];
    const q = queda(i);
    const cordao = m.p && m.p[i * 3 + 1] > 0 ? cordoes?.get(m.p[i * 3 + 2]) : undefined;
    if (cordao) {
      const t = i - (i % 3), qs = [queda(t), queda(t + 1), queda(t + 2)], q0 = Math.min(...qs);
      // A fita do raminho é um triângulo só, do galho à ponta: não dobra, e some no galho.
      const fita = Math.max(...qs) - q0 > 0.5 * m.p![i * 3 + 1];
      const g = naCortina(cordao, como!.k, x, z, fita ? q0 : q, q0);
      v.splice(i * 3, 3, ...g.p);
      n.splice(i * 3, 3, ...g.n);
      continue;
    }
    let p: [number, number, number];
    if (q > 0) {
      // A cortina pende do galho deitado e escorre no chão, para fora (leque).
      const g = deitar(x, y + q, z);
      const desce = q * sX;
      // O que sobra deita no capim, encolhido (a mecha amontoa um pouco).
      const sobra = 0.5 * Math.max(0, desce - (g[1] - chao));
      const raio = Math.hypot(g[0], g[2]);
      const dx = raio > 1e-3 ? g[0] / raio : 1, dz = raio > 1e-3 ? g[2] / raio : 0;
      p = [g[0] + dx * sobra, Math.max(chao, g[1] - desce), g[2] + dz * sobra];
    } else {
      p = deitar(x, y, z);
    }
    v[i * 3] = p[0];
    v[i * 3 + 1] = p[1];
    v[i * 3 + 2] = p[2];
    // A normal pela inversa transposta (rotação × escala): (n.y/sX, −n.x/sY, n.z/sZ).
    const s = como ? como.k * como.achata(x, p[0] + RECENTE.centroCopa, base) : sY;
    const nx = m.n[i * 3 + 1] / sX, ny = -m.n[i * 3] / s, nz = m.n[i * 3 + 2] / sZ;
    const nl = Math.hypot(nx, ny, nz) || 1;
    n[i * 3] = nx / nl;
    n[i * 3 + 1] = ny / nl;
    n[i * 3 + 2] = nz / nl;
  }
  const { p: _p, ...resto } = m;
  void _p;
  return { ...resto, v, n, c: m.c.slice(), tri: nv / 3 } as Omit<M, 'p'> & { tri: number };
}
