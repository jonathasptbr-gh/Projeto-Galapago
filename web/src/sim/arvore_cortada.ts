/**
 * A ÁRVORE CORTADA (VF1e) — as malhas do que o golpe deixa, feitas das da árvore em pé. Lógica pura.
 *
 * O corte separa a malha do tronco num plano: embaixo fica o **toco**, em cima o **tronco**, e os dois fecham com a mesma tampa
 * redonda. O tronco e a copa guardam o tamanho que tinham de pé; deitados, só o lado de baixo cede, e tanto mais quanto mais
 * fundo entraria no chão. A ordem dos vértices é a mesma de pé e deitada: é ela que deixa a queda passar de uma à outra
 * (`emPe` → `v`) sem troca de malha.
 *
 * O espaço é o das caídas (`caidos_malha`): o tronco em +X a partir do toco, na escala do tronco deitado (`sim/corte`).
 */
import { DEITADA, SEP, centrosDosVertices, eixoDeitadoEm } from './arvore_deitada';
import { CORTE_DA_MADEIRA, FORMA_CORTADA, PREFIXO_CAIDO, PREFIXO_COPA_CAIDA, RECENTE } from './caidos_malha';
import { COPA_DEITADA, deitarCopa, type ComoDeita, type MalhaCopaDeitavel } from './copa_deitada';
import { misturarHex } from './cor';
import { curvarPonto, type CurvaArvore } from './curva_arvore';
import { smoothstep } from './rng';
import { ENTERRA_PE, PE_SEM_RAIZ } from './tronco_grosso';
import type { V3 } from './v3';
import { TAU } from './vec';

/** A altura do toco (u, escala 1): o pé da deitada pousa nele, na altura em que o eixo dela já nasce. */
export const TOCO = DEITADA.eixo.pe - RECENTE.raio;
/** De que lado do tronco ela caiu: as malhas deitadas são feitas em tantos giros, e a queda torce a diferença. */
export const GIROS = 8;
const PASSO_GIRO = TAU / GIROS;
/** Os lados da tampa, e a folga dela por dentro da casca. */
const LADOS = 24, DENTRO = 0.985;
/** Do corte até quanto do tronco (em raios dele) a casca passa de redonda à forma que tinha. */
const ARREDONDA = 1.6;

const TOCO_DA_MALHA = `${PREFIXO_CAIDO}_toco`;
/** O nome da malha do toco de um tronco (`Troncos_<Espécie>_<n>`). */
export const nomeDoToco = (tronco: string): string => `${TOCO_DA_MALHA}${SEP}${tronco}`;
/** O nome da malha do tronco deitado, no giro `k`. */
export const nomeDoTroncoCortado = (tronco: string, k: number): string => `${FORMA_CORTADA}_${k}${SEP}${tronco}`;
/** O da copa deitada dele. */
export const nomeDaCopaCortada = (tronco: string, k: number): string => `${PREFIXO_COPA_CAIDA}_cortada_${k}${SEP}${tronco.replace('Troncos_', 'Folhas_')}`;
/** Que peça o nome pede: o giro do tronco ou da copa, `'toco'`, ou `null` se não é de árvore cortada. */
export function pecaCortada(nome: string): number | 'toco' | null {
  if (nome.startsWith(TOCO_DA_MALHA)) return 'toco';
  const m = /_(?:recente_1|cortada)_(\d)@/.exec(nome);
  return m ? Number(m[1]) : null;
}

/** O giro da malha (0 a `GIROS` − 1) de uma árvore de giro `emPe` que deita em `deitada` (rad), e o que sobra (rad). */
export function giroCortado(emPe: number, deitada: number): { k: number; sobra: number } {
  const g = (emPe - deitada) / PASSO_GIRO, n = Math.round(g);
  return { k: ((n % GIROS) + GIROS) % GIROS, sobra: (g - n) * PASSO_GIRO };
}

/** Onde se corta a malha em pé e quanto ela cresce no espaço da deitada. */
export interface MedidaCortada {
  /** A altura do corte, e a escala (u da deitada por u da malha). */
  corte: number; k: number;
  /** O raio da tampa (u da malha) e a altura do eixo no pé da deitada (u dela). */
  raio: number; pe: number;
}

/** Os pontos em que a malha cruza a altura `y`, só os de fora: por dentro do tronco há peças soltas. */
function raioNoPlano(v: ArrayLike<number>, y: number): number {
  const rs: number[] = [];
  for (let t = 0; t + 8 < v.length; t += 9) for (let e = 0; e < 3; e++) {
    const a = t + e * 3, b = t + ((e + 1) % 3) * 3, ya = v[a + 1], yb = v[b + 1];
    if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
    const f = (y - ya) / (yb - ya);
    rs.push(Math.hypot(v[a] + (v[b] - v[a]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f));
  }
  if (!rs.length) return 0.1;
  const maior = Math.max(...rs), fora = rs.filter((r) => r > 0.4 * maior);
  return fora.reduce((s, r) => s + r, 0) / fora.length;
}

/** A medida do tronco cuja árvore vai até `topo` (u da malha) e tem o pé de altura `pe`. */
export function medirCortada(tronco: { v: ArrayLike<number> }, topo: number, pe: number): MedidaCortada {
  const enterra = ENTERRA_PE * (pe > 0 ? pe : PE_SEM_RAIZ), k = (DEITADA.fim + TOCO) / (topo - enterra), corte = enterra + TOCO / k;
  const raio = raioNoPlano(tronco.v, corte);
  return { corte, k, raio, pe: TOCO + raio * k };
}

/** O eixo da deitada: nasce apoiado no toco, com a grossura que o tronco tem ali, e chega ao das caídas do mapa. */
const eixoEm = (m: MedidaCortada, X: number): number => eixoDeitadoEm(X) + (m.pe - DEITADA.eixo.pe) * (1 - smoothstep(0, 1.8, X));
/** O que cede para baixo: inteiro junto do eixo, e cada vez menos perto do piso, que não passa. */
const cede = (u: number, folga: number): number => (u >= 0 ? u : -folga * (1 - Math.exp(u / folga)));

/** Como a cortada deita: no tamanho que tinha; só o lado de baixo cede. */
export function comoDeitaCortada(m: MedidaCortada): ComoDeita {
  return {
    k: m.k,
    ponto: (x, y, z, piso) => {
      const X = (y - m.corte) * m.k, eixo = eixoEm(m, X);
      return [X, eixo + cede(-x * m.k, eixo - piso), z * m.k];
    },
    achata: (x, X, piso) => (x <= 0 ? 1 : Math.max(0.2, Math.exp((-x * m.k) / (eixoEm(m, X) - piso)))),
  };
}

/** Uma peça da cortada: a malha deitada e, na mesma ordem, cada vértice com a árvore ainda de pé (`emPe`, no espaço da deitada). */
export interface PecaCortada { v: number[]; c: string[]; tri: number; emPe: Float32Array }

/** A árvore em pé no espaço da deitada: o eixo dela é o do pé da deitada. */
function emPeDe(v: ArrayLike<number>, m: MedidaCortada, centro: number): Float32Array {
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    out[i] = (v[i + 1] - m.corte) * m.k - centro;
    out[i + 1] = m.pe - v[i] * m.k;
    out[i + 2] = v[i + 2] * m.k;
  }
  return out;
}

/** A malha girada `k` passos em volta do tronco. */
function girar(v: ArrayLike<number>, k: number): number[] {
  const c = Math.cos(k * PASSO_GIRO), s = Math.sin(k * PASSO_GIRO), out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i += 3) {
    out[i] = v[i] * c + v[i + 2] * s;
    out[i + 1] = v[i + 1];
    out[i + 2] = v[i + 2] * c - v[i] * s;
  }
  return out;
}

/** O lado de cima ou de baixo do corte, com a casca redonda junto dele e a tampa. */
function metade(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada, acima: boolean): { v: number[]; c: string[] } {
  const v: number[] = [], c: string[] = [], lado = acima ? 1 : -1;
  const fica = (i: number): boolean => (tronco.v[i * 3 + 1] - m.corte) * lado >= 0;
  const por = (p: V3, cor: string): void => {
    const r = Math.hypot(p[0], p[2]), w = 1 - smoothstep(0, ARREDONDA * m.raio, Math.abs(p[1] - m.corte));
    // O galho e as peças de dentro ficam onde estão.
    const f = w > 0 && r > 0.4 * m.raio && r < 3 * m.raio ? (r + (m.raio - r) * w) / r : 1;
    v.push(p[0] * f, p[1], p[2] * f);
    c.push(cor);
  };
  const P = (i: number): V3 => [tronco.v[i * 3], tronco.v[i * 3 + 1], tronco.v[i * 3 + 2]];
  /** Onde a aresta `a`–`b` cruza o corte. */
  const cruza = (a: number, b: number): V3 => {
    const p = P(a), q = P(b), f = (m.corte - p[1]) / (q[1] - p[1]);
    return [p[0] + (q[0] - p[0]) * f, m.corte, p[2] + (q[2] - p[2]) * f];
  };
  for (let t = 0; t + 2 < tronco.c.length; t += 3) {
    const poli: [V3, string][] = [];
    for (let e = 0; e < 3; e++) {
      const a = t + e, b = t + ((e + 1) % 3);
      if (fica(a)) poli.push([P(a), tronco.c[a]]);
      if (fica(a) !== fica(b) && tronco.v[a * 3 + 1] !== tronco.v[b * 3 + 1]) poli.push([cruza(a, b), tronco.c[fica(a) ? a : b]]);
    }
    for (let k = 2; k < poli.length; k++) for (const q of [0, k - 1, k]) por(...poli[q]);
  }
  const { casca, cerne, anel, miolo } = CORTE_DA_MADEIRA;
  /** A tampa: a beira escura da casca, a madeira clara, um anel e o miolo. */
  const aros: readonly (readonly [number, string])[] = [[DENTRO, casca], [0.9, cerne], [0.55, misturarHex(cerne, anel, 0.35)], [0.5, cerne], [0.12, miolo]];
  const no = (j: number, k: number): V3 => [Math.cos((k / LADOS) * TAU) * aros[j][0] * m.raio, m.corte, Math.sin((k / LADOS) * TAU) * aros[j][0] * m.raio];
  const tri = (ps: readonly [V3, V3, V3], cs: readonly [string, string, string]): void => {
    // Vista de fora em sentido horário, como o asset: por cima no toco, por baixo no tronco.
    const ordem = acima ? [0, 1, 2] : [0, 2, 1];
    for (const q of ordem) {
      v.push(...ps[q]);
      c.push(cs[q]);
    }
  };
  for (let k = 0; k < LADOS; k++) {
    for (let j = 0; j + 1 < aros.length; j++) {
      const [a, b] = [aros[j][1], aros[j + 1][1]];
      tri([no(j, k), no(j + 1, k), no(j, k + 1)], [a, b, a]);
      tri([no(j, k + 1), no(j + 1, k), no(j + 1, k + 1)], [a, b, b]);
    }
    const fim = aros.length - 1;
    tri([no(fim, k), [0, m.corte, 0], no(fim, k + 1)], [aros[fim][1], miolo, aros[fim][1]]);
  }
  return { v, c };
}

/** O toco, no espaço da árvore em pé: desenha-se com a matriz dela. */
export function malhaDoToco(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada): Omit<PecaCortada, 'emPe'> {
  const { v, c } = metade(tronco, m, false);
  return { v, c, tri: c.length / 3 };
}

/** O tronco deitado, com os galhos, no giro `k`. */
export function malhaDoTroncoCortado(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada, k: number): PecaCortada {
  const cima = metade({ v: girar(tronco.v, k), c: tronco.c }, m, true), { centros } = centrosDosVertices(cima.v), { ponto } = comoDeitaCortada(m);
  const v: number[] = new Array(cima.v.length);
  for (let i = 0; i < v.length; i += 3) {
    // Cada anel anda pelo centro dele: o galho que encosta no chão continua redondo.
    const g = ponto(centros[i], centros[i + 1], centros[i + 2], DEITADA.chaoGalho);
    v[i] = g[0] + (cima.v[i + 1] - centros[i + 1]) * m.k;
    v[i + 1] = g[1] - (cima.v[i] - centros[i]) * m.k;
    v[i + 2] = g[2] + (cima.v[i + 2] - centros[i + 2]) * m.k;
  }
  return { v, c: cima.c, tri: cima.c.length / 3, emPe: emPeDe(cima.v, m, 0) };
}

/** A copa deitada no giro `k`, com todas as folhas, em volta de `RECENTE.centroCopa`. */
export function copaCortada<M extends MalhaCopaDeitavel>(copa: M, m: MedidaCortada, k: number): Omit<M, 'p'> & { tri: number; emPe: Float32Array } {
  const girada = { ...copa, v: girar(copa.v, k), n: girar(copa.n, k) };
  return { ...deitarCopa(girada, 1, null, comoDeitaCortada(m)), emPe: emPeDe(girada.v, m, RECENTE.centroCopa) };
}

/** O que falta à malha em pé para ser a da árvore que estava ali. */
export interface JeitoEmPe {
  /** A largura sobre a altura, e o que a malha deitada girou a menos (rad). */
  largura: number; sobra: number;
  /** A curva dela, na malha em pé, e o giro da malha deitada. */
  curva: CurvaArvore | null; giro: number;
}
/** Os vértices de pé (`emPe`) como a árvore os tinha, com a largura, o giro e a curva dela. `centro`: de onde a peça conta o X. */
export function vestirEmPe(emPe: Float32Array, m: MedidaCortada, { largura, sobra, curva, giro }: JeitoEmPe, centro = 0): Float32Array {
  const out = new Float32Array(emPe.length), c = Math.cos(sobra), s = Math.sin(sobra), cg = Math.cos(giro * PASSO_GIRO), sg = Math.sin(giro * PASSO_GIRO);
  for (let i = 0; i < emPe.length; i += 3) {
    let X = emPe[i], x = (m.pe - emPe[i + 1]) / m.k, z = emPe[i + 2] / m.k;
    if (curva) {
      // Volta ao giro da árvore, curva e gira de novo.
      const p = curvarPonto([x * cg - z * sg, (X + centro) / m.k + m.corte, z * cg + x * sg], curva);
      x = p[0] * cg + p[2] * sg;
      z = p[2] * cg - p[0] * sg;
      X = (p[1] - m.corte) * m.k - centro;
    }
    out[i] = X;
    out[i + 1] = m.pe - (x * c + z * s) * largura * m.k;
    out[i + 2] = (z * c - x * s) * largura * m.k;
  }
  return out;
}

/** Quanto a árvore que tomba já tem da forma deitada, pela parte do caminho: o lado de baixo só cede perto do chão. */
export const deitando = (parte: number): number => smoothstep(0.45, 1, parte);
/** A folga (u) da copa até o piso em que ela se amassa, para quem confere a malha. */
export const PISO_DA_COPA = COPA_DEITADA.base;
