// MONTANHA ligada: aperta TELEPORTE > MONTANHA e segue o jogo. ESPERADO: em segundos ela está no pé, com chão, parada no lugar; sobe andando.
import { abrir } from '../jogo.mjs';
const sem = +(process.argv[2] ?? 42), t0 = Date.now();
const j = await abrir({ semente: sem, pref: { 'galapago-teste-montanha-m0': '1' } });
console.log('boot', Date.now() - t0, await j.ev(() => document.getElementById('testeMontanha').textContent));
const est = () => j.ev(() => { const g = __GALAPAGO__, o = g.origem ?? g.janela?.origem, p = g.corpo.pos, m = g.mundo; const c = { x: Math.floor(p.x / 32), y: Math.floor(p.y / 32) }; return { mx: +(p.x / 32 + o.x).toFixed(1), mz: +(p.y / 32 + o.y).toFixed(1), loc: [c.x, c.y], dentro: m.dentro(c), bloq: m.bloqueio(c, 0), h: +m.alturaEm(p).toFixed(2), rota: g.corpo.emRota(), e: g.corpo.estado, btn: document.getElementById('testePeMontanha').textContent }; });
console.log(await est());
await j.passar(500);
await j.ev(() => document.getElementById('testePeMontanha').click()); await new Promise((r) => setTimeout(r, 3000));
const t1 = Date.now(); let ant = '';
for (let k = 0; k < 40; k++) { await j.passar(250, 1000 / 60); const e = await est(), s = JSON.stringify(e.loc) + e.dentro; if (s !== ant) console.log((Date.now() - t1) / 1000, 's reais', k * .25, 's jogo', JSON.stringify(e)); ant = s; await new Promise((r) => setTimeout(r, 200)); }
console.log(await est(), j.erros.slice(0, 5)); await j.fechar(); process.exit(0);
