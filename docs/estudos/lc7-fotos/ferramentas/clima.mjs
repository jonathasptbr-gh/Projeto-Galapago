import { abrir, foto } from './base.mjs'; import { OPCOES, LUG } from './opcoes.mjs';
// lugar, clima, estação
const CASOS = { chuva: ['margem', 'chuva', 0], neblina: ['mata', 'neblina', 3], neve: ['campo', 'neve', 3], ventania: ['campo', 'ventania', 2] };
const [, , caso, vs = 'hoje,B', dsf = '1'] = process.argv; const [lugar, clima, est] = CASOS[caso]; const [x, z] = LUG[lugar];
const { p, b, erros } = await abrir({ x, z, dsf: +dsf });
await p.evaluate(({ x, z, clima, est }) => { const G = __GALAPAGO__, L = G.lc7; L.por(x, z); G.clima.forcar(clima); hora(14, 23, est); window.por = () => { L.por(x, z); G.corpo.rota = []; const r = G.world.wolf.root.position; G.rig.focusOn(r.x, r.y + .55, r.z); }; por(); andarCego(120, 60); por(); }, { x, z, clima, est });
for (const [f, d, hh] of [['cheia', 14, 23], ['nova', 27, 23]]) for (const o of vs.split(',')) {
  await p.evaluate(({ d, hh, op, est, clima }) => { const G = __GALAPAGO__, L = G.lc7; L.LC7.opcao = op; L.LC7.corrigir = !!op; hora(d, hh, est); G.clima.forcar(clima); por(); andarCego(10, 60); por(); andar(2, 16); por(); andar(1, 1); }, { d, hh, op: OPCOES[o], est, clima });
  await foto(p, `cli_${caso}_${f}_${o}`);
}
console.log(erros.slice(0, 3)); await b.close(); process.exit(0);
