// O jogador toca numa comida à vista (toque real): ela vai até lá e come? Se não come, o jogo diz por quê?
import { abrir, instalar, save, tocar } from './ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = Number(process.argv[4] ?? 100) * 1000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, {}, { idadeDias: Number(process.argv[5] ?? 1) }, null, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.sm = 7; }); await j.passar(500);
const r = { tentou: 0, marcou: 0, comeu: 0, recusa: 0, nada: 0 };
while (Date.now() - T0 < LIM) {
  const a = await j.ev(async (T) => { const g = window.__GALAPAGO__, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647, m = g.mundo;
    while (Date.now() < T) { const c = { x: 20 + Math.floor(rnd() * 40), y: 20 + Math.floor(rnd() * 40) }; if (!m.andavel(c, 'superficie') || g.profundidadeAgua(g.origem.x + c.x + .5, g.origem.y + c.y + .5) > .02) continue; g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = m.centro(c); document.getElementById('reporNecessidades').click(); document.getElementById('baixarFomeSono').click(); g.corpo._autoEspera = 99; await window.__caca.passar(550, 50); const s = window.S(); if (!s.instintoAlvo) continue; g.corpo.cancelarRota(); g.corpo._autoEspera = 3; const P = window.P(); const al = s.instintoAlvo; if (Math.hypot(P[0] - al.x, P[1] - al.z) < 1.3) continue; return { al, P, comeu: JSON.stringify(s.comeu) }; } return null; }, T0 + LIM);
  if (!a) break; r.tentou++;
  // fome 0,65: sem instinto, só a marca manda
  await j.ev(() => { document.getElementById('reporNecessidades').click(); }); // saciada não come: gasta um pouco
  await j.ev(() => { const b = document.getElementById('relogioTeste'); });
  await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); }); await j.passar(12000, 100); // a fome cai abaixo de saciada? senão o ciclo fecha com SACIADA
  const e0 = await j.ev(() => ({ s: window.S(), P: window.P() }));
  const p = await j.ev(([x, z]) => window.tela(x, z, .05), [a.al.x, a.al.z]); if (p[0] < 5 || p[0] > 295 || p[1] < 90 || p[1] > 590) { r.tentou--; continue; }
  await tocar(j, p); const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); if (!m.startsWith('comida')) { r.nada++; console.log('toque não marcou', a.al, 'marca', m, p.map(Math.round)); continue; } r.marcou++;
  let fim = '', av = new Set(); for (let k = 0; k < 24 && !fim; k++) { await j.passar(500, 50); const e = await j.ev(() => ({ c: JSON.stringify(window.S().comeu), av: window.aviso(), rec: window.S().recusas, ida: window.S().ida, m: window.__GALAPAGO__.corpo.marcaId, P: window.P(), f: window.S().fome })); if (e.av) av.add(e.av); if (e.c !== JSON.stringify(e0.s.comeu) || e.av.includes('FEZ MAL')) fim = 'comeu'; else if (e.av.startsWith('RECUSA')) fim = 'recusa'; else if (k === 23) { fim = 'nada'; console.log('NÃO COMEU', a.al.especie, 'dist', Math.hypot(e.P[0] - a.al.x, e.P[1] - a.al.z).toFixed(1), 'fome', e.f, 'marca', e.m, 'avisos', [...av].join('; ')); } }
  r[fim]++; if (fim !== 'nada') console.log(fim, a.al.especie, [...av].join('; '));
}
console.log(JSON.stringify(r), j.erros.slice(0, 1)); await j.fechar(); process.exit(0);
