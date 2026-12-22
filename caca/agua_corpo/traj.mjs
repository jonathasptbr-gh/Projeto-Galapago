import { abrir } from './abrir.mjs';
const casos = JSON.parse(process.argv[3]); const sem = Number(process.argv[2]); const D=Number(process.argv[4]??15);
const j = await abrir({ semente: sem }); await j.passar(300);
for (const cs of casos) { const r = await j.ev(([cs,D]) => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32, o = g.origem; c.passo(1/60,m,[]);
  const p = { x: (cs.p[0] - o.x) * PX, y: (cs.p[1] - o.y) * PX }, a = cs.ang;
  const viz = g.cenaJanela.colisoresCorpo().filter((k) => Math.hypot(k.ax - cs.fim[0], k.az - cs.fim[1]) < 6 ).map((k) => { const ex=k.bx-k.ax,ez=k.bz-k.az,l=ex*ex+ez*ez,t=l<1e-9?0:Math.max(0,Math.min(1,((cs.fim[0]-k.ax)*ex+(cs.fim[1]-k.az)*ez)/l));return { d:Math.hypot(cs.fim[0]-k.ax-ex*t,cs.fim[1]-k.az-ez*t)-k.raio, s:`${k.tipo}${k.ponte?'P':''} (${k.ax.toFixed(1)},${k.az.toFixed(1)})-(${k.bx.toFixed(1)},${k.bz.toFixed(1)}) r${k.raio.toFixed(2)} h${k.altura.toFixed(2)}`};}).filter(k=>k.d<2.5).map(k=>k.s);
  const arv = m.objetos.filter((q) => q.tipo === 'arvore' && Math.hypot(q.celula[0] + .5 + o.x - cs.fim[0], q.celula[1] + .5 + o.y - cs.fim[1]) < 2.5).map((q) => [q.celula[0] + o.x + .5, q.celula[1] + o.y + .5].join());
  c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.energia = 1; c.pos = { ...p }; c.olhar = { x: Math.cos(a), y: Math.sin(a) };
  const pts = []; for (let i = 0; i <= 32; i++) pts.push({ x: p.x + Math.cos(a) * i * 8, y: p.y + Math.sin(a) * i * 8 });
  c.comandar({ acao: 'mover', pontos: pts }, m, []); const tr = [];
  for (let k = 0; k < 60 * 25 && c.emRota(); k++) { c.passo(1 / 60, m, []); if (k % D === 0) tr.push([(c.pos.x / PX + o.x).toFixed(2), (c.pos.y / PX + o.y).toFixed(2),(c.rotaT/PX).toFixed(1),c._desvios, m.alturaEm(c.pos).toFixed(2),m.inclinacaoNo(c.pos).toFixed(0)].join(',')); }
  return { viz, arv, tr, rota:c.rota.map(q=>[(q.x/PX+o.x).toFixed(1),(q.y/PX+o.y).toFixed(1)].join()) , andarMax: 0};
}, [cs,D]); console.log(JSON.stringify(cs)); console.log(r.viz, 'arv', r.arv, r.rota); console.log(r.tr.join('  ')); }
await j.fechar(); process.exit(0);
