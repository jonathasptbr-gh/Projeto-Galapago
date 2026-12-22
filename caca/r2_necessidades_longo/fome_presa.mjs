// Fome baixa: a ida sozinha chega à comida? E, se não chega, o traço que a afasta dali obedece?
import { abrir, est } from '../cetico_vida/ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63);
const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1' }, query: 'debug=1' });
await j.ev((d) => { const g = window.__GALAPAGO__; g.tempo.segundos = d * 86400 + 9 * 3600; }, dia); await j.passar(500);
const r = await j.ev(async (T) => {
  const g = window.__GALAPAGO__, px = g.mundo.celulaPx, S = () => { const r = JSON.parse(g.registro()); return r.sobrevivencia ?? r.jogo.sobrevivencia; };
  let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  const b = (i) => document.getElementById(i).click();
  while (performance.timeOrigin + 0 || true) {
    if (Date.now() > T) break;
    const c = { x: 60 + Math.floor(rnd() * 72), y: 60 + Math.floor(rnd() * 72) };
    if (!g.mundo.andavel(c, 'superficie')) continue;
    g.corpo.cancelarRota(); g.corpo.pos = g.mundo.centro(c);
    b('reporNecessidades'); b('baixarFomeSono');
    await window.__caca.passar(1200, 50);
    let e = S(); if (!e.instintoAlvo) continue;
    const antes = JSON.stringify(e.comeu), a0 = e.instintoAlvo, o = g.origem;
    let comeu = -1, t = 0; const alvos = new Set();
    for (; t < 40; t += 1) { await window.__caca.passar(1000, 50); e = S(); if (e.relatorio) document.querySelector('#relatorioOpcoes button').click(); if (e.instintoAlvo) alvos.add(e.instintoAlvo.x + ',' + e.instintoAlvo.z); if (JSON.stringify(e.comeu) !== antes) { comeu = t; break; } if (e.dormindo) break; }
    const p = { x: g.origem.x + g.corpo.pos.x / px, z: g.origem.y + g.corpo.pos.y / px };
    out.push({ comeu, alvo: e.instintoAlvo ?? a0, d: e.instintoAlvo ? +Math.hypot(e.instintoAlvo.x - p.x, e.instintoAlvo.z - p.z).toFixed(2) : null, p, n: alvos.size, ida: !!e.ida, fome: e.fome, dorm: e.dormindo });
  }
  return out;
}, T0 + 130000);
console.log('lugares com comida à vista', r.length, '| comeu', r.filter((x) => x.comeu >= 0).length, '| 40 s sem comer', r.filter((x) => x.comeu < 0).length);
for (const x of r) console.log(JSON.stringify(x));
console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
