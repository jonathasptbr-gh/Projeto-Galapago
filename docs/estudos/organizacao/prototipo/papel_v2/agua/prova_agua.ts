// O que a água prova da v2: a face cabe, a ordem errada não compila, e o que o compilador deixa passar.
import type { FaceDaAgua, FatosDoCorpo, Jogo, Quadro } from '../tipos';
import { criarAgua } from './agua';
import { criarContatoDaAgua } from './agua_contato';
import { criarVistaDaAgua } from './agua_vista';

export const face = (jogo: Jogo): FaceDaAgua => criarAgua(jogo);

export function ordem(jogo: Jogo, q: Quadro, fatos: FatosDoCorpo): void {
  const contato = criarContatoDaAgua(jogo), vista = criarVistaDaAgua(jogo);
  // @ts-expect-error o desenho antes de o contato rodar
  vista.fluidez(q, rastro);
  const rastro = contato.passo(q, fatos);
  // @ts-expect-error quem recebe não reescreve o rastro
  rastro.ponta = null;
  // @ts-expect-error `jogo.agua` só se põe na linha em que nasce
  jogo.agua = criarAgua(jogo);
  // @ts-expect-error a cheia não se escreve por fora: pede-se `encher`
  jogo.agua.cheia = 1;
}

// Compila, e é erro: a fábrica lê o que é do mundo antes de ele existir. Só o guardião pega.
export function cedoDemais(jogo: Pick<Jogo, 'janela'>) {
  const semente = jogo.janela.mapa.semente;
  return { semente };
}
/** Compila também: escrever por dentro do que veio de `jogo`. As duas primeiras linhas são de donos legítimos; a última, não. */
export function porDentro(jogo: Pick<Jogo, 'janela' | 'pipeline' | 'cena'>): void {
  jogo.janela.agua.cheia = 1; // a água, na parte dela da janela
  jogo.pipeline.antesDaCena = null; // quem se pendura no render
  jogo.cena.grama.uniforms.uBeiraCheia.value = 0; // só a grama
}
