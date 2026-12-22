import { abrir, save } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-vida-v1': save(42, { sono: .8 }) } });
console.log(await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, o = []; let t = 0, a = '', q = 0, v = 0; while (t < 60) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (c.autonomia === 'vagar') v++; if (c.autonomia !== a) { a = c.autonomia; o.push(t.toFixed(1) + a); } } return [o.join(' '), v / q, S().sono]; }));
await j.fechar(); process.exit(0);
