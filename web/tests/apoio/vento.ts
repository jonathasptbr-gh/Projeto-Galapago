import { fasesNoTempo } from '../../src/sim/vento_forte';

/** As ondas do vento forte com a referência parada na origem, `tempo` s depois do zero (`EntradasCampo.ondas`). */
export const ondasParadas = (tempo = 0): { ref: { x: number; y: number }; fases: number[] } => ({ ref: { x: 0, y: 0 }, fases: fasesNoTempo(tempo) });
