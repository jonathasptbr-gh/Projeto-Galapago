import terrenosJson from '../../../dados/terrenos.json';
import { mundoDaJanela } from '../../src/mundo_chunks';
import { colisoresDe, colisoresLocais } from '../../src/sim/contato';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import type { EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { alturaEm } from '../../src/sim/niveis';
import type { ChaoDaJanela } from '../../src/sim/saida_a_pe';
import { floraDoJogo } from './flora';

const resumo = resumoDaFlora(floraDoJogo());

/** A janela em volta do ponto como o Worker a entrega ao jogo, com pedras, troncos, árvores e moitas no lugar. */
export const chaoEmVolta = (x: number, z: number, semente: number, edicoes: readonly EdicaoRelevo[] = []): ChaoDaJanela =>
  janelaPronta(Math.round((x - 40) / 16) * 16, Math.round((z - 40) / 16) * 16, semente, edicoes).chao;

/** A do canto (ox, oz), com o que o Worker entregou. */
export function janelaPronta(ox: number, oz: number, semente: number, edicoes: readonly EdicaoRelevo[] = []): { chao: ChaoDaJanela; dados: ReturnType<typeof prepararJanela> } {
  const d = prepararJanela(ox, oz, semente, undefined, edicoes, resumo, { semGrama: true });
  const mundo = mundoDaJanela(d.mapa, terrenosJson as never, d.vegetacao);
  colisoresDe(mundo).definir('flora', colisoresLocais(d.floras!.flatMap((f) => f.colisores ?? []), { x: ox, y: oz }, mundo.celulaPx));
  const chao: ChaoDaJanela = {
    mundo, animal: 'lobo', plantas: d.floras!.flatMap((f) => f.abrigos ?? []),
    agua: (a, b) => { const f = aguaFixaEm(a, b, semente); return f ? Math.max(0, f.nivel - alturaEm(d.mapa.relevo!, a, b)) : 0; },
  };
  return { chao, dados: d };
}
