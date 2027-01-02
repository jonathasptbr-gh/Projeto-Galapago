/**
 * O QUE ESTÁ SOLTO NA TERRA (LC5b): quem passa, o sopro do pulo e do bote e a rajada movem o cascalho, a pedra pequena e o
 * graveto (`sim/terra_solta_mov`). As peças moram no lote da grama de cada chunk, e a vista da grama as guarda e desenha.
 */
import { AGUA_RASA } from '../sim/lotes_vivos';
import { criarCraterasMemo, fundoDeCratera } from '../sim/mapa/edicao_relevo';
import { terraNua } from '../sim/mapa/terra_nua';
import { smoothstep } from '../sim/rng';
import type { Estalo, MundoDaTerra, QuemPisa } from '../sim/terra_solta_mov';
import type { VentoDoQuadro } from '../sim/vento_visivel';
import type { FaceDaTerraSolta, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** Quanto a terra encharcada segura a peça, e a neve (0..1) em que ela para de se mexer. */
const ENCHARCADA = 0.6;
const SOB_NEVE: readonly [number, number] = [0.05, 0.25];
const NENHUM: readonly Estalo[] = [];

export function criarTerraSolta(jogo: Pick<Jogo, 'camera' | 'cena' | 'chao' | 'janela' | 'mudancas'>) {
  /** Quem pisa: o corpo que se controla, qualquer que seja, com o porte e as patas dele. A microfauna é leve demais. */
  const ela: { -readonly [K in keyof QuemPisa]: QuemPisa[K] } = { id: 0, x: 0, z: 0, noChao: false }, quem: readonly QuemPisa[] = [ela];
  // O leito, não a lâmina: a pedra que cai na água afunda.
  const craterasDe = criarCraterasMemo(), mundo: MundoDaTerra = {
    altura: (x, z) => Math.max(jogo.chao.leito(x, z), jogo.chao.lajes.topo(x, z)),
    dentro: (x, z) => jogo.chao.dentro(x, z),
    // Na terra nua, na cratera, na laje e na água funda não há capim que segure o galho.
    capim: (x, z) => (fundoDeCratera(craterasDe(jogo.mudancas.edicoes), x, z) || jogo.chao.fundura(x, z) > AGUA_RASA || jogo.chao.lajes.topo(x, z) > jogo.chao.leito(x, z) ? 0 : 1 - terraNua(x, z, jogo.janela.mapa.semente)),
  };
  let estalos = NENHUM;

  return {
    // As peças ficam em metros de mundo, no lote do chunk, que entra e sai com ele; quem aparece longe recomeça o rastro.
    mudou: { janela: 'não o afeta', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso' },
    passo({ dt }: Quadro, { corpo, pousos }: VistaDela, ar: VentoDoQuadro): void {
      const { terraSolta } = jogo.cena.grama, { x, z } = jogo.chao.cena(corpo.pos), s = jogo.janela.superficie.amostrar(x, z);
      ela.x = x;
      ela.z = z;
      ela.noChao = !corpo.foraDoChao() && jogo.chao.apoioAlto(x, z) === null && jogo.chao.fundura(x, z) <= AGUA_RASA;
      ela.porte = corpo.porte;
      ela.patas = pousos;
      terraSolta.verDe(jogo.camera.rig.height);
      terraSolta.mover(dt, quem, (1 - ENCHARCADA * s.umidade) * (1 - smoothstep(SOB_NEVE[0], SOB_NEVE[1], s.neve)), ar, mundo);
      estalos = terraSolta.soltas.estalos;
    },
    estalos: () => estalos,
  } satisfies Sistema & FaceDaTerraSolta & Record<string, unknown>;
}
