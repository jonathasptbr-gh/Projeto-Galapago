import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { mundoDaJanela } from '../../src/mundo_chunks';
import { colisoresDaFlora, colisoresDe, colisoresLocais } from '../../src/sim/contato';
import { Corpo } from '../../src/sim/corpo';
import { alturaJogoEm } from '../../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { pedrasDaMontanha } from '../../src/sim/mapa/pedras_montanha';
import { PREFIXO_PEDRA } from '../../src/sim/pedra_malha';
import { Rng } from '../../src/sim/rng';
import { v2 } from '../../src/sim/vec';

const PX = 32;
/** Longe assim (u) do ponto, ela já saiu de um recanto de até 1 u². */
const FORA = 2.5;

/**
 * A criatura, com as pedras no lugar, sai do recanto da célula de grade em `(x, z)` correndo ou com o bote,
 * em algum de 16 rumos? A grade só conhece passos retos e saltos em 8 rumos; esta é a prova no jogo.
 */
export function saiDoRecanto(semente: number, x: number, z: number): boolean {
  const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
  const m = mundoDaJanela(gerarJanela(ox, oz, semente), terrenosJson as never, { arvores: [], pois: [] } as never);
  const pedras = pedrasDaMontanha(ox, oz, ox + 80, oz + 80, semente, (a, b) => alturaJogoEm(a, b, semente)).filter((p) => p.barra)
    .map((p) => ({ tipo: 'rocha', malha: `${PREFIXO_PEDRA[p.forma]}_0`, x: p.x, z: p.z, giro: p.giro, escala: [p.escala, p.escala * p.alto, p.escala] }));
  colisoresDe(m).definir('flora', colisoresLocais(colisoresDaFlora(pedras as never), { x: ox, y: oz }, PX));
  const pontos = [[0.33, 0.17], [0.17, 0.33]].map(([a, b]) => v2((x + a - ox) * PX, (z + b - oz) * PX)).filter((p) => !m.falesiaEm(p));
  return pontos.length > 0 && pontos.every((de) => {
    for (const modo of ['corre', 'bote'] as const) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, c = new Corpo(acoesJson as never);
      c.rng = new Rng(3);
      c.pos = { ...de };
      c.olhar = v2(Math.cos(a), Math.sin(a));
      if (modo === 'bote') c.comandar({ acao: 'pular' }, m, []);
      else {
        c.comandar({ acao: 'mover', pontos: [v2(de.x + Math.cos(a) * 6 * PX, de.y + Math.sin(a) * 6 * PX)] }, m, []);
        c.comandar({ acao: 'segurar' }, m, []);
      }
      for (let t = 0; t < 4; t += 1 / 30) c.passo(1 / 30, m, []);
      if (!c.noAr() && Math.hypot(c.pos.x - de.x, c.pos.y - de.y) > FORA * PX) return true;
    }
    return false;
  });
}
