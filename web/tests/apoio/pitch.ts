import { type AlturasSeparadas, type OpcoesSemOclusao, pitchSemOclusaoSeparado } from '../../src/sim/camera3d';

/** O raio sobre um chão sem água à parte: a altura já é a que se vê. */
export const soChao = (chao: (x: number, z: number) => number): AlturasSeparadas => ({ chao, nivel: () => null, teto: () => -Infinity });

export const pitchSemOclusao = (chao: (x: number, z: number) => number, foco: { x: number; y: number; z: number }, yaw: number, pitch: number, opcoes?: OpcoesSemOclusao): number =>
  pitchSemOclusaoSeparado(soChao(chao), foco, yaw, pitch, opcoes);
