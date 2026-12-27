export const LIG = { 'galapago-sobrevivencia': '1' };
export const clicar = (j, id) => j.ev((i) => document.getElementById(i).click(), id);
export const est = (j) => j.ev(() => {
  const g = window.__GALAPAGO__, r = JSON.parse(g.registro()), c = g.corpo, o = g.origem;
  return { s: r.sobrevivencia ?? r.jogo?.sobrevivencia, p: r.perigo ?? r.jogo?.perigo, pos: [+(o.x + c.pos.x / g.mundo.celulaPx).toFixed(2), +(o.y + c.pos.y / g.mundo.celulaPx).toFixed(2)], est: c.estado, rota: c.emRota(), des: c.emDeslocamento(), t: g.tempo.segundos, h: g.tempo.estado().hora, origem: [o.x, o.y] };
});
import { abrir as abrirJogo } from '../jogo.mjs';
import { servir } from './servidor.mjs';
export const abrir = async (o = {}) => abrirJogo({ ...o, base: await servir() });
