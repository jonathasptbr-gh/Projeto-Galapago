// Atenção: no CDP, touchEnd com lista SOLTA os dedos da lista (não os que ficam).
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0' } });
const yaw = () => j.ev(() => window.__GALAPAGO__.rig.yaw * 180 / Math.PI);
const est = () => j.ev(() => ({ yaw: +(window.__GALAPAGO__.rig.yaw * 180 / Math.PI).toFixed(1), alt: +window.__GALAPAGO__.rig.height.toFixed(2), rota: window.__GALAPAGO__.corpo.emRota() }));
const T = (t, ...p) => j.toque('touch' + t, p);
console.log('A) um dedo parado na barra (x=190), o outro (x=40) arrasta 20 px');
let y = await yaw();
await T('Start', [40, 50, 1]); await T('Start', [190, 50, 2]);
const s = [];
for (let k = 1; k <= 10; k++) { await T('Move', [40 + 2 * k, 50, 1]); await j.passar(17, 17); s.push(((await yaw()) - y).toFixed(1)); }
console.log('  giro acumulado:', s.join(' '), '(esperado 0.7 … 7.0)');
y = await yaw();
await T('End', [190, 50, 2]);
for (let k = 1; k <= 10; k++) { await T('Move', [60 + 2 * k, 50, 1]); await j.passar(17, 17); }
console.log('  o parado sai, o outro arrasta mais 20 px: giro', ((await yaw()) - y).toFixed(2), '(esperado 7.0)');
await T('End', [80, 50, 1]);
console.log('B) dois dedos para o lado, 60 px, um deles na barra (y=60) e o outro no jogo (y=200)');
await j.passar(200); console.log('  antes', await est());
await T('Start', [80, 60, 1]); await T('Start', [80, 200, 2]);
for (let k = 1; k <= 12; k++) { await T('Move', [80 + 5 * k, 60, 1], [80 + 5 * k, 200, 2]); await j.passar(17, 17); }
await T('End', [140, 60, 1], [140, 200, 2]); await j.passar(50); console.log('  depois', await est(), '(guia: dois dedos em qualquer lugar = giro, sem rota)');
await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(300);
console.log('C) o dedo 1 desenha, o 2 gira, o 1 sai; com o 2 ainda na tela, desenha de novo');
await T('Start', [80, 380, 1]);
for (let k = 1; k <= 6; k++) { await T('Move', [80 + 8 * k, 380, 1]); await j.passar(17, 17); }
await T('Start', [200, 200, 2]); await T('Move', [204, 200, 2]); console.log('  desenhando e girando', await est());
await T('End', [128, 380, 1]); await j.passar(100);
await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(100);
for (let v = 1; v <= 3; v++) {
  await T('Start', [80, 380, 3]);
  for (let k = 1; k <= 8; k++) { await T('Move', [80 + 10 * k, 380, 3]); await j.passar(17, 17); }
  await T('End', [160, 380, 3]); await j.passar(50);
  console.log(`  traço novo nº ${v}: rota=${(await est()).rota} (esperado true)`);
}
await T('End', [204, 200, 2]); await j.passar(50);
await T('Start', [80, 380, 4]);
for (let k = 1; k <= 8; k++) { await T('Move', [80 + 10 * k, 380, 4]); await j.passar(17, 17); }
await T('End', [160, 380, 4]); console.log('  controle, sem o dedo do giro: rota=' + (await est()).rota);
console.log(j.erros); await j.fechar(); process.exit(0);
