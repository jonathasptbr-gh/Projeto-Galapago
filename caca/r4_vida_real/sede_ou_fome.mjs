// O jogador traz à BEIRA a criatura com a sede zerada (a vida caindo) e fome baixa. Guia: parada, "bebe, morde, pasta" nesta ordem.
// Cada vez que ela sai sem beber, o jogador a traz de volta com um traço real. Controle: o mesmo com a fome a 60 % (sem instinto).
import { abrir, instalar, save } from './ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), FOME = Number(process.argv[4] ?? .3), LIM = 145000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1' } });
await instalar(j); await j.ev((d) => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; g.tempo.segundos = d * 86400 + 9 * 3600; window.sm = 5; }, dia); await j.passar(300);
// lugares: na beira (água até 1 m), com fruto que ela enxerga a mais de 1,3 m
const S0 = (f, s) => JSON.parse(save(sem, { fome: f, sede: s, sono: .9 }));
await j.ev(() => { window.por = async (P, fome) => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx, bt = document.getElementById('zerarTrecho'); g.corpo.cancelarRota(); g.corpo.pos = { x: (P[0] - g.origem.x) * px, y: (P[1] - g.origem.y) * px }; while (!bt.textContent.includes('SEDE')) bt.click(); document.getElementById('reporNecessidades').click(); if (fome) document.getElementById('baixarFomeSono').click(); bt.click(); g.corpo._autoEspera = 5; }; });
let casos = 0, saiu = 0; const tot = [];
while (Date.now() - T0 < LIM && casos < 6) {
  const P = await j.ev(async (T) => { const g = window.__GALAPAGO__, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647; while (Date.now() < T) { const X = g.origem.x + 18 + rnd() * 44, Z = g.origem.y + 18 + rnd() * 44, c = { x: Math.floor(X - g.origem.x), y: Math.floor(Z - g.origem.y) }; if (!g.mundo.andavel(c, 'superficie') || g.profundidadeAgua(X, Z) > .02) continue; let b = false; for (let k = 0; k < 8; k++) if (g.profundidadeAgua(X + .6 * Math.cos(k * .785), Z + .6 * Math.sin(k * .785)) > .03) b = true; if (!b) continue; await window.por([X, Z], true); await window.__caca.passar(100, 50); const s = window.S(); if (s.instintoAlvo && Math.hypot(s.instintoAlvo.x - X, s.instintoAlvo.z - Z) > 2) return [X, Z]; } return null; }, T0 + LIM);
  if (!P) break; casos++;
  for (const fome of [true, false]) {
    await j.ev(([P, f]) => window.por(P, f), [P, fome]); let bebeuEm = -1, voltas = 0, l = [], vida = 0;
    for (let t = .5; t <= 30; t += .5) { await j.passar(500, 50); const e = await j.ev((P) => { const s = window.S(), Q = window.P(); return { sede: s.sede, fome: s.fome, vida: s.vida, d: Math.hypot(Q[0] - P[0], Q[1] - P[1]), Q, ida: s.ida, av: window.aviso(), al: s.instintoAlvo, rota: window.__GALAPAGO__.corpo.emRota() }; }, P); vida = e.vida; if (t <= 2 || t % 5 === 0) l.push(`${t}s ${e.d.toFixed(1)}m sede ${e.sede} fome ${e.fome} "${e.av}"`); if (e.sede > .3) { bebeuEm = t; break; } }
    if (fome && bebeuEm !== -1 ? bebeuEm > 4 : fome) saiu++;
    console.log(`caso ${casos} ${fome ? 'FOME 20 %' : 'controle fome cheia'}: sede a 30 % em ${bebeuEm < 0 ? 'NUNCA (30 s)' : bebeuEm + ' s'}, vida ${vida}${fome ? '\n    ' + l.join('\n    ') : ''}`);
  }
}
console.log(`largou a água sem beber em ${saiu} de ${casos}`); await j.fechar(); process.exit(0);
