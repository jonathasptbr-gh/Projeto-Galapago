// Sono acaba sozinho enquanto ela anda num traço real. Depois: (nada | TOQUE no chão | TRAÇO tocando com tapa) ; controle: já deitada, traço nao deve mover.
import { abrir, save } from '../cetico_vida/ap.mjs';
const SEM = Number(process.argv[2] ?? 11), HORA = Number(process.argv[3] ?? 14);
const j = await abrir({ semente: SEM, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(SEM, { sono: .003 }, { idadeDias: 3, viuDia: true }, null, 20 * 86400 + HORA * 3600) } });
await j.ev(() => { const g = window.__GALAPAGO__; window.E = () => { const r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia, px = g.mundo.celulaPx; return { dorm: s.dormindo, apag: s.apagada, abrigo: s.abrigo, rel: s.relatorio, painel: !document.getElementById('relatorio')?.hidden, sono: s.sono, p: [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px], rota: g.corpo.emRota(), av: document.getElementById('avisoNec').textContent }; }; });
const E = () => j.ev(() => window.E());
let e, t = 0; for (; t < 40; t += .034) { await j.passar(34, 17); e = await E(); if (e.apag) break; }
console.log(`semente ${SEM} ${HORA} h | apagou aos`, t.toFixed(1), e.av, 'abrigo', e.abrigo, 'relatório', e.rel, 'painel visível', e.painel, 'rota', e.rota);
const A = e.abrigo; const d = () => A ? Math.hypot(A.x - e.p[0], A.z - e.p[1]) : NaN;
console.log('  copa a', d().toFixed(1)); await j.passar(34, 17); e = await E();
if (e.rel) { console.log('  RELATÓRIO aberto a', d().toFixed(1), 'm, rota', e.rota); await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); await j.passar(34, 17); }
const dir = async () => j.ev(([a, p]) => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position, f = (x, z) => { const w = v.clone(); w.x = x; w.z = z; w.project(g.rig.camera); return [(w.x + 1) * innerWidth / 2, (1 - w.y) * innerHeight / 2]; }; const P = f(...p), Q = f(2 * p[0] - a[0], 2 * p[1] - a[1]), l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1; return [P, [(Q[0] - P[0]) / l, (Q[1] - P[1]) / l]]; }, [A ? [A.x, A.z] : [e.p[0] + 3, e.p[1]], e.p]);
const risca = async () => { const [P, u] = await dir(); await j.toque('touchStart', [[...P, 1]]); for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[P[0] + u[0] * k * 12, P[1] + u[1] * k * 12, 1]]); await j.passar(33, 16.5); } await j.toque('touchEnd', []); };
if (A) {
  // controle: toque curto no chão do lado oposto não deve mudar nada
  const [P, u] = await dir(); await j.toque('touchStart', [[P[0] + u[0] * 90, P[1] + u[1] * 90, 1]]); await j.passar(50); await j.toque('touchEnd', []); await j.passar(300, 17); e = await E(); console.log('  após TOQUE no chão: a', d().toFixed(1), 'm da copa, rota', e.rota);
  if (process.argv[4] !== 'nada') { await risca(); e = await E(); console.log('  após TRAÇO: a', d().toFixed(1), 'm'); }
  for (let k = 0; k < 24; k++) { await j.passar(500, 25); e = await E(); if (!e.abrigo && !e.rota) break; } console.log('  deitou a', d().toFixed(1), 'm da copa', e.av);
}
await j.passar(1500, 25); e = await E(); const p1 = e.p; await risca(); await j.passar(2500, 25); e = await E();
console.log('  CONTROLE já deitada + traço: andou', Math.hypot(e.p[0] - p1[0], e.p[1] - p1[1]).toFixed(2), 'm | apagada', e.apag, j.erros.slice(0, 2));
await j.fechar(); process.exit(0);
