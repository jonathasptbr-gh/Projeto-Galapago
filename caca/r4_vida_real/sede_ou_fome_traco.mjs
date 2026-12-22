// Só com toques reais: sede zerada e fome 20 %, a ~3 m da água. O jogador traça até a água, solta, espera 3 s e traça de novo se ela saiu.
import { abrir, instalar } from './ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = 150000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1' } });
await instalar(j); await j.ev((d) => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; g.tempo.segundos = d * 86400 + 9 * 3600; window.sm = 5;
  window.molha = (X, Z) => { for (let k = 0; k < 8; k++) if (g.profundidadeAgua(X + .8 * Math.cos(k * .785), Z + .8 * Math.sin(k * .785)) > .03) return true; return false; };
  window.por = async (P, fome) => { const px = g.mundo.celulaPx, bt = document.getElementById('zerarTrecho'); g.corpo.cancelarRota(); g.corpo.pos = { x: (P[0] - g.origem.x) * px, y: (P[1] - g.origem.y) * px }; while (!bt.textContent.includes('SEDE')) bt.click(); document.getElementById('reporNecessidades').click(); if (fome) document.getElementById('baixarFomeSono').click(); bt.click(); }; }, dia); await j.passar(300);
let casos = 0; const res = [];
while (Date.now() - T0 < LIM && casos < 4) {
  const P = await j.ev(async (T) => { const g = window.__GALAPAGO__, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647; while (Date.now() < T) { const X = g.origem.x + 18 + rnd() * 44, Z = g.origem.y + 18 + rnd() * 44; const ok = (x, z) => g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie'); if (!ok(X, Z) || g.profundidadeAgua(X, Z) > .02 || !window.molha(X, Z)) continue; const a = rnd() * 6.283, A = [X + 3 * Math.cos(a), Z + 3 * Math.sin(a)]; if (!ok(...A) || window.molha(...A)) continue; await window.por([X, Z], true); await window.__caca.passar(100, 50); const s = window.S(); if (s.instintoAlvo && Math.hypot(s.instintoAlvo.x - X, s.instintoAlvo.z - Z) > 2.5) return { P: [X, Z], A }; } return null; }, T0 + LIM);
  if (!P) break; casos++;
  for (const fome of [true, false]) {
    await j.ev(([P, f]) => window.por(P, f), [P.A, fome]); let t = 0, tracos = 0, bebeu = -1; const l = [];
    while (t < 60 && bebeu < 0) {
      const e = await j.ev(() => ({ P: window.P(), m: window.molha(...window.P()), av: window.aviso(), s: window.S().sede, f: window.S().fome }));
      if (!e.m) { const d = await j.ev(([p, q]) => { const A = window.tela(...p, 0), B = window.tela(...q, 0); return [B[0] - A[0], B[1] - A[1]]; }, [e.P, P.P]); let [dx, dy] = d; dx /= 2; if (dy > 0) dy /= 2; const L = Math.hypot(dx, dy) || 1, k = Math.max(L, 24) / L; dx *= k; dy *= k; tracos++; await j.toque('touchStart', [[150, 330, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[150 + dx * q / 6, 330 + dy * q / 6, 1]]); await j.passar(33, 33); } await j.toque('touchEnd', []); t += .2; }
      for (let k = 0; k < 6; k++) { await j.passar(500, 50); t += .5; const e = await j.ev(() => ({ m: window.molha(...window.P()), av: window.aviso(), s: window.S().sede, f: window.S().fome, v: window.S().vida })); if (k % 2 === 1) l.push(`${t.toFixed(0)}s ${e.m ? 'na beira' : 'longe'} sede ${e.s} fome ${e.f} vida ${e.v} "${e.av}"`); if (e.s > .5) { bebeu = t; break; } }
    }
    console.log(`caso ${casos} ${fome ? 'FOME 20 %' : 'controle'}: traços ${tracos}, sede a 50 % em ${bebeu < 0 ? 'NUNCA em 60 s' : bebeu.toFixed(1) + ' s'}${fome ? '\n    ' + l.slice(0, 14).join('\n    ') : ''}`);
  }
}
await j.fechar(); process.exit(0);
