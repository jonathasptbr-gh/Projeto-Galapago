// Recarrega no meio de cada estado e compara o que voltou.
import { abrir, instalar, save } from './ap.mjs';
const sem = 42, casos = {
  dormindoNoite: [{ sono: .3 }, {}, 9.95e5, { dormindo: true }], apagada: [{ sono: 0, apagada: true }, {}, 810000, {}], fomeZero: [{ fome: 0 }, {}, 810000, {}],
  veneno: [{ venenoS: 40, queimaduraS: 3, vida: .4, fome: .4, sede: .4, sono: .4 }, {}, 810000, { molhado: .8 }], noite: [{}, { idadeDias: 8, luas: 1, viuDia: true }, 9.95e5, {}],
};
for (const [nome, [n, c, h, extra]] of Object.entries(casos)) { if (process.argv[2] && !process.argv.slice(2).includes(nome)) continue;
  const s = JSON.parse(save(sem, n, c, null, h)); Object.assign(s.sobrevivencia, extra);
  const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(s) } }); await instalar(j);
  await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; }); await j.passar(3000, 50);
  const L = () => j.ev(() => { const s = window.S(), g = window.__GALAPAGO__; return { fome: s.fome, sede: s.sede, sono: s.sono, vida: s.vida, venenoS: s.venenoS, molhado: s.molhado, dormindo: s.dormindo, apagada: s.apagada, fase: s.fase, idade: s.idadeDias, relatorio: s.relatorio, afin: s.afinidade, escala: s.escala, seg: Math.round(g.tempo.segundos), P: window.P().map((v) => +v.toFixed(1)), viv: JSON.stringify(s.vivenciaDia), desmaio: s.desmaioS, vis: document.getElementById('relatorio').hidden }; });
  const a = await L(); await j.recarregar(); await instalar(j); await j.passar(50, 50); const b = await L();
  const dif = Object.keys(a).filter((k) => typeof a[k] === 'number' ? Math.abs(a[k] - b[k]) > (k === 'seg' ? 400 : .3 * (k === 'venenoS' ? 2 : .1)) : JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  console.log(nome, dif.length ? dif.map((k) => `${k}: ${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`).join('; ') : 'igual', j.erros.slice(0, 1)); await j.fechar();
}
process.exit(0);
