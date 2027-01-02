/** O que barra o que anda solto no chão (tronco e pedra): uma conta só, para os dois. */
import { CONTATO_DADOS, raioDoTroncoEmPe } from './sim/contato';
import { sobrePedras, type Barreira, type Vara } from './sim/tronco_levado';
import type { Levados } from './mundo_chunks';
import type { Jogo } from './sistemas/tipos';

type DoJogo = Pick<Jogo, 'cena' | 'corte' | 'chao'>;
/** Até onde (m), em volta dele, se olha o que o barra, e de quanto em quanto (s). */
export const EM_VOLTA = 8, RELE_S = 0.5;
/** Por cima do que é mais baixo que isto (m), ele passa. */
export const PASSA_M = 0.35;
/** Empurrado sem andar por isto (s), está preso; e, no TESTE, até onde (m) se procura um. */
export const PRENDE_S = 0.25, PERTO_M = 90;
/** Entre um ponto e outro em que o chão se lê cabe uma pedra baixa: ela conta isto (m) mais larga. */
const PEDRA_FOLGA_M = 0.08;

/** O que há em volta da vara e passa de `passa` (m), e o tronco das árvores de pé. */
export function emVoltaDe(jogo: DoJogo, { x, z, dx, dz, L }: Vara, passa = PASSA_M): Barreira[] {
  const mx = x + (dx * L) / 2, mz = z + (dz * L) / 2, perto = (ax: number, az: number, r: number): boolean => Math.hypot(ax - mx, az - mz) < L / 2 + r + EM_VOLTA;
  return [
    ...jogo.cena.colisoresCorpo().filter((c) => (c.tipo === 'tronco' || c.altura > passa) && perto((c.ax + c.bx) / 2, (c.az + c.bz) / 2, c.raio + Math.hypot(c.bx - c.ax, c.bz - c.az) / 2)),
    ...jogo.corte.dePe(jogo.cena.vegetacao.arvores).filter((a) => perto(a.x, a.z, 1)).map((a) => ({ ax: a.x, az: a.z, bx: a.x, bz: a.z, raio: raioDoTroncoEmPe(a.porte, CONTATO_DADOS.raio_arvore_m) })),
  ];
}
/** O chão `alto`, com as pedras baixas em volta da vara. */
export function comPedras(jogo: DoJogo, v: Vara, alto: (x: number, z: number) => number, passa = PASSA_M): (x: number, z: number) => number {
  return sobrePedras(alto, jogo.cena.colisoresCorpo().filter((c) => c.tipo === 'pedra' && c.altura <= passa && Math.hypot(c.ax - v.x, c.az - v.z) < v.L + EM_VOLTA), PEDRA_FOLGA_M);
}
/** A lista sem os que saíram e com os que chegaram, a mesma enquanto nada mudar. */
export function comLevados<T, L extends { fora: ReadonlySet<string> } = Levados>(fica: (t: T, fora: ReadonlySet<string>) => boolean, chegam: (l: L) => readonly T[]): (lista: readonly T[], l: L) => readonly T[] {
  let de: { lista: readonly T[]; l: L } | null = null, junta: readonly T[] = [];
  return (lista, l) => {
    const novos = chegam(l);
    // A árvore cortada que mudou de lugar chega sem nada do mapa ter saído.
    if (!l.fora.size && !novos.length) return lista;
    if (de?.lista !== lista || de.l !== l) {
      de = { lista, l };
      junta = [...lista.filter((t) => fica(t, l.fora)), ...novos];
    }
    return junta;
  };
}
/** A vara inteira está na janela? */
export const cabeNaJanela = (jogo: DoJogo, { x, z, dx, dz, L }: Vara): boolean => jogo.chao.dentro(x, z) && jogo.chao.dentro(x + dx * L, z + dz * L);
export const varaComoBarreira = ({ x, z, dx, dz, L }: Vara, raio: number): Barreira => ({ ax: x, az: z, bx: x + dx * L, bz: z + dz * L, raio });
