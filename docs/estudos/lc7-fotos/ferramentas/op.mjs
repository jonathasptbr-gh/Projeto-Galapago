import { abrir, foto } from './base.mjs'; import { OPCOES, FASES, LUG } from './opcoes.mjs';
const [, , lugar, w = '480', h = '480', quais = 'hoje,A,B,C', fases = 'cheia,meia,nova', pre = 'op', dsf = '1', altura = ''] = process.argv; const [x, z] = LUG[lugar];
const { p, b, erros } = await abrir({ x, z, w: +w, h: +h, dsf: +dsf });
await p.evaluate(({ x, z }) => { const G = __GALAPAGO__, L = G.lc7; L.por(x, z); G.clima.forcar('limpo'); hora(12, 11); andarCego(40, 60); window.por = () => { L.por(x, z); G.corpo.rota = []; const r = G.world.wolf.root.position; G.rig.focusOn(r.x, r.y + .55, r.z); }; por(); andarCego(3); por(); }, { x, z });
for (const f of fases.split(',')) for (const o of quais.split(',')) {
  const [d, hh] = FASES[f];
  await p.evaluate(({ d, hh, op, dia }) => { const L = __GALAPAGO__.lc7; L.LC7.opcao = op; L.LC7.corrigir = !!op; hora(d, hh); const C = L.cena.sim.seres; if (!dia) for (const [k, v] of C) if (v.esp !== 'vagalume') C.delete(k); por(); andarCego(6, 60); por(); andar(1, 1); por(); andar(1, 1); }, { d, hh, op: OPCOES[o], dia: f === 'dia' });
  await foto(p, `${pre}_${lugar}_${f}_${o}`);
}
console.log(erros.slice(0, 3)); await b.close(); process.exit(0);
