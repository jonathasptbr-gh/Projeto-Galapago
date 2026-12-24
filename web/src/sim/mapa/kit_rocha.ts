/**
 * O KIT DE ROCHA: o bloco de faces planas de que é feita a montanha de
 * pedra (`malha_pedra`). Um prisma de contorno qualquer, com o topo plano e
 * torto, as quinas chanfradas mais claras e o pé escuro; e o tufo que nasce
 * nele. Tudo vai para uma malha só, no formato das lajes (`laje_malha`), e sai
 * com elas numa chamada.
 *
 * Puro; roda no Worker. O alfa da cor diz ao shader o que o vértice é: 255 é
 * laje; daí para baixo, rocha do kit, e quanto dela é verde (`alfaDoKit`).
 */
import { TOM_MEDIO } from '../pedra_malha';
import { clamp01 } from '../rng';

/** O alfa do vértice do kit com `verde` (0..1) de musgo ou capim. O shader lê de volta (`rocha_montanha_view`). */
export const ALFA_DO_KIT = { cheio: 230, verde: 100 } as const;
const alfaDoKit = (verde: number): number => Math.round(ALFA_DO_KIT.cheio + (ALFA_DO_KIT.verde - ALFA_DO_KIT.cheio) * clamp01(verde));

/** O tom da quina chanfrada, do alto da face e do pé dela, em vezes o do bloco. */
const QUINA = 1.42;
const FACE = 1;
/** A face mais estreita (u) que isto é a quina de duas outras, gasta e clara. */
const ESTREITA = 0.26;
const QUINA_A_PRUMO = 1.5;
const PE = 0.4;
/** O tom do lado da fenda. */
const NA_FENDA = 0.5;

/** `grandes` são os triângulos das faces das peças grandes, os únicos que fazem sombra; `ind`, os outros. */
export interface MalhaKit { pos: number[]; nor: number[]; cor: number[]; grandes: number[]; ind: number[] }
export const malhaVazia = (): MalhaKit => ({ pos: [], nor: [], cor: [], grandes: [], ind: [] });

type P3 = readonly [number, number, number];

/** Um vértice; devolve o índice dele. */
function vertice(m: MalhaKit, p: P3, n: P3, tom: number, verde: number): number {
  const c = Math.min(255, Math.round(255 * TOM_MEDIO * tom)), l = Math.hypot(...n) || 1;
  m.pos.push(...p);
  m.nor.push(Math.round((n[0] / l) * 127), Math.round((n[1] / l) * 127), Math.round((n[2] / l) * 127), 0);
  m.cor.push(c, c, c, alfaDoKit(verde));
  return m.pos.length / 3 - 1;
}

/** Um quadrilátero de face plana: `a` e `b` em cima, `c` sob `a` e `d` sob `b`. */
function face(m: MalhaKit, ind: number[], a: P3, b: P3, c: P3, d: P3, tomAlto: number, tomBaixo: number, verde: number): void {
  const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2], vx = c[0] - b[0], vy = c[1] - b[1], vz = c[2] - b[2];
  // As diagonais: a normal média, também no quadrilátero torto.
  const n: P3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const i = vertice(m, a, n, tomAlto, verde), j = vertice(m, b, n, tomAlto, verde), k = vertice(m, c, n, tomBaixo, 0), q = vertice(m, d, n, tomBaixo, 0);
  ind.push(i, j, k, j, q, k);
}

/** O fundo de uma fenda: um pano de parede escuro de `a` a `b`, da altura deles até `y`. */
export function porFundo(m: MalhaKit, a: P3, b: P3, y: number, tom: number): void {
  face(m, m.ind, a, b, [a[0], y, a[2]], [b[0], y, b[2]], tom * PE, tom * PE, 0);
}

export interface Bloco {
  /** O contorno do topo e o do pé, ponto a ponto (área positiva em x, z), com a altura de cada um. */
  topo: readonly P3[];
  pe: readonly P3[];
  /** Que faces existem: a que outro bloco ou a terra cobre não se desenha. */
  faces: readonly boolean[];
  /** Que quinas do topo a intempérie alcança: claras. As outras encostam num vizinho. Sem ela, todas. */
  expostas?: readonly boolean[];
  tom: number;
  /** 0..1: quanto do topo é capim. */
  verde: number;
  /** Largura (u) do chanfro. */
  chanfro: number;
  /** Peça grande: faz sombra. */
  grande: boolean;
  /** Que faces são o lado de uma fenda: escuras de cima a baixo, sem quina clara. */
  fendas?: readonly boolean[];
  /** Outra peça cobre o topo desta: ele não se desenha. */
  semTopo?: boolean;
}

/** Soma um bloco à malha. */
export function porBloco(m: MalhaKit, b: Bloco): void {
  const n = b.topo.length;
  let mx = 0, my = 0, mz = 0;
  for (const p of b.topo) { mx += p[0] / n; my += p[1] / n; mz += p[2] / n; }
  // O topo recuado nas quinas que se veem; a quina desce do recuo à beira. A que o vizinho encosta fica viva.
  const exposta = (i: number): boolean => b.expostas?.[i] ?? true, daFace = b.grande ? m.grandes : m.ind;
  const dentro = b.topo.map((p, i): P3 => {
    const u = (i + n - 1) % n;
    if (!exposta(i) && !exposta(u)) return p;
    if (exposta(i) !== exposta(u)) {
      // Ponta de uma aresta que encosta: recua ao longo dela, e a peça do outro lado recua igual.
      const q = b.topo[exposta(i) ? u : (i + 1) % n], w = Math.min(0.35, b.chanfro / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1));
      return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w];
    }
    const l = Math.hypot(p[0] - mx, p[2] - mz) || 1, k = Math.min(0.35, b.chanfro / l);
    return [p[0] + (mx - p[0]) * k, p[1] + (my - p[1]) * k, p[2] + (mz - p[2]) * k];
  });
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const p = b.topo[i], q = b.topo[(i + 1) % n];
    nx += (p[2] - q[2]) * (p[1] + q[1]); ny += (p[0] - q[0]) * (p[2] + q[2]); nz += (p[1] - q[1]) * (p[0] + q[0]);
  }
  const cima: P3 = ny > 0 ? [nx, ny, nz] : [-nx, -ny, -nz];
  const anel = b.semTopo ? [] : dentro.map((p) => vertice(m, p, cima, b.tom * 1.06, b.verde));
  // O leque sai de um canto; no contorno que entra em algum ponto, sai do meio.
  const entra = dentro.some((p, i) => { const q = dentro[(i + 1) % n], r = dentro[(i + 2) % n]; return (q[0] - p[0]) * (r[2] - q[2]) - (q[2] - p[2]) * (r[0] - q[0]) < 0; });
  if (b.semTopo) { /* Coberto. */ } else if (entra) {
    const meio = vertice(m, [mx, my, mz], cima, b.tom * 1.06, b.verde);
    for (let i = 0; i < n; i++) daFace.push(meio, anel[(i + 1) % n], anel[i]);
  } else for (let i = 1; i + 1 < n; i++) daFace.push(anel[0], anel[i + 1], anel[i]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const beira = (k: number): P3 => (dentro[k] === b.topo[k] ? b.topo[k] : [b.topo[k][0], b.topo[k][1] - 0.8 * b.chanfro, b.topo[k][2]]), a = beira(i), c = beira(j);
    // Só a quina exposta é gasta e clara; a que encosta no vizinho segue o topo, e os dois se emendam.
    if (exposta(i)) face(m, m.ind, dentro[i], dentro[j], a, c, b.tom * QUINA, b.tom * QUINA * 0.94, 0.55 * b.verde);
    else if (b.faces[i] && (a !== dentro[i] || c !== dentro[j])) face(m, m.ind, dentro[i], dentro[j], a, c, b.tom * 1.02, b.tom * 0.8, b.verde);
    // Cada face com o seu tom: é o que separa as colunas à sombra.
    const quina = Math.hypot(b.topo[j][0] - b.topo[i][0], b.topo[j][2] - b.topo[i][2]) < ESTREITA;
    const f = b.fendas?.[i] ? NA_FENDA : quina ? QUINA_A_PRUMO : FACE * (0.8 + 0.34 * ((Math.abs(b.topo[i][0] * 7.13 + b.topo[i][2] * 3.77)) % 1));
    if (b.faces[i]) face(m, daFace, a, c, b.pe[i], b.pe[j], b.tom * f, b.tom * f * PE, 0);
  }
}

/** Um tufo de capim em `(x, y, z)`, de `folhas` lâminas de meia largura `largo` (do porte), virado ao acaso de `h`. */
export function porTufo(m: MalhaKit, x: number, y: number, z: number, porte: number, folhas: number, h: (q: number) => number, largo = 0.13): void {
  for (let i = 0; i < folhas; i++) {
    const g = (i + h(i)) * ((Math.PI * 2) / folhas), c = Math.cos(g), s = Math.sin(g), alto = porte * (0.65 + 0.6 * h(i + 20)), sai = porte * (0.3 + 0.55 * h(i + 40)), meia = largo * porte;
    const n: P3 = [0.35 * c, 1, 0.35 * s];
    const a = vertice(m, [x - s * meia, y - 0.04, z + c * meia], n, 0.55, 1), b = vertice(m, [x + s * meia, y - 0.04, z - c * meia], n, 0.55, 1);
    const p = vertice(m, [x + c * sai, y + alto, z + s * sai], n, 1.25, 1);
    // Dos dois lados: a lâmina é fina.
    m.ind.push(a, b, p, b, a, p);
  }
}
