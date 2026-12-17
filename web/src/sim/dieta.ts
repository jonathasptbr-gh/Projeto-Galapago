/**
 * DIETA E ESCADA DE QUALIDADE (E3d do esqueleto, conceito "Comida mínima e
 * microfauna", operador 2026-12-17). Regra pura, sem DOM nem `three`.
 *
 * - **Escada:** grama e nuvem de insetos < rato, pássaro, sapo, lagartixa,
 *   cigarra < peixe e lagostim < fruta e verdura < presa. A comida é abundante
 *   e só varia de qualidade: quanto mais comum, mais fraca.
 * - **Dieta** (opção em ⚙ › SOBREVIVÊNCIA): herbívora pasta a grama e come
 *   fruta e verdura; carnívora come microfauna e presa (a fruta não alimenta);
 *   onívora come microfauna, fruta, verdura e presa, grama não. Cada dieta
 *   aproveita mais (`proprio_x`) o que é dela; a onívora, generalista, não tem
 *   bônus.
 *
 * Números em `dados/microfauna.json` (`escada`, `dieta`).
 */

import microJson from '../../../dados/microfauna.json';

export type Dieta = 'herbivora' | 'carnivora' | 'onivora';
export const DIETAS: readonly Dieta[] = ['herbivora', 'carnivora', 'onivora'];
export const CHAVE_DIETA = 'galapago-dieta';

/** O item da escada: a grama, cada bicho da microfauna, a fruta (e verdura) e a presa. */
export type ItemEscada =
  | 'grama' | 'insetos' | 'rato' | 'passaro' | 'sapo' | 'lagartixa' | 'cigarra' | 'peixe' | 'lagostim' | 'fruta' | 'presa';

/** A categoria da dieta: o que ela come ou não. */
export type Categoria = 'grama' | 'micro' | 'fruta' | 'presa';

interface DefDieta { come: Categoria[]; propria: Categoria[] }
export interface DefsDieta {
  padrao: Dieta;
  proprio_x: number;
  pasto_s: number;
  herbivora: DefDieta;
  carnivora: DefDieta;
  onivora: DefDieta;
}

export const ESCADA: Readonly<Record<ItemEscada, number>> = (microJson as unknown as { escada: Record<ItemEscada, number> }).escada;
export const DEFS_DIETA: Readonly<DefsDieta> = (microJson as unknown as { dieta: DefsDieta }).dieta;

/** Os degraus da escada, do mais fraco ao mais forte (cada grupo com a mesma qualidade). */
export const DEGRAUS: readonly (readonly ItemEscada[])[] = [
  ['grama', 'insetos'],
  ['rato', 'passaro', 'sapo', 'lagartixa', 'cigarra'],
  ['peixe', 'lagostim'],
  ['fruta'],
  ['presa'],
];

export function categoriaDe(item: ItemEscada): Categoria {
  if (item === 'grama' || item === 'fruta' || item === 'presa') return item;
  return 'micro';
}

/** Valor guardado → dieta; ausente ou estranho, o padrão. */
export function dietaInicial(salvo: string | null, defs: DefsDieta = DEFS_DIETA): Dieta {
  return DIETAS.includes(salvo as Dieta) ? (salvo as Dieta) : defs.padrao;
}

export function proximaDieta(d: Dieta): Dieta {
  return DIETAS[(DIETAS.indexOf(d) + 1) % DIETAS.length];
}

/** A dieta come essa categoria? */
export function come(dieta: Dieta, c: Categoria, defs: DefsDieta = DEFS_DIETA): boolean {
  return defs[dieta].come.includes(c);
}

/** Quanto a dieta aproveita da categoria: 0 (não come), 1, ou `proprio_x` (é dela). */
export function aproveitamento(dieta: Dieta, c: Categoria, defs: DefsDieta = DEFS_DIETA): number {
  if (!come(dieta, c, defs)) return 0;
  return defs[dieta].propria.includes(c) ? defs.proprio_x : 1;
}

/**
 * A fome reposta por um item nessa dieta. `base` é o valor do item (a fruta
 * tem o seu por espécie; sem ele, o da escada).
 */
export function nutricao(dieta: Dieta, item: ItemEscada, base?: number, defs: DefsDieta = DEFS_DIETA): number {
  const v = typeof base === 'number' ? base : ESCADA[item];
  return v * aproveitamento(dieta, categoriaDe(item), defs);
}

/** Herbívora pasta: parada, em chão seco, com fome, sem nada melhor ao alcance. */
export function podePastar(c: { dieta: Dieta; parada: boolean; noSeco: boolean; fome: number; saciada: number; desdeS: number }, defs: DefsDieta = DEFS_DIETA): boolean {
  return come(c.dieta, 'grama', defs) && c.parada && c.noSeco && c.fome < c.saciada && c.desdeS >= defs.pasto_s;
}

export const NOME_DIETA: Readonly<Record<Dieta, string>> = { herbivora: 'HERBÍVORA', carnivora: 'CARNÍVORA', onivora: 'ONÍVORA' };
export const NOME_ITEM: Readonly<Record<ItemEscada, string>> = {
  grama: 'GRAMA', insetos: 'INSETOS', rato: 'RATO', passaro: 'PÁSSARO', sapo: 'SAPO', lagartixa: 'LAGARTIXA',
  cigarra: 'CIGARRA', peixe: 'PEIXE', lagostim: 'LAGOSTIM', fruta: 'FRUTA', presa: 'PRESA',
};
