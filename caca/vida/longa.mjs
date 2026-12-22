// Vida longa a 60x com traços: noites, relatórios, luas, caçadores e trocas de janela; procura erro, NaN e estado preso.
import { abrir, LIG, clicar, est } from './apoio.mjs';
const T0 = Date.now();
const j = await abrir({ pref: { ...LIG, 'galapago-relogio-teste': '10' }, semente: Number(process.argv[2] ?? 42) });
await j.ev(() => { const r = document.getElementById('velocidade'); r.value = 40; r.dispatchEvent(new Event('input', { bubbles: true })); });
console.log('acelerador', await j.ev(() => document.getElementById('velocidadeValor').textContent));
let ant = '', ang = 0;
for (let n = 0; Date.now() - T0 < 95000; n++) {
  ang += 0.4;
  await j.toque('touchStart', [[120, 240, 1]]);
  for (let k = 1; k < 9; k++) { await j.toque('touchMove', [[120 + k * 9 * Math.sin(ang * .3), 240 - k * 16, 1]]); await j.passar(33, 33); }
  await j.toque('touchEnd', []); await j.passar(2500, 33);
  if (n % 3 === 2) await j.passar(3000, 50);
  const e = await est(j);
  if (e.s.sono < 0.3 * e.s.vida || e.s.fome < 0.2 || e.s.sede < 0.2) await clicar(j, 'reporNecessidades');
  const l = JSON.stringify([e.s.fase, e.s.idadeDias.toFixed(1), 'rel', e.s.relatorio, 'lua', e.s.painelLua, 'v', e.s.vida, 'morta', e.s.morta, 'orig', e.origem, 'pos', e.pos, 'h', e.h.toFixed(1), 'carn', e.p?.cacadores?.carnivoro?.estado, 'herb', e.p?.cacadores?.herbivoro?.estado, 'presa', !!e.p?.presa]);
  console.log(l);
  if (e.s.relatorio || e.s.painelLua) await j.ev(() => document.querySelector('#relatorioOpcoes button')?.click());
  if (j.erros.length) break;
}
console.log('erros', j.erros.slice(0, 4)); await j.fechar(); process.exit(0);
