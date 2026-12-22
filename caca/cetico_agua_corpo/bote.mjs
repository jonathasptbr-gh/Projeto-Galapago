// Dois toques REAIS diante de uma árvore/pedra alta; onde pousa, quanto tempo fica dentro. Controle: chão livre. args: semente
import { abrir } from '../agua_corpo/abrir.mjs';
const sem = Number(process.argv[2]);
const j = await abrir({ semente: sem, largura: 400, altura: 860, pref: { 'galapago-camera-auto': '0' } }); await j.passar(300);
await j.ev(() => { window.__sol = () => { const g = window.__GALAPAGO__; return g.cenaJanela.colisoresCorpo().concat(g.mundo.objetos.filter((q) => q.tipo === 'arvore').map((q) => ({ tipo: 'arvore', ax: q.celula[0] + .5 + g.origem.x, az: q.celula[1] + .5 + g.origem.y, raio: .3, altura: 99 }))); }; });
const T0 = Date.now(), R = {}; const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
for (let v = 0; v < 60 && Date.now() - T0 < 130000; v++) {
  const t = ['arvore', 'pedra', 'arvore', 'livre'][v % 4];
  const ini = await j.ev(([v, t]) => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, m = g.mundo, L = g.janela.largura; let s = 91 + v * 977; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); rnd(); rnd();
    const cj = window.__sol(); const S = cj.filter((k) => (t === 'arvore' ? k.tipo === 'arvore' : k.tipo === 'pedra' && k.altura > .45)).map((k) => ({ x: k.ax - o.x, y: k.az - o.y, r: k.raio, h: k.altura }));
    const l = t === 'livre' ? Array.from({ length: 50 }, () => ({ x: 12 + rnd() * (L - 24), y: 12 + rnd() * (L - 24), r: 0 })) : S; if (!l.length) return null;
    for (let k = 0; k < 4000; k++) { const z = l[Math.floor(rnd() * l.length)], a = rnd() * 6.283, d = window.__alc ?? 3, p = { x: (z.x - Math.cos(a) * d) * 32, y: (z.y - Math.sin(a) * d) * 32 }; if (z.x < 9 || z.y < 9 || z.x > L - 9 || z.y > L - 9 || !m.andavel(m.celulaDe(p), 'superficie') || m.falesiaEm(p) || m.falesiaEm({ x: z.x * 32, y: z.y * 32 }) || cj.some((q) => Math.hypot(q.ax - o.x - p.x / 32, q.az - o.y - p.y / 32) < q.raio + .4)) continue;
      c.cancelarRota(); c.pos = p; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; c._olharSuave = { ...c.olhar }; for (let i = 0; i < 6; i++) window.__caca.quadro(50); window.__de = { ...c.pos }; return { raio: z.r, n: l.length, tipos: [...new Set(cj.map((q) => q.tipo))] }; } return null; }, [v, t]);
  if (!ini) continue; if (v === 0) console.log(ini);
  for (let k = 0; k < 2; k++) { await j.toque('touchStart', [[200, 300, 1]]); await j.passar(33); await j.toque('touchEnd', []); await j.passar(33); }
  const r = await j.ev(async () => { const g = window.__GALAPAGO__, c = g.corpo; let voou = false, dist = 0, dentro = 0, ex = null; const o0 = { ...g.origem }; let pouso = null; for (let k = 0; k < 150; k++) { window.__caca.quadro(1000 / 60); if (c.noAr()) { voou = true; continue; } if (!voou) continue; const o = g.origem, x = c.pos.x / 32 + o.x, z = c.pos.y / 32 + o.y; if (!pouso) { pouso = [x, z]; dist = Math.hypot(x - window.__de.x / 32 - o0.x, z - window.__de.y / 32 - o0.y); } const q = window.__sol().find((q) => (q.tipo === 'arvore' || (q.tipo === 'pedra' && q.altura > .45)) && Math.hypot(q.ax - x, q.az - z) < q.raio); if (q) { dentro++; ex ??= { tipo: q.tipo, raio: +q.raio.toFixed(2), h: +q.altura.toFixed(2), centro: +Math.hypot(q.ax - x, q.az - z).toFixed(2) }; } } if (voou && !window.__alc) window.__alc = dist; return { voou, dist: +dist.toFixed(2), quadrosDentro: dentro, ex, pouso: pouso?.map((v) => +v.toFixed(2)) }; });
  const q = (R[t] ??= { botes: 0, dentro: 0 }); if (r.voou) { q.botes++; if (r.quadrosDentro) { q.dentro++; console.log(t, JSON.stringify(r)); } }
}
console.log('semente', sem, JSON.stringify(R), await j.ev(() => window.__alc)); console.log(j.erros); await j.fechar(); process.exit(0);
