// bote por cima de degrau: a altura do lobo (modelo) quadro a quadro
import { abrir } from './base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 412, altura: 915, query: process.argv[3] ?? '' });
await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf, out = []; const m = g.mundo;
  const h = (p) => m.alturaEm(p); let achou = 0;
  for (let y = 40; y < m.alturaGrade - 40 && achou < 12; y += 1) for (let x = 40; x < m.largura - 40 && achou < 12; x += 2) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const a = { x: x * 32, y: y * 32 }, b = { x: a.x + dx * 96, y: a.y + dy * 96 }; const d = h(b) - h(a);
    if (Math.abs(d) < 0.7 || d > 1.6 || m.falesiaEm(a) || m.falesiaEm(b) || !m.andavel(m.celulaDe(a), 'superficie') && 0) continue; 
    
    achou++; c.cancelarRota(); c.pos = { ...a }; c.olhar = { x: dx, y: dy }; c._autoEspera = 1e9; for (let k = 0; k < 40; k++) { __caca.quadro(1000 / 60); if (k % 10 === 0) await new Promise((r) => setTimeout(r)); }
    c.comandar({ acao: 'pular' }, m, g.alvos); const ys = [w.root.position.y]; for (let k = 0; k < 32; k++) { __caca.quadro(1000 / 60); ys.push(w.root.position.y); }
    let mx = 0; for (let k = 1; k < ys.length; k++) if (Math.abs(ys[k] - ys[k - 1]) > Math.abs(mx)) mx = ys[k] - ys[k - 1];
    out.push({ desnivel: +d.toFixed(2), maiorSaltoNumQuadro: +mx.toFixed(2), ys: ys.map((v) => +(v - ys[0]).toFixed(2)).join(' ') }); break; }
  return out; });
for (const l of r) console.log(JSON.stringify(l)); await j.fechar(); process.exit(0);
