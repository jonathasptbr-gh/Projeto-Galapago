// Dormir pelo toque no jogo de verdade: quanto dura (B69), de noite e no inverno; e mordida dormindo; exausta com/sem traço.
import { abrir } from '../cetico_vida/ap.mjs';
const T0 = Date.now(); const j = await abrir({ semente: 42, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => { const g = window.__GALAPAGO__; window.E = () => { const r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia, px = g.mundo.celulaPx; return { dorm: s.dormindo, apag: s.apagada, abrigo: s.abrigo, rel: s.relatorio, sono: s.sono, vida: s.vida, fome: s.fome, ic: s.icones.join(), p: [+(g.origem.x + g.corpo.pos.x / px).toFixed(2), +(g.origem.y + g.corpo.pos.y / px).toFixed(2)], auto: g.corpo.autonomia, h: +g.tempo.estado().hora.toFixed(1) }; }; });
const toqueNela = async () => { const p = await j.ev(() => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone(); v.y += 0.3; v.project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; }); await j.toque('touchStart', [[...p, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(200); };
for (const [nome, dia, h] of [['primavera 23 h', 20, 23], ['inverno 12 h', 98, 12]]) for (let k = 0; k < 4; k++) {
  await j.ev(([d, h]) => { const g = window.__GALAPAGO__; g.tempo.segundos = d * 86400 + h * 3600; document.getElementById('reporNecessidades').click(); document.getElementById('baixarFomeSono').click(); }, [dia, h]); await j.passar(300);
  await toqueNela(); let e = await j.ev(() => window.E()); if (e.rel) { await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); await j.passar(100); e = await j.ev(() => window.E()); }
  if (!e.dorm) { console.log(nome, 'não deitou', JSON.stringify(e)); continue; }
  let t = 0; for (; t < 60 && e.dorm; t += .5) { await j.passar(500, 50); e = await j.ev(() => window.E()); if (e.rel) await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); }
  console.log(nome, 'dormiu', t, 's | sono', e.sono, 'autonomia', e.auto);
}
await j.fechar(); process.exit(0);
