// Sono zerado (apagada, quieta) e o jogador ARRASTA o dedo para tentar andar: ela devia ficar deitada/parada.
import { abrir, LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
await j.passar(500);
await clicar(j, 'zerarTrecho'); await clicar(j, 'zerarTrecho'); await clicar(j, 'zerarTrecho'); // fome, sede, sono
await clicar(j, 'reporNecessidades'); await j.ev(() => { while (!/SONO/.test(document.getElementById('zerarTrecho').textContent)) document.getElementById('zerarTrecho').click(); });
await clicar(j, 'reporNecessidades'); await clicar(j, 'zerarTrecho'); // só o sono
await j.passar(25000, 33); // o prazo do abrigo passa
let e = await est(j); console.log('apagada', e.s.apagada, 'abrigo', e.s.abrigo, 'sono', e.s.sono, 'rota', e.rota);
const amostra = () => j.ev(async () => {
  const g = window.__GALAPAGO__, w = g.world.wolf, c = window.__caca;
  const pe = w.root.getObjectByName('FFL'); const p0 = { ...g.corpo.pos }; let pata = 0, ant = null, des = 0;
  for (let k = 0; k < 60; k++) {
    c.quadro(1000 / 60);
    w.root.updateMatrixWorld(true); const m = pe.matrixWorld.elements, a = [m[12] - w.root.position.x, m[13] - w.root.position.y, m[14] - w.root.position.z];
    if (ant) pata += Math.hypot(a[0] - ant[0], a[1] - ant[1], a[2] - ant[2]); ant = a;
    if (g.corpo.emDeslocamento()) des++;
  }
  return { corpo_m: +(Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / g.mundo.celulaPx).toFixed(3), pata_m: +pata.toFixed(2), quadros_em_deslocamento: des, foco: g.rig.focus ? [g.rig.focus.x.toFixed(2), g.rig.focus.z.toFixed(2)] : null };
});
console.log('sem dedo, 1 s:', await amostra());
await j.toque('touchStart', [[120, 260, 1]]);
for (let k = 1; k < 12; k++) { await j.toque('touchMove', [[120 + k * 7, 260 - k * 14, 1]]); await j.passar(33); }
console.log('dedo arrastado e na tela, 1 s:', await amostra());
console.log('mais 1 s:', await amostra(), 'aviso', await j.ev(() => document.getElementById('avisoNec').textContent));
await j.toque('touchEnd', []); await j.passar(200);
e = await est(j); console.log('solto:', await amostra(), 'apagada', e.s.apagada, 'rota', e.rota);
console.log(j.erros); await j.fechar(); process.exit(0);
