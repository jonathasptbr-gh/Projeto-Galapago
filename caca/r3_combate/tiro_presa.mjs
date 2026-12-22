import { abrir, fim } from './base.mjs';
// FOGO ligado: a presa marcada leva tiro direto. O que acontece com ela?
const verao = process.argv[3] === 'verao';
const j = await abrir({ semente: +(process.argv[2] ?? 7), largura: 600, altura: 600, pref: { 'galapago-hab-fogo': '1' } });
if (verao) await j.ev(() => __GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 13 }));
for (let k = 0; k < 100 && !(await j.ev(() => T.bicho(0))); k++) await j.passar(1000, 50);
for (let i = 0; i < 12 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { await j.tocarBicho(0); await j.passar(400); }
console.log('marca', await j.ev(() => __GALAPAGO__.corpo.marcaId), verao ? 'verão' : 'começo do jogo');
for (let v = 0; v < 6; v++) { await j.eventos(); const f0 = (await j.perigo()).s.fome; await j.toqueEm(20, 560); 
  const imp = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, f = c.drenarImpactos.bind(c); let o = null; c.drenarImpactos = () => { const l = f(); for (const p of l) { const b = T.bicho(0), cel = { x: Math.floor(p.x / 32), y: Math.floor(p.y / 32) }; o = { longeDaPresa: b && +(Math.hypot(b.x - p.x, b.y - p.y) / 32).toFixed(2), celulaPresa: b && Math.floor(b.x / 32) === cel.x && Math.floor(b.y / 32) === cel.y }; setTimeout(() => 0); o.cel = cel; } return l; };
    for (let k = 0; k < 170; k++) { __caca.quadro(1000 / 60); if (o && !('pegouFogo' in o)) o.pegouFogo = g.fogo.estado(o.cel); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } c.drenarImpactos = f; return o; });
  const p = await j.perigo(); const ev = (await j.eventos()).map((x) => x[1]); console.log(v, JSON.stringify(imp), 'fome', f0, '->', p.s.fome, 'acertou', ev.includes('acerto:reativo:0'), '| presa 2,8 s depois:', JSON.stringify(p.presa)); if (!p.presa) break; }
await fim(j);
