// Quem dorme no inverno de dia, ferida ou não, no jogo de verdade: quem a acorda e quando?
import { abrir, save } from '../cetico_vida/ap.mjs';
for (const [nome, nec, dorm, dia, h] of [['inverno 9 h, deitada, sono .9', { sono: .9 }, true, 98, 9], ['ferida .4 APAGADA sono .3', { vida: .4, fome: .4, sede: .4, sono: .3, apagada: true }, true, 20, 9], ['inverno APAGADA sono .85', { sono: .85, apagada: true }, true, 98, 9]]) {
  const v = JSON.parse(save(7, nec, { idadeDias: 3 }, null, dia * 86400 + h * 3600)); v.sobrevivencia.dormindo = dorm;
  const j = await abrir({ semente: 7, largura: 200, altura: 400, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(v) } });
  let t = 0, cheio = -1, e; for (; t < 150; t += .5) { await j.passar(500, 50); e = await j.ev(() => { const g = window.__GALAPAGO__, r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia; return { dorm: s.dormindo, apag: s.apagada, sono: s.sono, vida: s.vida, auto: g.corpo.autonomia, ic: s.icones }; }); if (cheio < 0 && e.sono >= e.vida - .002) cheio = t; if (!e.dorm) break; }
  console.log(nome, '| sono cheio aos', cheio, '| acordou aos', e.dorm ? 'NÃO' : t, JSON.stringify(e)); await j.fechar();
}
process.exit(0);
