// r4_fogo_raio-1: ela entrou andando numa célula que já ardia, ou o fogo acendeu a célula onde ela estava?
// ALVO=<cópia> node quem_chegou.mjs semente   (cenário de caca/r4_fogo_raio/passeio.mjs)
const { abrir } = await import(`${process.env.ALVO}/caca/relevo_fogo/servir.mjs`);
const semente = +(process.argv[2] ?? 42);
const j = await abrir({ semente, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 10 }); g.clima.forcar('limpo');
  const q0 = window.__caca.quadro; let ant = null; window.ENT = [];
  const est = (c) => g.fogo.estado(c);
  window.__caca.quadro = (dt) => {
    const c0 = g.mundo.celulaDe(g.corpo.pos), p0 = { ...g.corpo.pos }; const viz = new Map();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) viz.set(`${c0.x + a},${c0.y + b}`, est({ x: c0.x + a, y: c0.y + b }));
    q0(dt);
    const c = g.mundo.celulaDe(g.corpo.pos), arde = est(c) === 'queimando';
    if (arde && ant === false) window.ENT.push({ mudouDeCelula: c.x !== c0.x || c.y !== c0.y, jaArdiaAntes: viz.get(`${c.x},${c.y}`) === 'queimando', andouPx: +Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y).toFixed(2) });
    ant = arde;
  };
  window.plano = (R) => { const m = g.mundo, f = g.fogo, out = []; for (let z = 24; z < 56; z += 3) for (let x = 24; x < 56; x += 3) { let n = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const c = { x: x + a, y: z + b }; if (m.andavel(c, 'superficie') && f.umidadeBase[f.indice(c)] < .5) n++; } if (n > .9 * (2 * R + 1) ** 2) out.push({ x: g.origem.x + x + .5, z: g.origem.y + z + .5 }); } return out; };
});
const l = await j.ev(() => window.plano(5));
const soma = { incendios: 0, andouParaAChama: 0, fogoChegouNela: 0 };
for (let k = 0; k < 8 && k < l.length; k++) {
  const p = l[Math.floor(k * l.length / 8)];
  await j.ev(() => { const f = window.__GALAPAGO__.fogo; for (const i of f.ativos()) if (f.calor[i] > 0) f.apagar(i); });
  await j.por(p.x, p.z, 1, 0); await j.jogar(500, 100);
  await j.ev((k) => { const c = window.__GALAPAGO__.corpo, a = k * Math.PI / 4; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; window.ENT = []; c.tiroComElemento = true; c.impactos.push({ x: c.pos.x + Math.cos(a) * 128, y: c.pos.y + Math.sin(a) * 128 }); }, k);
  let max = 0;
  for (let t = 0; t < 24; t += 3) { await j.jogar(3000, 50); max = Math.max(max, await j.ev(() => window.__GALAPAGO__.fogo.queimando())); }
  const e = await j.ev(() => window.ENT);
  if (max) soma.incendios++;
  if (e.length) { if (e[0].mudouDeCelula && e[0].jaArdiaAntes) soma.andouParaAChama++; else soma.fogoChegouNela++; }
  console.log(k, max, JSON.stringify(e));
}
console.log(semente, JSON.stringify(soma), j.erros); await j.fechar(); process.exit(0);
