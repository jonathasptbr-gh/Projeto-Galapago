// AGUA_CORPO-1: traço reto que passa por uma árvore (ou pedra baixa). Esperado: ela dá a volta e a rota acaba (~2-4 s).
// Obtido: em parte dos traços o escorregar (_deslizar) troca de sentido sem fim e ela vai e volta diante do obstáculo.
import { abrir } from './abrir.mjs';
const sem = Number(process.argv[2] ?? 99), N = Number(process.argv[3] ?? 250);
const j = await abrir({ semente: sem }); await j.passar(300);
const r = await j.ev((N) => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32, o = g.origem; c.passo(1 / 60, m, []);
  let s = 777; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cl = g.janela.largura; const inn = (x, y) => x > 10 && y > 10 && x < cl - 10 && y < cl - 10;
  const arv = m.objetos.filter((q) => q.tipo === 'arvore').map((q) => ({ x: q.celula[0] + .5, y: q.celula[1] + .5, t: 'arvore' }));
  const ped = g.cenaJanela.colisoresCorpo().filter((k) => k.tipo === 'pedra' && k.altura > 0.12 && k.altura <= 0.45 && k.raio <= 0.35).map((k) => ({ x: k.ax - o.x, y: k.az - o.y, t: 'pedra baixa' }));
  const cj = g.cenaJanela.colisoresCorpo();
  const res = {};
  for (const lista of [arv, ped]) { const l = lista.filter((q) => inn(q.x, q.y)); if (!l.length) continue;
    const R = (res[l[0].t] = { traços: 0, chegou: 0, laco: 0, tranco: 0, ex: [], mediaS: 0 });
    for (let t = 0; t < N * 4 && R.traços < N; t++) {
      const k = l[Math.floor(rnd() * l.length)], a = rnd() * 6.2832, off = (rnd() - .5) * 0.4, ux = Math.cos(a), uy = Math.sin(a);
      const P = (d) => ({ x: (k.x + ux * d - uy * off) * PX, y: (k.y + uy * d + ux * off) * PX });
      const p = P(-4), q = P(4);
      const mal = (p) => !m.andavel(m.celulaDe(p), 'superficie') || arv.some((z) => Math.hypot(z.x * PX - p.x, z.y * PX - p.y) < 28) || cj.some((z) => Math.hypot((z.ax - o.x) * PX - p.x, (z.az - o.y) * PX - p.y) < z.raio*PX+24);
      if (mal(p) || mal(q) || !m.dentro(m.celulaDe(p))) continue;
      let fal=false; for (let d=-4; d<=4; d+=.25) if (m.falesiaEm(P(d))) fal=true; if (fal) continue;
      c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.energia = 1; c.z = 0; c._sprintCaudaT = 0; c.pos = { ...p }; c.olhar = { x: ux, y: uy };
      const pts = []; for (let i = 0; i <= 32; i++) pts.push(P(-4 + i / 4));
      c.comandar({ acao: 'mover', pontos: pts }, m, []); R.traços++;
      let n = 0, giro = 0, ou = null, dist=0; for (; n < 60 * 20 && c.emRota(); n++) { const b = { ...c.pos }; c.passo(1 / 60, m, []); const dx = c.pos.x - b.x, dy = c.pos.y - b.y; dist+=Math.hypot(dx,dy); if (Math.hypot(dx, dy) > .05) { const an = Math.atan2(dy, dx); if (ou !== null && Math.cos(an - ou) < 0) giro++; ou = an; } }
      if (c.emRota()) { R.laco++; if (R.ex.length < 3) R.ex.push({ p: [+(p.x / PX + o.x).toFixed(2), +(p.y / PX + o.y).toFixed(2)], ang: +a.toFixed(3), giros: giro, andou: +(dist/PX).toFixed(1), falta: +(Math.hypot(q.x - c.pos.x, q.y - c.pos.y) / PX).toFixed(1) }); }
      else { R.chegou++; R.mediaS += n / 60; if (giro > 4) R.tranco++; }
    } R.mediaS = +(R.mediaS / R.chegou).toFixed(2); }
  return res; }, N);
console.log('semente', sem); let mau = 0;
for (const [k, v] of Object.entries(r)) { mau += v.laco; console.log(`${k}: ${v.traços} traços de 8 m; ESPERADO 0 sem fim; OBTIDO ${v.laco} ainda indo e voltando após 20 s (os que chegam levam ${v.mediaS} s; ${v.tranco} chegam com >4 meias-voltas)`); console.log(v.ex); }
await j.fechar(); process.exit(mau ? 1 : 0);
