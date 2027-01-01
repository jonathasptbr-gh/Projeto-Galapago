/** O TOMBO na tela (`sim/golpeado`): quanto o bicho que levou um golpe rola de lado e sobe do chão, igual para todos. */
import type { Golpeado } from './sim/golpeado';

/** Deitado ele rola isto (rad) em volta do pé, e a meia-largura dele (m) fica acima do chão; zonzo, se sacode. */
const DEITA = 1.35, MEIA_LARGURA = 0.05, SACODE = 0.16, SACODE_RAD_S = 11;

export const rolaNoTombo = (g: Golpeado | null, t: number): number => (g ? g.tomba * (DEITA + (g.fase === 'zonzo' ? SACODE * Math.sin(t * SACODE_RAD_S) : 0)) : 0);
export const sobeNoTombo = (g: Golpeado | null): number => (g ? g.alto + g.tomba * MEIA_LARGURA : 0);
