// R30: que bichos há em volta e o volume do canto, grilos e coaxos, por hora e estação, em vários lugares secos; e a variação no tempo.
import { abrirSom } from './apoio.mjs';
const j = await abrirSom({ semente: Number(process.argv[2] ?? 42) });
await j.clicar('climaForcado');
const P = await j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, W = g.agua.largura, H = g.agua.altura, l = []; for (let k = 0; k < 400 && l.length < 5; k++) { const x = o.x + 28 + (k * 37.7) % (W - 56), z = o.y + 28 + (k * 61.3) % (H - 56); if (!(g.profundidadeAgua(x, z) > 0)) l.push([+x.toFixed(1), +z.toFixed(1)]); } return l; });
const bichos = () => j.ev(() => { const m = {}; const e = window.__GALAPAGO__.registro().estado?.microfauna; return e ?? m; });
console.log('estado da microfauna:', JSON.stringify(await bichos()).slice(0, 400));
for (const [nome, h] of [['verão 12h', { estacao: 1, diaDaEstacao: 14, hora: 12 }], ['verão 23h', { estacao: 1, diaDaEstacao: 14, hora: 23 }], ['inverno 12h', { estacao: 3, diaDaEstacao: 14, hora: 12 }], ['inverno 23h', { estacao: 3, diaDaEstacao: 14, hora: 23 }]]) {
  await j.hora(h); const L = [];
  for (const [x, z] of P) { await j.ir(x, z); await j.passar(12000, 60); const s = []; const c0 = await j.ev(() => window.__som.coaxos); for (let k = 0; k < 4; k++) { await j.passar(5000, 60); const v = await j.vol(); s.push(`${v.aves}/${v.grilos}`); } L.push(`${s.join(' ')} coaxos20s=${await j.ev(() => window.__som.coaxos) - c0}`); }
  console.log(nome, 'aves/grilos a cada 5 s em cada lugar:\n  ' + L.join('\n  '));
}
console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
