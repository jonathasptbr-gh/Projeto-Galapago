// PAPEL: sistemas/lista.ts. Do passo do corpo ao render, cada linha com a linha de main.ts que ela reproduz (conferida por ordem.mjs).
import type { NomeFase } from '@jogo/registro_desempenho';
import type { Alvo } from '@jogo/sim/alvos';
import type { Jogo, Mudanca, Quadro, Sistema, Troca } from './tipos';
import { criarFauna } from './fauna';

type M = (q: Quadro) => void;
/** Os vizinhos, só pelo nome (cada um é o arquivo de outro sistema). */
export interface Vizinhos {
  toque: Sistema & { gesto: M; marca: M }; corpo: Sistema & { passo: M }; sobrevivencia: Sistema & { passo: M; pedeEventos: M };
  streaming: Sistema & { trocar: M; descartar: M; refazer: M; preparar: M; refazerDeNovo: M; descartarDeNovo: M };
  eventos: Sistema & { drenar: M }; vento: Sistema & { bote: M; passo: M }; frutos: Sistema & { passo: M };
  relevo: Sistema & { cratera: M }; fogo: Sistema & { impactos: M; passo: M }; agua: Sistema & { passo: M; pocas: M; fluidez: M };
  caminho: Sistema & { passo: M }; camera: Sistema & { passo: M }; ceu: Sistema & { passo: M }; som: Sistema & { passo: M };
}
/** [fase do registro, etapa ou null, linha de hoje, quem]. A proposta tem só o primeiro e o último. */
export type Linha = readonly [NomeFase, string | null, number, M];

/** TEM de ser função: na carga do módulo não há janela, nem corpo, nem `fauna.passoDoPerigo`. */
export function montar(jogo: Jogo, v: Vizinhos) {
  const fauna = criarFauna(jogo);
  const SISTEMAS: readonly Sistema[] = [v.toque, v.corpo, v.sobrevivencia, v.streaming, v.eventos, v.vento, v.frutos, fauna, v.relevo, v.fogo, v.agua, v.caminho, v.camera, v.ceu, v.som];
  const QUADRO: readonly Linha[] = [
    ['entrada', null, 4242, v.toque.gesto],
    ['corpo', null, 4258, v.corpo.passo],                 // por dentro: fauna.alvoDoBote, reativos.empurrar (quadro anterior)
    ['corpo', null, 4262, v.sobrevivencia.passo],
    ['corpo', null, 4271, fauna.passoDoPerigo],
    ['corpo', null, 4272, fauna.alvos],
    ['corpo', null, 4272, v.toque.marca],
    ['janela', null, 4277, v.streaming.trocar],           // ← o MEIO da lista: aqui rodam os ganchos rebase, troca, mudou(copas)
    ['descarte', null, 4284, v.streaming.descartar],
    ['refeitos', null, 4287, v.streaming.refazer],
    ['preparo', null, 4289, v.streaming.preparar],
    ['refeitos', null, 4292, v.streaming.refazerDeNovo],  // a mesma fase duas vezes: soma
    ['descarte', null, 4294, v.streaming.descartarDeNovo],
    ['vida', 'vida_eventos', 4299, v.eventos.drenar],
    ['vida', 'vida_eventos', 4303, v.sobrevivencia.pedeEventos],
    ['vida', 'vida_eventos', 4306, v.vento.bote],         // abalo 'vento', lido já neste quadro
    ['vida', 'vida_eventos', 4318, v.frutos.passo],
    ['vida', 'vida_micro', 4322, fauna.passoDaMicro],     // abalos 'bote' e 'pouso', lidos já neste quadro
    ['vida', 'vida_cenario', 4325, fauna.passoDoCenario],
    ['vida', null, 4325, (q) => { if (!q.pausa) jogo.fatos.virarAbalos(); }], // main 1893: NÃO no fim do quadro
    ['acoes', null, 4328, fauna.golpes],                  // vale no desenho do quadro seguinte
    ['acoes', null, 4341, v.relevo.cratera],              // abalo 'cratera', lido no quadro seguinte
    ['acoes', null, 4345, v.fogo.impactos],               // abalo 'fogo', idem
    ['agua', 'agua_passo', 4355, v.agua.passo],           // abalo 'agua', idem
    ['agua', 'agua_pocas', 4373, v.agua.pocas],
    ['fogo', null, 4390, v.fogo.passo],
    ['caminho', null, 4398, v.caminho.passo],
    ['camera', null, 4400, v.camera.passo],
    ['ceu', null, 4405, v.ceu.passo],
    ['vento', null, 4485, v.vento.passo],
    ['luz_agua', 'agua_fluidez', 4605, v.agua.fluidez],   // por dentro: fauna.ondas
    ['estilo', null, 4609, v.som.passo],                  // por dentro: fauna.bichos
  ];
  // REMENDO: quem muda o mundo precisa avisar, e a proposta não diz por onde (sistema não importa a lista).
  const chamar = <K extends 'rebase' | 'troca' | 'mudou'>(k: K, ...a: K extends 'rebase' ? [number, number] : K extends 'troca' ? [Troca] : [Mudanca]): void => {
    for (const s of SISTEMAS) { const g = s[k] as ((...x: unknown[]) => void) | string; if (typeof g === 'function') g(...a); }
  };
  return { fauna, SISTEMAS, QUADRO, chamar };
}
/** O corpo é dono de `alvos`; os reativos vêm da fauna, em ordem de vaga. */
export type AlvosDoCorpo = readonly Alvo[];
