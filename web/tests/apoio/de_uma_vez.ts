/** As contas do plantio que o jogo só faz em pedaços (B115), aqui inteiras, para o teste ler o resultado. */
import { deUmaVez, type AosPoucos } from '../../src/sim/aos_poucos';
import { estilizarCamadaAosPoucos, estilizarLoteAosPoucos } from '../../src/sim/grama_estilo';
import { instanciarGramaAosPoucos, prepararCamposGramaAosPoucos } from '../../src/sim/grama_lote';
import { pedrasDoChunkAosPoucos } from '../../src/sim/mapa/chao_pedras';
import { folhasDoChunkAosPoucos } from '../../src/sim/mapa/folhas_chao';
import { gramaDaRegiaoAosPoucos } from '../../src/sim/mapa/grama_chunk';
import { repartirAosPoucos } from '../../src/sim/mapa/repartir_grama';
import { pedraDoChunkAosPoucos } from '../../src/sim/mapa/malha_pedra';
import { arvoresNaAreaAosPoucos } from '../../src/sim/mapa/vegetacao';
import { semearCartoesAosPoucos, semearTufosAosPoucos } from '../../src/sim/vegetacao';

const inteira = <A extends unknown[], T>(conta: (...a: A) => AosPoucos<T>) => (...a: A): T => deUmaVez(conta(...a));

export const estilizarCamada = inteira(estilizarCamadaAosPoucos);
export const estilizarLote = inteira(estilizarLoteAosPoucos);
export const instanciarGrama = inteira(instanciarGramaAosPoucos);
export const prepararCamposGrama = inteira(prepararCamposGramaAosPoucos);
export const pedrasDoChunk = inteira(pedrasDoChunkAosPoucos);
export const folhasDoChunk = inteira(folhasDoChunkAosPoucos);
export const gramaDaRegiao = inteira(gramaDaRegiaoAosPoucos);
export const repartir = inteira(repartirAosPoucos);
export const pedraDoChunk = inteira(pedraDoChunkAosPoucos);
export const arvoresNaArea = inteira(arvoresNaAreaAosPoucos);
export const semearCartoes = inteira(semearCartoesAosPoucos);
export const semearTufos = inteira(semearTufosAosPoucos);
