// AGUA_CORPO-2: o bote (dois toques) que acaba em cima de pedra alta / tronco de árvore. Esperado: não pousar dentro do sólido.
import { abrir } from './abrir.mjs';
const sem = Number(process.argv[2] ?? 99), N = Number(process.argv[3] ?? 400);
const j = await abrir({ semente: sem }); await j.passar(300);
const r = await j.ev((N) => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32, o = g.origem; c.passo(1 / 60, m, []);
  let s = 777; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); const cl = g.janela.largura;
  const sol = m.objetos.filter((q) => q.tipo === 'arvore').map((q) => ({ x: q.celula[0] + .5, y: q.celula[1] + .5, r: .3, h: 99, t: 'arvore' })).concat(g.cenaJanela.colisoresCorpo().filter((k) => k.tipo === 'pedra' && k.altura > .45).map((k) => ({ x: k.ax - o.x, y: k.az - o.y, r: k.raio, h: k.altura, t: 'pedra alta' })));
  const R = { botes: 0, dentro: {}, ex: [], npedra: sol.filter(q=>q.t!=='arvore').length, narv: sol.filter(q=>q.t==='arvore').length };
  for (let t = 0; t < N * 9 && R.botes < N; t++) {
    const p = { x: (10 + rnd() * (cl - 20)) * PX, y: (10 + rnd() * (cl - 20)) * PX }, a = rnd() * 6.2832;
    if (!m.andavel(m.celulaDe(p), 'superficie') || m.falesiaEm(p) || sol.some((z) => Math.hypot(z.x * PX - p.x, z.y * PX - p.y) < (z.r + .4) * PX)) continue;
    c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.pos = { ...p }; c.olhar = { x: Math.cos(a), y: Math.sin(a) };
    c.comandar({ acao: 'pular' }, m, []); if(!c._bote) continue; R.botes++;
    for (let n = 0; n < 60 && c.noAr(); n++) c.passo(1 / 60, m, []);
    for (const z of sol) { const d = Math.hypot(z.x - c.pos.x / PX, z.y - c.pos.y / PX); if (d < z.r) { R.dentro[z.t] = (R.dentro[z.t] ?? 0) + 1; if (R.ex.length < 6) R.ex.push({ celulaAndavelNoMapa: m.andavel(m.celulaDe(c.pos), 'superficie'), de: [+(p.x / PX + o.x).toFixed(2), +(p.y / PX + o.y).toFixed(2)], ang: +a.toFixed(2), tipo: z.t, raio: +z.r.toFixed(2), alt: +z.h.toFixed(2), distCentro: +d.toFixed(2) }); } }
  } return R; }, N);
console.log('semente', sem, JSON.stringify(r)); const n=Object.values(r.dentro).reduce((a,b)=>a+b,0); console.log(`ESPERADO 0 pousos dentro de tronco/pedra; OBTIDO ${n} de ${r.botes} botes sorteados`); await j.fechar(); process.exit(n?1:0);
