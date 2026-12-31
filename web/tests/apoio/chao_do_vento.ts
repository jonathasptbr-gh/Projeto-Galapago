import type { AmostraChao } from '../../src/sim/vento_visivel';

/** Um ponto de chão para o que o vento leva: nada nele, a não ser o que se pede. */
export const chaoDoVento = (o: Partial<AmostraChao>): AmostraChao => ({ agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, copa: 0, grama: false, ...o });
/** O gramado seco. */
export const GRAMADO: Readonly<AmostraChao> = chaoDoVento({ campo: 1, grama: true });
