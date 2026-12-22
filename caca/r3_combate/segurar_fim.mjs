import { abrir, fim } from './base.mjs';
// CRATERA ligada. O dedo desce para CORRER com a rota ainda em curso; ela acaba antes dos 380 ms do segurar.
// Esperado (guia): cratera só com ela parada. Mede-se se ela ainda anda no quadro em que a cratera abre.
const j = await abrir({ semente: +(process.argv[2] ?? 7), pref: { 'galapago-hab-cratera': '1' } });
await j.passar(1000);
const est = () => j.ev(() => { const c = __GALAPAGO__.corpo; return { rota: c.emRota(), resta: (c.totalRota - c.rotaT) / 32, inercia: c.emInercia(), persegue: c._perseguindo, autonomia: c.autonomia, crateras: __GALAPAGO__.edicoesRelevo.length, x: c.pos.x, y: c.pos.y }; });
const segura = async (nome) => { const a = await est(); await j.eventos(); await j.toque('touchStart', [[240, 400, 5]]);
  let vel = null, quando = null, e0 = a; for (let k = 0; k < 60; k++) { const b0 = await est(); await j.passar(17); const b = await est(); const ev = (await j.eventos()).map((x) => x[1]); if (ev.includes('cratera:pedido') || ev.includes('sprint:on')) { quando = ev.filter((x) => !x.startsWith('golpe')).join(' '); vel = Math.hypot(b.x - b0.x, b.y - b0.y) / 32 / 0.017; e0 = b0; break; } }
  await j.passar(200); await j.toque('touchEnd', []); const c = await est();
  console.log(nome, '| ao descer o dedo: em rota', a.rota, 'faltam', a.resta.toFixed(2), 'm | no segurar:', quando, '| velocidade dela', vel?.toFixed(2), 'm/s inércia', e0.inercia, 'persegue', e0.persegue, 'autonomia', e0.autonomia, '| crateras', a.crateras, '->', c.crateras); };
for (const falta of [0.9, 0.5, 0.25]) {
  await j.toque('touchStart', [[240, 300, 1]]); const s = falta === 0.5 ? -1 : 1; for (let k = 1; k <= 12; k++) { await j.toque('touchMove', [[240 + s * k * 6, 300 - k * 4, 1]]); await j.passar(17); } await j.toque('touchEnd', []);
  for (let k = 0; k < 400; k++) { const a = await est(); if (!a.rota || a.resta < falta) break; await j.passar(17); }
  await segura(`rota com ${falta} m`); await j.passar(2500);
}
await j.ev(() => { T.clicar('motivoTeste'); T.clicar('motivoTeste'); T.clicar('chamarCarnivoro'); }); await j.passar(300);
await j.tracarAte(1, 240, 300);
for (let k = 0; k < 500; k++) { const a = await est(); if (a.persegue) break; await j.passar(17); }
await segura('perseguição do fim do traço');
await fim(j);
