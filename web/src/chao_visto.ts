/** O CHÃO COMO SE VÊ num ponto: o que há nele e o capim de agora, para `cor_do_chao` dizer a cor. Lê na hora quem pinta alguma coisa da cor dele. */
import type * as THREE from 'three';
import SUPERFICIE from '../../dados/superficie.json';
import { folhasDoChaoAgora } from './folhas_chao_view';
import { lamaNoPonto } from './pegadas_lama';
import { misturarRgb, type Rgb } from './sim/cor';
import type { CapimDeAgora, LugarDoChao } from './sim/cor_do_chao';
import { CHAO_DO_JOGO, estiloCampo, estiloQuente } from './sim/grama_estilo';
import { praiaNoPonto } from './sim/mapa/estatico_janela';
import { pisoDaMata } from './sim/mapa/mata_zonas';
import { terraNua } from './sim/mapa/terra_nua';
import { misturaDeEstacao } from './sim/tempo';
import type { Jogo } from './sistemas/tipos';

const TINTA = SUPERFICIE.visual.tinta;

export function criarChaoVisto(jogo: Pick<Jogo, 'chao' | 'janela' | 'cena' | 'corte' | 'fogo' | 'tempo'>) {
  /** Reescrito a cada ponto. */
  const lugar: LugarDoChao = { capim: false, quente: 0, campina: 0, terra: 0, rocha: 0, mata: 0, campo: 0, nua: 0, laje: false, umidade: 0, lama: 0, areia: 0, folhas: 0, podre: 0, queimado: 0, neve: 0, agua: false };

  function ler(x: number, z: number): LugarDoChao | null {
    const m = jogo.chao.materia(x, z);
    if (!m) return null;
    const { mapa, superficie } = jogo.janela, { grama } = jogo.cena, s = superficie.amostrar(x, z), nua = terraNua(x, z, mapa.semente), piso = pisoDaMata(x, z, mapa.semente);
    return Object.assign(lugar, {
      capim: grama.coberto(x, z) && nua < 0.5 && !jogo.corte.rocado(x, z), quente: grama.quenteEm(x, z) ?? estiloQuente(x, z, CHAO_DO_JOGO), campina: estiloCampo(x, z),
      terra: m.terra, rocha: m.rocha, mata: m.mata, campo: m.campo, nua, laje: jogo.chao.lajes.topo(x, z) > m.y, umidade: m.umidade,
      lama: lamaNoPonto(superficie, jogo.cena.conteudoAtual?.chunks, x, z, mapa), areia: praiaNoPonto(x, z, mapa.semente),
      folhas: Math.max(piso === 'folhas' ? 1 : 0, s.serapilheira * m.copa), podre: folhasDoChaoAgora().podre,
      queimado: 1 - jogo.fogo.miuda(x, z), neve: m.neve, agua: m.agua,
    });
  }
  function capimDeAgora(): CapimDeAgora {
    const u = jogo.cena.grama.uniforms, n = (k: string): number => u[k].value as number;
    const cor = (k: string): Rgb => (u[k].value as THREE.Color | THREE.Vector3).toArray() as Rgb;
    const { de, para, t } = misturaDeEstacao(jogo.tempo.estado().posicaoEstacao, TINTA.estacoes.length);
    return {
      a: cor('uGramaA'), b: cor('uGramaB'), variacao: n('uGramaVariacao'), matiz: n('uGramaMatiz'), baseTom: n('uGramaBaseTom'), baseCor: cor('uGramaBaseCor'), pontaTom: n('uGramaPontaTom'),
      molhado: n('uGramaMolhado'), fria: cor('uChaoFrio'), morna: cor('uChaoQuente'), mancha: n('uChaoMancha'),
      tinta: misturarRgb([1, 1, 1], misturarRgb(TINTA.estacoes[de] as Rgb, TINTA.estacoes[para] as Rgb, t), TINTA.forca),
    };
  }

  return { ler, capimDeAgora };
}
