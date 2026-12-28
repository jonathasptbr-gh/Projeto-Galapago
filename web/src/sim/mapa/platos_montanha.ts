/**
 * R49: a vida nos platôs da trama de trilhas. Cada platô é um jardim conforme a
 * altura: campina de flor e moita embaixo, urzal com moita da serra no meio e
 * almofadas rentes no alto. Só plantas e bichos que já existem; quem escolhe
 * flor, moita, urze e bicho pergunta aqui. Puro na semente.
 */
import { MONTANHA, chaveDoMundo, pesoDaMontanha, somaDaMontanha } from './montanha';
import { caminhoEm, caminhosDaMontanha } from './montanha_pedra';
import { LONGE_DO_RELEVO } from './relevo';
import { smoothstep } from './ruido';

export const ANDARES = ['campina', 'urzal', 'almofada'] as const;
export type Andar = (typeof ANDARES)[number];
export interface Jardim { x: number; z: number; raio: number; andar: Andar }

/** Meia largura (u) da trilha a partir da qual ali é platô, e quanto (u) o jardim passa da beira dele. */
const DE_PLATO = 6.2;
const EM_VOLTA = 4;
/** Altura (u) do maciço em que a campina dá lugar ao urzal, e ele às almofadas. */
const SOBE: readonly [number, number] = [32, 62];

const memo = new Map<number, readonly Jardim[]>();

/** Os jardins da montanha da semente: um por platô. */
export function jardinsDaMontanha(semente: number): readonly Jardim[] {
  if (!MONTANHA.ligada) return [];
  const mundo = chaveDoMundo(semente);
  let lista = memo.get(mundo);
  if (lista) return lista;
  // O meio do platô é onde a trilha é mais larga.
  const largos = caminhosDaMontanha(semente, LONGE_DO_RELEVO).flatMap(({ x, z, meia }) => Array.from(meia, (raio, i) => ({ x: x[i], z: z[i], raio })).filter((p) => p.raio > DE_PLATO)).sort((a, b) => b.raio - a.raio);
  const jardins: Jardim[] = [];
  for (const p of largos) if (jardins.every((j) => Math.hypot(j.x - p.x, j.z - p.z) > j.raio + p.raio)) {
    const h = somaDaMontanha(p.x, p.z, semente);
    jardins.push({ ...p, andar: ANDARES[Number(h >= SOBE[0]) + Number(h >= SOBE[1])] });
  }
  if (memo.size > 8) memo.clear();
  memo.set(mundo, lista = jardins);
  return lista;
}

/** O jardim do ponto e quanto (0..1) ele é dele; `null` fora de todos. */
export function jardimEm(x: number, z: number, semente: number): { andar: Andar; quanto: number } | null {
  if (!MONTANHA.ligada || pesoDaMontanha(x, z, semente) < 0.5) return null;
  for (const j of jardinsDaMontanha(semente)) {
    const d = Math.hypot(j.x - x, j.z - z) - j.raio;
    if (d < EM_VOLTA) return { andar: j.andar, quanto: 1 - smoothstep(0, EM_VOLTA, d) };
  }
  return null;
}

/** Quantas vezes mais moita nasce no jardim; até `LIMPA` u do eixo da trilha, nenhuma: ali se passa. */
const MOITAS: Readonly<Record<Andar, number>> = { campina: 5, urzal: 4, almofada: 1 };
const LIMPA = 2;
export function moitasNoPlato(x: number, z: number, semente: number): number {
  const j = jardimEm(x, z, semente);
  if (!j) return 1;
  return caminhoEm(x, z, semente, LONGE_DO_RELEVO).meio > LIMPA ? 1 + (MOITAS[j.andar] - 1) * j.quanto : 0;
}

/** Quanto (0..1) o platô é tapete de urze: só o do meio da montanha. */
export function urzeNoPlato(x: number, z: number, semente: number): number {
  const j = jardimEm(x, z, semente);
  return j?.andar === 'urzal' ? j.quanto : 0;
}
