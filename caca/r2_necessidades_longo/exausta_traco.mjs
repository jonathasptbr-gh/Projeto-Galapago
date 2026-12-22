// Sono zera de noite com copa perto. ESPERADO: ela ignora o dedo, chega à copa, deita, e SÓ ENTÃO o relatório. Compara sem traço x com traço real para o lado oposto.
import { abrir, save } from '../cetico_vida/ap.mjs';
const SEM = Number(process.argv[2] ?? 42), COMREL = process.argv[3] === 'rel';
for (const caso of ['sem dedo', 'com traço']) {
  const j = await abrir({ semente: SEM, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(SEM, { sono: .004 }, { idadeDias: 3, viuDia: COMREL }, null, 20 * 86400 + 22 * 3600) } });
  await j.ev(() => { const g = window.__GALAPAGO__; window.E = () => { const r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia, px = g.mundo.celulaPx, p = [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px]; return { dorm: s.dormindo, apag: s.apagada, abrigo: s.abrigo, rel: s.relatorio, sono: s.sono, p, rota: g.corpo.emRota(), est: g.corpo.estado, av: document.getElementById('avisoNec').textContent }; }; });
  let e, t = 0; for (; t < 20; t += .017) { await j.passar(17, 17); e = await j.ev(() => window.E()); if (e.apag && (e.abrigo || !COMREL)) break; }
  console.log(caso, '| apagou aos', t.toFixed(1), 's', e.av, 'abrigo', e.abrigo && [e.abrigo.x.toFixed(1), e.abrigo.z.toFixed(1)], 'a', e.abrigo ? Math.hypot(e.abrigo.x - e.p[0], e.abrigo.z - e.p[1]).toFixed(1) : '-', 'm');
  if (!e.abrigo) { await j.fechar(); continue; }
  const A = e.abrigo, p0 = e.p; const d = () => Math.hypot(A.x - e.p[0], A.z - e.p[1]);
  await j.passar(34, 17); e = await j.ev(() => window.E()); if (e.rel) { console.log('   RELATÓRIO abriu a', d().toFixed(1), 'm da copa, em rota', e.rota, 'sono', e.sono); await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); }
  if (caso === 'com traço') {
    const q = await j.ev(([a, p]) => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position, f = (x, z) => { const w = v.clone(); w.x = x; w.z = z; w.project(g.rig.camera); return [(w.x + 1) * innerWidth / 2, (1 - w.y) * innerHeight / 2]; }; const P = f(...p), Q = f(2 * p[0] - a.x, 2 * p[1] - a.z), l = Math.hypot(Q[0] - P[0], Q[1] - P[1]); return [P, [(Q[0] - P[0]) / l, (Q[1] - P[1]) / l]]; }, [A, e.p]);
    await j.toque('touchStart', [[...q[0], 1]]); for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[q[0][0] + q[1][0] * k * 10, q[0][1] + q[1][1] * k * 10, 1]]); await j.passar(33); } await j.toque('touchEnd', []);
  }
  const log = []; let s = 0; for (; s < 14; s += .5) { await j.passar(500, 25); e = await j.ev(() => window.E()); if (s % 1 === 0) log.push(d().toFixed(1)); if (e.apag && !e.abrigo && !e.rota) break; }
  console.log('   distância da copa a cada 1 s:', log.join(' '), '| deitou aos', s, 's a', d().toFixed(1), 'm | andou', Math.hypot(e.p[0] - p0[0], e.p[1] - p0[1]).toFixed(1), 'm'); const s0 = e.sono; await j.passar(10000, 50); e = await j.ev(() => window.E()); console.log('   sono em 10 s dormindo: +', (e.sono - s0).toFixed(3), j.erros.slice(0, 2)); await j.fechar();
}
process.exit(0);
