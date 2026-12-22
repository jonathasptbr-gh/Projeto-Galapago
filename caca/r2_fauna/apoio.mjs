// Apoio da caça r2_fauna: abre o jogo e captura os Maps da microfauna e do cenário vivo e os caçadores (sem editar src).
import { abrir } from '../jogo.mjs';
import { servir } from './servidor.mjs';
export async function jogo(o = {}) {
  const j = await abrir({ pref: { 'galapago-sobrevivencia': '1', ...(o.pref ?? {}) }, ...o, base: await servir() });
  await j.ev(() => {
    const V = Map.prototype.values, S = Map.prototype.set;
    window.F = { bichos: null, seres: null, c: {} };
    Map.prototype.values = function () {
      if (this.size && (!F.bichos || !F.seres)) { const a = V.call(this).next().value; if (a && typeof a === 'object') { if ('refX' in a && 'casaX' in a) F.bichos = this; else if ('trX' in a) F.seres = this; } }
      return V.call(this);
    };
    Map.prototype.set = function (k, v) {
      if ((k === 'carnivoro' || k === 'herbivoro') && (v === null || typeof v === 'function')) { const f = v; v = (c) => { F.c[k] = c; f?.(c); }; }
      return S.call(this, k, v);
    };
    F.pos = () => { const g = window.__GALAPAGO__; return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 }; };
    F.ir = (x, z) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; };
    F.tela = (x, y, z) => { const c = window.__GALAPAGO__.rig.camera; c.updateMatrixWorld(); const v = c.position.clone().set(x, y, z).project(c); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z <= 1; };
    F.clic = (id) => document.getElementById(id).click();
  });
  return j;
}
