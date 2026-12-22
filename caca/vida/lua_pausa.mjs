// A troca de lua chega CORRENDO: o painel pausa o jogo; o corpo para, e o modelo?
import { abrir, LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
await j.passar(500);
await j.toque('touchStart', [[120, 260, 1]]);
for (let k = 1; k < 14; k++) { await j.toque('touchMove', [[120 + k * 7, 260 - k * 14, 1]]); await j.passar(33); }
await j.toque('touchEnd', []); await j.passar(600);
const amostra = () => j.ev(async () => {
  const g = window.__GALAPAGO__, w = g.world.wolf, c = window.__caca;
  const pe = w.root.getObjectByName('FFL'); const p0 = { ...g.corpo.pos }; let pata = 0, ant = null;
  for (let k = 0; k < 60; k++) {
    c.quadro(1000 / 60);
    w.root.updateMatrixWorld(true); const m = pe.matrixWorld.elements, a = [m[12] - w.root.position.x, m[13] - w.root.position.y, m[14] - w.root.position.z];
    if (ant) pata += Math.hypot(a[0] - ant[0], a[1] - ant[1], a[2] - ant[2]); ant = a;
  }
  return { corpo_m: +(Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / g.mundo.celulaPx).toFixed(3), pata_m: +pata.toFixed(2), rota: g.corpo.emRota() };
});
console.log('correndo:', await amostra());
await clicar(j, 'pularLua');
let e = await est(j); console.log('painel lua', e.s.painelLua, e.s.mudancas, await j.ev(() => document.getElementById('relatorio').hidden));
await j.passar(1000);
console.log('pausado:', await amostra()); console.log('pausado 2:', await amostra());
// recarrega com o painel aberto
await j.recarregar(); e = await est(j);
console.log('recarga: painel', e.s.painelLua, 'mudancas', e.s.mudancas, 'relatorio escondido', await j.ev(() => document.getElementById('relatorio').hidden), 'fase', e.s.fase, 'escala', e.s.escala);
console.log(j.erros); await j.fechar(); process.exit(0);
