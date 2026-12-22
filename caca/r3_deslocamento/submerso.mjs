// Pedras/troncos no fundo da água funda: ela nada por cima (pé a lâmina - 0,45); topo do obstáculo abaixo do pé não deveria barrar nem fazê-la pular.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480, query: process.argv[3] ?? '' });
await j.passar(300);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, m = g.mundo, ag = g.agua; const vistos = new Set(); const orig = c._raioContato; c._raioContato = function (mm, k, l) { vistos.add(k); return orig.call(c, mm, k, l); };
  c._mundoDoPasso(m); for (let y = 2; y < m.alturaGrade - 2; y++) for (let x = 2; x < m.largura - 2; x++) c._cortarContato(m, { x: x * 32, y: y * 32 }, { x: x * 32 + 32, y: y * 32 + 32 }); delete c._raioContato;
  const res = { chaves: Object.keys(g).join(' '), agK: ag && Object.keys(ag).join(' '), molhada: 0, funda: 0, col: vistos.size, naAgua: [] };
  if (!ag) return res; const W = ag.largura; for (let i = 0; i < ag.agua.length; i++) { if (ag.agua[i] > .05) res.molhada++; if (ag.agua[i] > .45) res.funda++; }
  for (const k of vistos) { const x = Math.floor((k.a.x + k.b.x) / 64), y = Math.floor((k.a.y + k.b.y) / 64), d = ag.agua[y * W + x]; if (d > .05) res.naAgua.push([k.tipo, +k.altura.toFixed(2), 'prof', +d.toFixed(2), 'ponte', !!k.ponte, 'w', +(g.origem.x + k.a.x / 32).toFixed(1), +(g.origem.y + k.a.y / 32).toFixed(1)].join(' ')); }
  return res; });
console.log(r.chaves); console.log(r.agK); console.log('molhada', r.molhada, 'funda', r.funda, 'colisores', r.col); console.log(r.naAgua.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
