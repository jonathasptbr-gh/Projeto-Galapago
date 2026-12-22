// Hipótese: B69 corrigido (passeio parado à força, corpo._autoEspera). Estação morna x inverno, sono .9, 9 h. ESPERADO: acorda com o sono cheio nas duas.
import { abrir, save } from '../cetico_vida/ap.mjs';
for (const [nome, dia] of [['primavera', 20], ['verão', 45], ['inverno', 98]]) {
  const v = JSON.parse(save(7, { sono: .9 }, { idadeDias: 3 }, null, dia * 86400 + 10 * 3600)); v.sobrevivencia.dormindo = true;
  const j = await abrir({ semente: 7, largura: 200, altura: 400, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(v) } });
  let t = 0, cheio = -1, e; for (; t < 100; t += .5) { await j.ev(() => { const c = window.__GALAPAGO__.corpo; c._autoEspera = 1e9; }); await j.passar(500, 50); e = await j.ev(() => { const g = window.__GALAPAGO__, r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia; return { dorm: s.dormindo, sono: s.sono, vida: s.vida, fome: s.fome, ic: s.icones, luz: g.tempo.estado().luzSolar }; }); if (cheio < 0 && e.sono >= .998) cheio = t; if (!e.dorm) break; }
  console.log(nome, '| sono cheio aos', cheio, '| acordou aos', e.dorm ? 'NÃO em 100 s' : t, JSON.stringify(e)); await j.fechar();
}
process.exit(0);
