import { abrir as a } from '../jogo.mjs'; import { servir } from './servidor.mjs';
export const abrir = async (o = {}) => a({ ...o, base: await servir() });
