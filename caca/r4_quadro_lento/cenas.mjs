import { abrir, medir, fases, piores } from './apoio.mjs';
const qual = process.argv[2], sem = Number(process.argv[3] ?? 42);
const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1' } });
const G = (f, a) => j.ev(f, a);
await G(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); });
const m = async (r, ms = 4000, dt, n = 4) => { const q = await medir(j, r, ms, dt); await fases(j); piores(q, n); return q; };
await j.passar(3000);
await m('normal', 3000);
if (qual === 'clima') {
  for (const t of ['nublado', 'chuva', 'tempestade', 'neblina', 'ventania', 'neve', 'nevasca']) {
    try { await G((t) => window.__GALAPAGO__.clima.forcar(t), t); await j.passar(4000, 33); await m(t, 3000); } catch (e) { console.log(t, String(e).slice(0, 100)); }
  }
} else if (qual === 'cheia') {
  await G(() => { const g = window.__GALAPAGO__; g.clima.forcar('tempestade'); });
  for (let k = 0; k < 4; k++) { await G(() => window.__GALAPAGO__.simularChuva(1, 60)); await m('tempestade ' + (k + 1) * 60 + 's', 3000); console.log(await G(() => { const a = window.__GALAPAGO__.agua; return [a.sobeCheia]; })); }
  await G(() => window.__GALAPAGO__.clima.forcar('ensolarado')); await m('depois', 4000);
} else if (qual === 'fogo') {
  await G(() => { const g = window.__GALAPAGO__; g.clima.forcar('ventania'); const p = g.corpo.pos; for (let a = 0; a < 6; a++) g.fogo.acender({ x: Math.floor(p.x / 32 + 6 * Math.cos(a)), y: Math.floor(p.y / 32 + 6 * Math.sin(a)) }, { umidade: 0, vento: { x: 1, y: 0 }, chuva: 0 }); });
  for (let k = 0; k < 6; k++) { console.log('ativos', await G(() => window.__GALAPAGO__.fogo.nAtivos)); await m('fogo ' + k * 5 + 's', 5000); }
} else if (qual === 'noite') {
  for (const h of [17.9, 21, 5.5]) { await G((h) => window.__GALAPAGO__.tempo.pularPara({ hora: h }), h); await m('hora ' + h, 4000); }
} else if (qual === 'horas') {
  // relógio acelerado do jogador? passa a noite inteira
  await G(() => window.__GALAPAGO__.tempo.pularPara({ hora: 23.95 })); await m('meia-noite', 8000);
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
