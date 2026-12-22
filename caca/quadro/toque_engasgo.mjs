// QUADRO-4: toque de 60 ms sobre a criatura; com a thread presa (engasgo) no meio do toque, o jogo mede o tempo
// em que TRATOU os eventos (performance.now), não o em que o dedo desceu e subiu (e.timeStamp), e o toque se perde ou vira segurar.
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, relogio: false, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-cratera': '1' } });
await j.page.waitForTimeout(1500);
await j.ev(() => {
  window.__ev = [];
  const c = document.getElementById('game');
  for (const t of ['pointerdown', 'pointerup']) c.addEventListener(t, (e) => window.__ev.push([t, e.timeStamp, performance.now()]), true);
});
const alvo = () => j.ev(() => { const g = window.__GALAPAGO__; const w = g.world.wolf.root.position.clone().project(g.rig.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight - 3]; });
const custo = () => j.ev(() => JSON.parse(window.__GALAPAGO__.registro()).sobrevivencia.sono);
for (const bloqueio of [0, 0, 0, 350, 350, 350, 600, 600, 600]) {
  await j.ev(() => { window.__ev.length = 0; window.__GALAPAGO__.corpo.cancelarRota(); });
  await j.page.waitForTimeout(500);
  const [x, y] = await alvo(); const antes = await j.ev(() => document.getElementById('avisoNec')?.textContent + '|' + window.__GALAPAGO__.edicoesRelevo.length);
  await j.ev(() => { document.getElementById('avisoNec').textContent = '-'; });
  await j.toque('touchStart', [[x, y, 1]]);
  if (bloqueio) { j.ev((ms) => { const t = performance.now(); while (performance.now() - t < ms); }, bloqueio); }
  await new Promise((r) => setTimeout(r, 60));
  await j.toque('touchEnd', []);
  await j.page.waitForTimeout(700);
  const r = await j.ev(() => ({ ev: window.__ev, aviso: document.getElementById('avisoNec').textContent, selos: window.__GALAPAGO__.edicoesRelevo.length }));
  const e = r.ev; console.log(`engasgo ${bloqueio} ms: toque real ${(e[1]?.[1] - e[0]?.[1]).toFixed(0)} ms, medido pelo jogo ${(e[1]?.[2] - e[0]?.[2]).toFixed(0)} ms → aviso "${r.aviso}" crateras ${r.selos} (antes ${antes})`);
}
console.log('ESPERADO: aviso (DEITOU/ACORDOU/SEM SONO) nos nove. "-" = toque perdido.');
console.log(j.erros); await j.fechar(); process.exit(0);
