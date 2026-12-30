import type { Jogo, Quadro, Sistema } from './tipos';
import type { SistemaFogo } from './fogo';
export type Linha = readonly [fase: string, momento: (q: Quadro) => void];
/** O que a sessão 4 ainda não moveu e a lista precisa receber do main (ninguém importa o main). */
export type Restos = Record<'ensaio' | 'corpo' | 'perigo' | 'marca' | 'janela' | 'descarte' | 'refeitos' | 'preparo' | 'refeitos2' | 'descarte2'
  | 'eventos' | 'frutosCaindo' | 'micro' | 'cenario' | 'golpes' | 'cratera' | 'fomeDoTiro' | 'rastro' | 'aguaPasso' | 'aguaDesenho'
  | 'caminho' | 'camera' | 'ceu' | 'superficie' | 'vento' | 'particulas' | 'som', (q: Quadro) => void>;
export const sistemas = (fogo: SistemaFogo, outros: readonly Sistema[]): readonly Sistema[] => [...outros, fogo];
export function quadro(j: Pick<Jogo, 'fogo'>, r: Restos): readonly Linha[] {
  const { fogo } = j;
  return [
    ['corpo', r.corpo], ['corpo', r.perigo], ['corpo', r.marca],
    ['janela', r.janela], ['descarte', r.descarte], ['refeitos', r.refeitos], ['preparo', r.preparo], ['refeitos', r.refeitos2], ['descarte', r.descarte2],
    ['vida', r.eventos], ['vida', r.frutosCaindo], ['vida', r.micro], ['vida', r.cenario],
    ['acoes', r.golpes], ['acoes', r.cratera], ['acoes', r.fomeDoTiro], ['acoes', fogo.impactos],
    ['agua', r.rastro], ['agua', r.aguaPasso], ['agua', r.aguaDesenho],
    ['fogo', fogo.passo], ['fogo', fogo.desenho], ['fogo', fogo.copas],
    ['caminho', r.caminho], ['camera', r.camera], ['ceu', r.ceu], ['superficie', r.superficie], ['vento', r.vento],
    ['particulas', r.particulas], ['estilo', r.som],
  ];
}
