export { abrir, est, save, traco, tap, dorme } from '../cetico_vida/ap.mjs';
export const instalar = (j) => j.ev(() => {
  const g = window.__GALAPAGO__;
  window.S = () => { const r = JSON.parse(g.registro()); return r.sobrevivencia ?? r.jogo.sobrevivencia; };
  window.P = () => { const px = g.mundo.celulaPx; return [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px]; };
  window.aviso = () => { const a = document.getElementById('avisoNec'); return a.hidden ? '' : a.textContent; };
  window.tela = (x, z, dy = 0.2) => { const v = g.world.wolf.root.position.clone(); v.x = x; v.z = z; v.y += dy; v.project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; };
});
export const tocar = async (j, p) => { await j.toque('touchStart', [[p[0], p[1], 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(500); };
