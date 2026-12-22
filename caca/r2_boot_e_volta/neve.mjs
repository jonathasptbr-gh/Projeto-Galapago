import { abrir, est, curto } from './apoio.mjs';
const j = await abrir({ semente: 42 });
console.log('inicio', curto(await est(j)));
await j.ev(() => { const g = window.__GALAPAGO__; const e = g.tempo.estado(); g.tempo.segundos = (3 * 28 + 10) * 86400 + 6 * 3600; g.tempo.definirVelocidade(60); });
for (let k = 0; k < 6; k++) { await j.passar(5000, 50); console.log(curto(await est(j))); }
await j.ev(() => window.__GALAPAGO__.tempo.definirVelocidade(1));
await j.passar(200);
const a = await est(j); console.log('ANTES ', curto(a));
await j.recarregar(); await j.passar(200);
console.log('DEPOIS', curto(await est(j)));
await j.passar(60000, 50);
console.log('1 min ', curto(await est(j)));
console.log(j.erros); await j.fechar(); process.exit(0);
