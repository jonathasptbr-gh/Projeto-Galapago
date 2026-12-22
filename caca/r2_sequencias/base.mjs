import { abrir as ab } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
export const abrir = async (o = {}) => { const j = await ab({ ...o, base: await servir() });
  if (o.semRender !== false) await j.ev(() => { const p = __GALAPAGO__.pipeline; p.compilarFaltantes = () => 0; p.render = (s, c) => { c.updateMatrixWorld(); }; });
  j.toca = (t, p) => Promise.race([j.toque(t, p), new Promise((_, r) => setTimeout(() => r(new Error('cdp parado')), 8000))]);
  // passa n quadros e devolve uma amostra por quadro
  j.amostrar = (ms, dt = 1000 / 60) => j.ev(async ([ms, dt]) => { const g = window.__GALAPAGO__, out = []; let k = 0;
    for (let s = 0; s < ms; s += dt) { window.__caca.quadro(dt); const c = g.corpo; out.push([g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32, Math.atan2(c.olhar.y, c.olhar.x), +c.emRota(), c.rotaT, c.totalRota, +c._sprint, c.z]); if (++k % 8 === 0) await new Promise((r) => setTimeout(r)); }
    return out; }, [ms, dt]);
  return j; };
