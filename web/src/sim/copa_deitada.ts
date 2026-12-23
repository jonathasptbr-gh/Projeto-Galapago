/**
 * B49b — A COPA DEITADA COM A FOLHAGEM DA MATA (operador, 2026-12-17, teste
 * guiado do B49: "as folhas não são a mesma folhagem da mata, devem ser o
 * mesmo estilo"). LÓGICA PURA (sem `three`).
 *
 * A copa da caída recente deixou de ser um desenho à parte (cartões de cor
 * por vértice, que saíram): agora é a MESMA copa em pé da
 * espécie da árvore que caiu (`Folhas_<Espécie>_<n>`, a T3 do atlas na alta e
 * na média, a do estilo na baixa), só deitada e assentada acima do capim. O
 * jogo a desenha com o programa das copas (cor, atlas, luz, estação), sem a
 * dobra do vento do B50 (`copa_caida_view`).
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
 *   em leque (a gravidade da copa deitada, como no R6). O pêndulo sai: a
 *   caída não balança.
 *
 * Atlas (`uv`), billboard e sorteio da queda (`b`) e cor (`c`) ficam como na
 * copa em pé.
 *
 * B49c (TG1, operador, 2026-12-17: "copa deitada densa demais"): a deitada
 * leva ~70 % das folhas da árvore viva (`COPA_DEITADA.folhas`); compressão e
 * formato ficam. Sai o cartão inteiro: na T3 pelo sorteio dele (`b.w`, o
 * mesmo da queda de outono — os dois triângulos do miolo têm o mesmo), na do
 * estilo (uma folha por triângulo) por um hash do triângulo. Sorteio
 * uniforme, então a silhueta e a medida não mudam.
 *
 * RT2 (TG2, operador: "ainda densa"): ~50 % (`COPA_DEITADA.folhas`), com a
 * de 70 % ao lado para o operador comparar (`OTIM.copaCaidaRala`).
 */
import { COPA_CAIDA, PREFIXO_COPA_CAIDA, RECENTE, TOPO_DO_CAPIM, type FormaCopaCaida } from './caidos_malha';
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
   * RT2 (TG2: "ainda densa a ~70 %"): 50 %; a de antes (`folhasAntes`) fica
   * para comparar (COPA CAÍDA em ⚙ › TESTES DA VERSÃO).
   */
  folhas: 0.5,
  folhasAntes: 0.7,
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

/** Uma copa (T3 ou do estilo): posição, normal, cor e, se houver, atlas, billboard e pêndulo. */
export interface MalhaCopaDeitavel {
  v: number[];
  n: number[];
  c: string[];
  uv?: number[];
  b?: number[];
  p?: number[];
}

/** 0–1 por triângulo (estável): o sorteio da folha da copa do estilo, sem `b`. */
function sorteioDoTriangulo(t: number): number {
  const s = Math.sin(t * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * B49c: só os cartões que ficam (fração `folhas`): o sorteio do cartão (`b.w`
 * do 1º vértice) ou, sem `b`, o do triângulo. Todos os atributos por vértice
 * vão juntos.
 */
export function rarearCopa<M extends MalhaCopaDeitavel>(m: M, folhas: number = COPA_DEITADA.folhas): M {
  if (folhas >= 1) return m;
  const nt = m.c.length / 3;
  const fica: number[] = [];
  for (let t = 0; t < nt; t++) {
    const w = m.b ? m.b[t * 12 + 3] : sorteioDoTriangulo(t);
    if (w < folhas) fica.push(t);
  }
  const por = <T>(a: readonly T[] | undefined, k: number): T[] | undefined => {
    if (!a) return undefined;
    const out: T[] = [];
    for (const t of fica) for (let j = t * 3 * k; j < (t + 1) * 3 * k; j++) out.push(a[j]);
    return out;
  };
  const out = { ...m, v: por(m.v, 3)!, n: por(m.n, 3)!, c: por(m.c, 1)! };
  if (m.uv) out.uv = por(m.uv, 2);
  // B53: os que ficam são os de sorteio baixo, que o outono derruba primeiro; espalhado de
  // novo em 0–1, a caída perde as folhas no ritmo da árvore de pé, e não toda na metade dele.
  if (m.b) out.b = por(m.b, 4)!.map((x, i) => (i % 4 === 3 ? x / folhas : x));
  if (m.p) out.p = por(m.p, 3);
  return out;
}

/**
 * A copa deitada (mesmo tipo da de entrada, sem o pêndulo e com a fração `folhas` das folhas, B49c/RT2) e `tri`.
 * R37: com a `medida`, ela segue os galhos da árvore deitada inteira (`sim/arvore_deitada`) e guarda a abertura da de pé.
 */
export function deitarCopa<M extends MalhaCopaDeitavel>(emPe: M, folhas: number = COPA_DEITADA.folhas, medida: MedidaDeitada | null = null): Omit<M, 'p'> & { tri: number } {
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
  const sX = medida ? medida.k : presa(A / Math.max((y1 - y0) / 2, 1e-3));
  const sZ = medida ? medida.k : presa(B / Math.max(r, 1e-3));
  const sY = (topo - base) / Math.max(x1 - x0, 1e-3);
  const yMeio = (y0 + y1) / 2;
  /** Em pé → deitada: X = altura, Y = lado (−x) espremido, Z = z. */
  const deitar = (x: number, y: number, z: number): [number, number, number] => {
    if (!medida) return [(y - yMeio) * sX, base + (x1 - x) * sY, z * sZ];
    const g = pontoDeitado(medida, x, y, z, base);
    return [g[0] - RECENTE.centroCopa, g[1], g[2]];
  };
  const v: number[] = new Array(nv * 3);
  const n: number[] = new Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2];
    const q = queda(i);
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
    const s = medida ? medida.k * achatarEm(medida, eixoDeitadoEm(p[0] + RECENTE.centroCopa), -x, base) : sY;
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
