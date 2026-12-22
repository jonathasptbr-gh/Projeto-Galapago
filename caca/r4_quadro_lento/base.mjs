import { abrir, medir, fases, piores } from './apoio.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42) });
let q = await medir(j, 'aquecendo', 3000); await fases(j); piores(q, 3);
await j.ev(() => { window.__med.pilhas = true; });
q = await medir(j, 'parada', 5000); await fases(j); piores(q);
console.log(await j.ev(() => [...window.__med.origem].map(([k, n]) => [k, n, +k.split(' ')[1] * n]).sort((a, b) => b[2] - a[2]).slice(0, 12)));
await j.ev(() => window.__GALAPAGO__.corpo.definirCaminho ? 1 : 0);
// anda em linha reta por teclado (Shift = corre)
await j.page.keyboard.down('Shift'); await j.page.keyboard.down('w');
for (let k = 0; k < 4; k++) { q = await medir(j, 'correndo ' + k, 5000); await fases(j); piores(q, 5); }
console.log(j.erros, await j.ev(() => window.__GALAPAGO__.corpo.pos));
await j.fechar(); process.exit(0);
