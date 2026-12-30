/** As duas listas. FUNÇÃO, não constante: `agua.passo` só existe depois da fábrica. */
import { criarAgua, type AguaViva } from './agua';
import { criarContatoDaAgua, type ContatoDaAgua } from './agua_contato';
import { criarVistaDaAgua, type VistaDaAgua } from './agua_vista';
import type { Jogo, Linha, Quadro, Sistema } from './tipos';

type M = (q: Quadro) => void;
/** Os vizinhos da água, no papel: cada um é uma chamada de hoje em `quadroDoLoop`. */
export interface Vizinhos {
  corpo: { contato: M; passo: M }; janela: { troca: M; montagem: M };
  fatos: { colher: M }; fauna: { micro: M; cenario: M }; acoes: { passo: M };
  fogo: { passo: M }; caminho: { passo: M }; vista: { passo: M }; ceu: { passo: M }; superficie: { passo: M };
  vento: { passo: M }; pegadas: { passo: M }; particulas: { passo: M }; nuvens: { passo: M };
  nuvemDaCratera: { passo: M }; estilo: { passo: M }; som: { passo: M };
}
export interface Partes { agua: AguaViva; contato: ContatoDaAgua; vista: VistaDaAgua }

/** R9 (remendo): `Jogo` já traz as faces `agua` e `contato` que estas fábricas ainda vão devolver. */
export function nascer(jogo: Jogo, ligar: (p: Partial<Partes>) => void): Partes {
  const agua = criarAgua(jogo); ligar({ agua });
  const contato = criarContatoDaAgua(jogo); ligar({ contato });
  const vista = criarVistaDaAgua(jogo); ligar({ vista });
  return { agua, contato, vista };
}
export const sistemas = (p: Partes): readonly Sistema[] => [p.agua, p.contato, p.vista];

export const quadro = (p: Partes, v: Vizinhos): readonly Linha[] => [
  ['corpo', null, p.contato.sustenta],
  ['corpo', null, v.corpo.contato],
  ['corpo', null, v.corpo.passo],
  ['janela', null, v.janela.troca],          // troca AQUI: daqui para baixo é a janela nova
  ['preparo', null, v.janela.montagem],
  ['vida', 'vida_eventos', v.fatos.colher],
  ['vida', 'vida_micro', v.fauna.micro],
  ['vida', 'vida_cenario', v.fauna.cenario],
  ['acoes', null, v.acoes.passo],
  ['agua', 'agua_passo', p.contato.corrida],
  ['agua', 'agua_passo', p.agua.passo],
  ['agua', 'agua_pocas', p.vista.pocas],
  ['fogo', null, v.fogo.passo],
  ['caminho', null, v.caminho.passo],
  ['camera', null, v.vista.passo],
  ['ceu', null, v.ceu.passo],
  ['superficie', null, v.superficie.passo],
  ['vento', null, v.vento.passo],
  ['pegadas', null, v.pegadas.passo],
  ['particulas', null, v.particulas.passo],
  ['luz_agua', null, v.nuvens.passo],
  ['luz_agua', 'agua_luz', p.vista.luz],
  ['luz_agua', 'agua_fluidez', p.contato.passo],
  ['luz_agua', 'agua_fluidez', p.vista.fluidez],
  ['luz_agua', 'agua_fluidez', v.nuvemDaCratera.passo],
  ['estilo', null, v.estilo.passo],
  ['estilo', null, v.som.passo],
];
