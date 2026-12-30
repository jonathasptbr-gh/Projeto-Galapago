// O que TEM de falhar (`@ts-expect-error` reprova se compilar) e, no fim, o que o compilador NÃO pega.
import type { Avisar, FaceDoFogo, Janela, Jogo, Motivo, Mudou, Quadro, Resposta, Salto, Sistema } from './tipos';
import { criarFogo } from './fogo/fogo';

const nada = {
  janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'não o afeta',
  queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
} satisfies Mudou;

// 1. O motivo é de lista fechada.
// @ts-expect-error motivo vazio
export const vazio: Motivo = '';
// @ts-expect-error frase livre
export const livre: Resposta<Salto> = 'nada: a grade é só conta';
export const forma = {
  // @ts-expect-error motivo vazio, na forma que a fábrica usa
  mudou: { ...nada, janela: '' },
} satisfies Sistema;

// 2. Tipo de aviso esquecido.
export const semLajes = {
  // @ts-expect-error falta `lajes`
  mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta' },
} satisfies Sistema;
// @ts-expect-error sistema sem `mudou`
export const semMudou = { passo(): void {} } satisfies Sistema & Record<string, unknown>;
export const inventado = {
  // @ts-expect-error tipo que não existe
  mudou: { ...nada, chuva: 'relê a cada uso' },
} satisfies { mudou: Mudou };

// 3. O retorno anotado recusa o momento (TS2353); sem ele, `passo` fica visível para a lista.
export function anotada(): Sistema {
  // @ts-expect-error `passo` não existe em `Sistema`
  return { mudou: nada, passo(q: Quadro): void { void q; } };
}
export function certa() {
  return { mudou: nada, passo(q: Quadro): void { void q; } } satisfies Sistema & Record<string, unknown>;
}
export const usa = (q: Quadro): void => certa().passo(q);

// 4. O aviso errado, o save sem o par, o quadro e a janela escritos.
export function resto(avisar: Avisar, q: Quadro, j: Janela): void {
  // @ts-expect-error `queimada` não leva selo
  avisar.queimada({ selo: null });
  // @ts-expect-error quem lê não reescreve o quadro
  q.dt = 0;
  // @ts-expect-error a parte da janela não se troca por fora
  j.fogo = j.fogo;
}
// @ts-expect-error `gravar` sem `ler`
export const semPar = { mudou: nada, save: { chave: 'a', gravar: () => 1 } } satisfies Sistema;

// 5. A ordem da lista: usar antes da linha que cria não compila.
export function ordem(q: Quadro, corpo: { fatos(q: Quadro): readonly string[] }, fauna: { passo(q: Quadro, e: readonly string[]): void }): void {
  // @ts-expect-error `eventos` ainda não nasceu
  fauna.passo(q, eventos);
  const eventos = corpo.fatos(q);
}

// 6. O fogo de verdade cabe na face que `jogo` mostra, e os momentos dele se chamam pela lista.
export function linhas(jogo: Jogo, q: Quadro): FaceDoFogo {
  const fogo = criarFogo(jogo);
  fogo.impactos([]); fogo.passo(q); fogo.desenho(q); fogo.copas(q);
  return fogo;
}

// 7. Face tirada da fábrica (`ReturnType`) em dois sistemas que se leem: o tipo fecha em círculo.
interface JogoCircular { readonly a: ReturnType<typeof criarA>; readonly b: ReturnType<typeof criarB> }
export function criarA(jogo: Pick<JogoCircular, 'b'>) {
  // @ts-expect-error TS7023: o retorno de `ola` depende de si mesmo
  return { mudou: nada, ola: () => jogo.b.oi() } satisfies Sistema & Record<string, unknown>;
}
export function criarB(jogo: Pick<JogoCircular, 'a'>) {
  // @ts-expect-error TS7023: idem
  return { mudou: nada, oi: () => jogo.a.ola() } satisfies Sistema & Record<string, unknown>;
}

// Escrever o retorno só nos momentos não basta: uma resposta de `mudou` sem retorno escrito refaz o círculo (TS2502, TS7023).
// Com a face escrita à mão, os mesmos dois se leem, em `mudou` também.
interface FaceC { ola(): number }
interface FaceD { oi(): number }
interface JogoEscrito { readonly c: FaceC; readonly d: FaceD }
export function criarC(jogo: Pick<JogoEscrito, 'd'>) {
  return { mudou: { ...nada, salto: () => jogo.d.oi() }, ola: () => jogo.d.oi() } satisfies Sistema & FaceC & Record<string, unknown>;
}
export function criarD(jogo: Pick<JogoEscrito, 'c'>) {
  return { mudou: { ...nada, salto: () => jogo.c.ola() }, oi: () => jogo.c.ola() } satisfies Sistema & FaceD & Record<string, unknown>;
}
export const juntos = (jogo: JogoEscrito): JogoEscrito => ({ c: criarC(jogo), d: criarD(jogo) });

// --- o que o compilador NÃO pega (compila; fica com o guardião) ---
/** Gancho com nome errado: vira um momento qualquer. "Todo momento devolvido é chamado" é que acusa. */
export const trocado = { mudou: nada, preprar(): void {}, rebaze(): void {} } satisfies Sistema & Record<string, unknown>;
/** Escrita por dentro do que veio de `jogo`: a regra SISTEMA. */
export function porDentro(jogo: Pick<Jogo, 'janela'>): void { jogo.janela.fogo.calor[0] = 1; jogo.janela.agua.agua.fill(0); }
