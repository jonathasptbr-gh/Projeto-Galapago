/**
 * O QUE O VENTO LEVA: as folhas e o capim (`sim/ar_vento`), a poeira, as pedrinhas e os respingos (`sim/levantado`) e o anel do
 * pulo (`sim/anel_pulo`), no desenho de `ar_vento_view`. E o que salta da árvore cortada e do bicho derrubado que batem no chão (`sim/baque`). Lê o mesmo ar que a grama; não muda nada do mundo.
 */
import estiloJson from '../../../dados/estilo.json';
import particulasJson from '../../../dados/particulas.json';
import { ArVentoView, paletaLinear } from '../ar_vento_view';
import { lerEstilo } from '../estilo';
import { folhasDoChaoAgora } from '../folhas_chao_view';
import { DO_BAQUE, FOLHA, GRAMA, lugarDaPeca, type LugarDaPeca } from '../sim/ar_vento';
import { sortearBaque, sortearTombo, type Salto } from '../sim/baque';
import type { VisitaCaido } from '../sim/golpeado';
import { Rng } from '../sim/rng';
import type { EstadoTempo } from '../sim/tempo';
import type { AmostraChao, VentoDoQuadro } from '../sim/vento_visivel';
import type { FaceDoNoAr, Jogo, Quadro, Sistema } from './tipos';

export function criarNoAr(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'cena' | 'chao' | 'camera' | 'ceu' | 'flora' | 'corte' | 'fauna'>) {
  const view = new ArVentoView(jogo.palco, paletaLinear(particulasJson.folhas.cores)), { chao: manchas } = lerEstilo(estiloJson);
  const sorteio = new Rng(47);
  let simples = false;

  /** Reescrita a cada leitura. A laje da montanha é rocha, com o que ela cobre fora da conta. */
  const lido: AmostraChao = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, copa: 0, grama: false };
  function chao(x: number, z: number): AmostraChao | null {
    const m = jogo.chao.materia(x, z);
    if (!m) return null;
    const laje = jogo.chao.lajes.topo(x, z);
    if (laje > m.y) return Object.assign(lido, m, { agua: false, y: laje, terra: 0, rocha: 1, mata: 0, campo: 0, grama: false });
    return Object.assign(lido, m, { grama: jogo.cena.grama.coberto(x, z) });
  }
  const altura = (x: number, z: number): number | null => (jogo.chao.dentro(x, z) ? jogo.chao.comLaje(x, z) : null);
  const lugar = (x: number, z: number, umidade: number): LugarDaPeca => lugarDaPeca(x, z, manchas, umidade, folhasDoChaoAgora().ate, jogo.cena.grama.quenteEm(x, z));
  const peca = (x: number, z: number, sorteio: number, umidade: number) => view.soltas.pecaDoRolo(x, z, sorteio, lugar(x, z, umidade));

  /** O bicho que um golpe jogou bateu no chão. */
  const tombou: VisitaCaido = (x, z, _largura, bateu) => {
    if (!(bateu > 0)) return;
    const sai = sortearTombo(x, z, bateu, sorteio, chao, altura, simples ? 0.5 : 1);
    view.soltas.arrancarCapim(sai.capim, (px, pz) => lugar(px, pz, jogo.chao.materia(px, pz)?.umidade ?? 0));
    view.levantado.largar('gota', sai.gotas);
    view.poeira.por(sai.poeira);
  };

  return {
    // Tudo em metros de mundo, lido a cada uso; longe de onde estava, o ar recomeça sozinho.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'relê a cada uso', copas: 'relê a cada uso', lajes: 'relê a cada uso' },
    tela({ modo }): void {
      simples = modo === 'artistico';
    },
    passo({ dt }: Quadro, { posicaoEstacao }: Readonly<EstadoTempo>, vento: VentoDoQuadro, gotas: readonly Salto[]): void {
      const foco = jogo.camera.rig.focus;
      view.levantado.atualizar({ dt, foco, vento, simples }, chao);
      view.anel.atualizar({ dt, sopro: vento.sopro, peca }, chao, altura);
      view.soltas.atualizar({ dt, foco, vento, posicaoEstacao, simples, lugar, ...jogo.flora.queda() }, chao, altura);
      view.poeira.passo(dt);
      view.levantado.largar('doCorpo', gotas);
      jogo.fauna.caidos(tombou);
      for (const b of jogo.corte.baques()) {
        const sai = sortearBaque(b, sorteio, chao, altura, simples ? 0.5 : 1);
        if (b.copa) view.soltas.arrancar(sai.folhas, b.copa.folhagem, posicaoEstacao);
        view.levantado.largar('graveto', sai.gravetos);
        view.levantado.largar('gota', sai.gotas);
        view.poeira.por(sai.poeira);
      }
    },
    desenho(): void {
      const { w, h, dpr } = jogo.pipeline.getSize(), { ceu } = jogo;
      view.atualizar(jogo.camera.rig.focus, w, h, dpr, ceu.luzCena, { grama: jogo.cena.grama.uniforms, luz: ceu.luzNoChao });
    },
    quantos: () => ({ ...view.levantado.quantos, aneis: view.anel.vivos, pecasDoAnel: view.anel.pecas, folhas: view.soltas.quantas(FOLHA), capim: view.soltas.quantas(GRAMA), folhasDoBaque: view.soltas.quantas(DO_BAQUE), poeiraDoBaque: view.poeira.quantos }),
  } satisfies Sistema & FaceDoNoAr & Record<string, unknown>;
}
