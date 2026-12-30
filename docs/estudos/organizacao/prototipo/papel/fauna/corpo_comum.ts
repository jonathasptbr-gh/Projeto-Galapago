// PAPEL: E6b no formato. O sistema é um; os corpos são muitos. §4 só fala de estado de sistema e tem um `jogo.corpo` no singular.
import type { Corpo } from '@jogo/sim/corpo';
import type { Alvo } from '@jogo/sim/alvos';
import type { AguaDoCorpo, Mundo } from '@jogo/sim/mundo';
import type { Sistema, Quadro } from './tipos';

/** 'eu', 'selvagem:12', 'rede:ana:3'. Estável na troca, no save e na rede; não é a posição numa lista. */
export type IdCorpo = string & { readonly _id?: never };
/** A mesma ação, venha do dedo, do instinto ou da rede. */
export type Acao = { tipo: 'andar'; rumo: { x: number; z: number }; forca: number } | { tipo: 'pulo' } | { tipo: 'golpe'; nome: string; mira: { x: number; z: number } };
export interface Pedido { quem: IdCorpo; acao: Acao }
/** O fato precisa de dono: hoje é texto solto ('bote:acerto:reativo:0'), sem QUEM bateu. */
export interface FatoDoCorpo { quem: IdCorpo; tipo: string; em?: IdCorpo; comElemento?: boolean }
export interface CorpoLido { readonly id: IdCorpo; readonly codigo: string; readonly x: number; readonly z: number; readonly y: number; readonly noAr: boolean; readonly porte: number }

export interface Corpos extends Sistema {
  readonly eu: IdCorpo;
  um(id: IdCorpo): CorpoLido | null;
  perto(x: number, z: number, raio: number): Iterable<CorpoLido>;
  pedir(p: Pedido): void;
  passo(q: Quadro): void;
}
interface Interno { id: IdCorpo; codigo: string; corpo: Corpo; agua: AguaDoCorpo; fila: Acao[] }

/** O passo com o Corpo de HOJE, para mostrar o que segura: */
export function passoDeTodos(todos: readonly Interno[], fixo: number, mundo: Mundo, alvos: readonly Alvo[], fatos: FatoDoCorpo[]): void {
  for (const c of todos) {
    mundo.agua = c.agua;                                   // REMENDO: a água "do corpo" mora no Mundo (main 3599, sim/mundo 230-242)
    c.corpo.passo(fixo, mundo, alvos.filter((a) => a.id !== c.id)); // REMENDO: senão ele mira em si mesmo
    for (const e of c.corpo.drenarEventos()) fatos.push({ quem: c.id, tipo: e, comElemento: c.corpo.tiroComElemento });
  }
}
