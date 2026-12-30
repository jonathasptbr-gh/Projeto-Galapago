// O que TEM de falhar na fauna, e os dois sistemas que se leem (fogo ↔ fauna) juntos no mesmo `jogo`.
import { sincronizar } from '@web/sim/alvos';
import type { Alvo } from '@web/sim/alvos';
import type { FatosDoCorpo, Quadro } from '../tipos';
import { criarFogo } from '../fogo/fogo';
import { criarFauna } from './fauna';
import type { FaceDaFaunaInteira, JogoComFauna } from './tipos_fauna';

// 1. O fogo pede `fauna.abalar`, a fauna pergunta `fogo.queimando`: com as faces à mão não fecha círculo.
export function juntos(jogo: JogoComFauna): Pick<JogoComFauna, 'fogo' | 'fauna'> { return { fogo: criarFogo(jogo), fauna: criarFauna(jogo) }; }

// 2. Fora de ordem não compila; esquecer o argumento também não.
export function ordem(q: Quadro, corpo: { fatos(): FatosDoCorpo }, jogo: JogoComFauna): void {
  const fauna = criarFauna(jogo);
  // @ts-expect-error TS2448: a micro antes de drenar os fatos
  fauna.passoDaMicro(q, fatos);
  const fatos = corpo.fatos();
  // @ts-expect-error TS2554: sem os fatos
  fauna.golpes();
  // O que o compilador NÃO pega: a ordem entre dois momentos do MESMO sistema.
  fauna.passoDoCenario(q); fauna.passoDaMicro(q, fatos);
}

// 3. O abalo é pedido com nome fechado, em metros; a fila não aparece fora.
export function pedidos(f: FaceDaFaunaInteira): void {
  // @ts-expect-error TS2345: tipo de abalo que não existe
  f.abalar('trovao', 0, 0);
  // @ts-expect-error TS2339: ninguém alcança a fila
  f.abalos.length = 0;
}

// 4. As contas de hoje recebem listas que se escrevem: ao migrar, `sim/alvos` passa a pedir `readonly AlvoReativo[]`.
export function miras(lista: Alvo[], f: FaceDaFaunaInteira): void {
  // @ts-expect-error TS4104: `sincronizar(out, reativos: AlvoReativo[])`
  sincronizar(lista, f.reativos);
  sincronizar(lista, [...f.reativos]);
}
