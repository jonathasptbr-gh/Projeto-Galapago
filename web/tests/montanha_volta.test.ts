import { provarVolta } from './apoio/volta_montanha';

/**
 * MA4: o chão com as formações e as pedras no lugar. A semente padrão passa pela mesma grade em `montanha_forma`, e as
 * outras, em `montanha_volta_2`: a grade custa ~40 s por semente no CI, e um arquivo não se divide entre os jobs.
 */
// Prenderam enquanto a regra era escrita: uma pela parede, duas por um canto de chão entre a pedra e a queda; a 6 e a
// 1234, por um patamar grande cercado de parede, que hoje a regra do pulo recusa.
provarVolta([20261130, 1234, 21, 6, 99]);
