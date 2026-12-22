// tempo real, outra semente, tela deitada; controle com 2 dedos
import { abrir } from '../jogo.mjs'; import { espera, tocar } from './apoio.mjs';
const j = await abrir({ base: process.env.BASE, semente: 777, largura: 480, altura: 260, relogio: false });
const tela = () => j.ev(() => { const l = document.getElementById('loading'); return [l.className, getComputedStyle(l).opacity, l.textContent.slice(0, 80), document.elementFromPoint(240, 130)?.id, +__GALAPAGO__.tempo.segundos.toFixed(0)].join(' | '); });
const m = async (t, p) => { await j.toque(t, p); await espera(80); };
const roteiro = async (tres) => {
  const c = tres ? [[90, 200, 3]] : [];
  await m('touchStart', [[200, 150, 1]]); for (let k = 1; k <= 5; k++) await m('touchMove', [[200 + k * 9, 150 - k * 5, 1]]);
  await m('touchStart', [[245, 125, 1], [380, 180, 2]]); for (let k = 1; k <= 4; k++) await m('touchMove', [[245, 125, 1], [380 - k * 8, 180, 2]]);
  if (tres) await m('touchStart', [[245, 125, 1], [348, 180, 2], ...c]);
  // no CDP daqui o touchEnd leva o dedo que SAI: primeiro o que gira (2), depois o que desenha (1)
  await m('touchEnd', [[348, 180, 2]]); await m('touchEnd', [[245, 125, 1]]);
  await m('touchStart', [...c, [300, 100, 4]]); await m('touchMove', [...c, [310, 90, 4]]); await m('touchEnd', []);
  await espera(800);
};
await espera(500); console.log('antes ', await tela());
await roteiro(false); console.log('CONTROLE 2 dedos:', await tela(), 'erros', j.erros.length);
await roteiro(true); console.log('3 dedos: ESPERADO off|0|game; OBTIDO', await tela(), 'erros', j.erros.map((e) => e.split('\n')[0]));
await espera(4000); console.log('4 s sem dedos:', await tela()); console.log('toque no ⚙ cai em', await tocar(j, '#config', 0)); 
console.log('voltando de aba:', await j.ev(() => { document.dispatchEvent(new Event('visibilitychange')); return document.getElementById('loading').className; }));
await j.fechar(); process.exit(0);
