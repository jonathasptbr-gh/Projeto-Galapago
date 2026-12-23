/**
 * PT1b: as pedras miúdas em volta de uma pedra da água: de 3 a 8, juntas, mais
 * do lado de cima da corrente, que é onde o rio as larga; umas afloram, outras
 * ficam no fundo. Nenhuma barra. Puro: o sorteio vem de quem chama.
 */
import { aguaFixaEm } from './relevo';
import type { AguaFixa } from './hidrografia';

/** Uma pedra miúda; o desenho (0 a 3) é a forma dela. */
export interface PedraMiuda { x: number; z: number; escala: number; alto: number; giro: number; desenho: number; afunda: number }

/** Escala da miúda: a menor e a maior (acima dela, a pedra barra). */
const ESCALA: readonly [number, number] = [0.16, 0.34];
/** Fração delas que nasce rio acima, num leque deste tanto (rad) para cada lado. */
const RIO_ACIMA = 0.7;
const LEQUE = 1.1;
/** Uma em cada tantas fica no fundo; as outras chegam à flor da água, onde ele deixa. */
const UMA_NO_FUNDO = 4;
/** O maior estica da altura dela para chegar à flor da água; o que sobra fica no fundo. */
const ESTICA = 2.4;
/** O menor grupo, até quantos lugares ele tenta para o completar, e a menor altura (× a escala) da que tem de caber por baixo do passo. */
const MENOR_GRUPO = 3;
const TENTA = 90;
const BAIXINHA = 0.3;

/** O desenho (0 a 3) da pedra no lugar: as células vizinhas têm outro. */
const desenhoEm = (x: number, z: number, celula: number): number => (((Math.floor(x / celula) + 2 * Math.floor(z / celula)) % 4) + 4) % 4;

/** O desenho que nenhuma das `outras` tem, a começar por `base`; com os quatro tomados, o da mais longe. */
export function desenhoLivre(x: number, z: number, outras: ReadonlyArray<{ x: number; z: number; desenho?: number }>, base: number): number {
  const perto = [Infinity, Infinity, Infinity, Infinity];
  for (const o of outras) if (o.desenho !== undefined) perto[o.desenho] = Math.min(perto[o.desenho], Math.hypot(o.x - x, o.z - z));
  let melhor = base;
  for (let q = 1; q < 4; q++) if (perto[(base + q) % 4] > perto[melhor]) melhor = (base + q) % 4;
  return melhor;
}

/** Uma pedra que disputa o desenho com as vizinhas: a de maior `vez` escolhe antes. */
export interface Disputa { x: number; z: number; vez: number }
/** O desenho de `p`, diferente do das vizinhas a até `perto` u que escolhem antes; `fundo` é até onde se segue a vizinha da vizinha. */
export function desenhoNaDisputa<T extends Disputa>(p: T, vizinhas: (p: T) => readonly T[], perto: number, fundo: number): number {
  const antes = fundo < 0 ? [] : vizinhas(p).filter((v) => v.vez > p.vez && Math.hypot(v.x - p.x, v.z - p.z) <= perto);
  return desenhoLivre(p.x, p.z, antes.map((v) => ({ x: v.x, z: v.z, desenho: desenhoNaDisputa(v, vizinhas, perto, fundo - 1) })), desenhoEm(p.x, p.z, 0.6 * perto));
}

const VOLTA = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]] as const;
/** A água que molha a pedra de pegada `r` (u) ali: a do ponto ou, na margem, a que ela toca. */
export function aguaDaPedra(x: number, z: number, r: number, semente: number): AguaFixa | null {
  for (const [a, b] of VOLTA) {
    const agua = aguaFixaEm(x + a * r, z + b * r, semente);
    if (agua) return agua;
  }
  return null;
}

/** O chão da miúda, em passos de 1/1024 u: ela pode cair no chunk vizinho, onde a altura difere na última casa entre o Worker e a cena. */
export const pisoDaMiuda = (chao: (x: number, z: number) => number, x: number, z: number): number => Math.round(chao(x, z) * 1024) / 1024;

/**
 * As miúdas em volta de (x, z), de fora de um raio `r` (u) para fora. `topo` é
 * a altura (u) que nenhuma passa, e `cabe` recusa um lugar.
 */
export function grupoDePedras(x: number, z: number, r: number, semente: number, chao: (x: number, z: number) => number, h: (q: number) => number, topo = Infinity, cabe: (x: number, z: number, escala: number) => boolean = () => true): PedraMiuda[] {
  const agua = aguaDaPedra(x, z, r, semente), n = 3 + Math.floor(5.99 * h(0)), primeiro = Math.floor(4 * h(1)), out: PedraMiuda[] = [];
  const corre = agua ? Math.hypot(agua.direcao.x, agua.direcao.y) : 0, rumo = corre > 0.01 ? Math.atan2(-agua!.direcao.y, -agua!.direcao.x) : 2 * Math.PI * h(2);
  // Quem não cabe tenta outro lugar, cada vez um pouco mais longe: o grupo não some no fundo nem ao lado do caminho dela.
  for (let k = 0; out.length < n && k < (out.length < MENOR_GRUPO ? TENTA : 4 * n); k++) {
    const s = (q: number): number => h(10 + 8 * k + q), escala = ESCALA[0] + (ESCALA[1] - ESCALA[0]) * s(0);
    const a = rumo + (s(1) < RIO_ACIMA ? LEQUE : Math.PI) * (2 * s(2) - 1), d = r + escala * 0.6 + (0.75 + Math.min(1.3, (0.2 * k) / n)) * s(3) ** 1.5;
    const px = x + d * Math.cos(a), pz = z + d * Math.sin(a);
    if (!cabe(px, pz, escala) || out.some((o) => Math.hypot(o.x - px, o.z - pz) < 0.75 * (o.escala + escala))) continue;
    const pe = pisoDaMiuda(chao, px, pz), afunda = 0.2 * escala, aflora = agua ? (agua.nivel + 0.07 + 0.15 * s(4) - pe + afunda) / escala : 0;
    let alto = 0.6 + 0.4 * s(5);
    if (out.length % UMA_NO_FUNDO !== 1) {
      if (aflora > ESTICA && k < 3 * n) continue;
      if (aflora <= ESTICA) alto = Math.max(alto, aflora);
    }
    alto = Math.min(alto, (topo - pe + afunda) / escala);
    if (alto < BAIXINHA) continue;
    out.push({ x: px, z: pz, escala, alto, giro: 2 * Math.PI * s(7), desenho: desenhoLivre(px, pz, out, (primeiro + out.length) % 4), afunda });
  }
  return out;
}
