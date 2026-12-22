// De dia, deitada, com o sono CHEIO: ela acorda sozinha? Inteira (vida 1) × ferida (vida 0,6).
// Nada é tocado. Relógio 1×.
import { abrir, save } from './base.mjs';
const sem = +(process.argv[2] ?? 42), res = [];
for (const vida of [1, .6]) {
  const j = await abrir({ semente: sem, pref: { 'galapago-vida-v1': save(sem, { vida, fome: vida * .9, sede: vida * .9, sono: vida * .7 }, { viuDia: true }, { dormindo: true }, 9 * 86400 + 8 * 3600) } });
  const r = await j.ev(async () => { const g = __GALAPAGO__; let t = 0, cheio = null, acordou = null, q = 0; while (t < 170) { __caca.quadro(50); t += .05; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (q % 10) continue; const s = S(); if (cheio === null && s.sono >= s.vida - .002) cheio = t; if (acordou === null && !s.dormindo) { acordou = t; break; } if (document.getElementById('relatorio').hidden === false) return { painel: t }; }
    const s = S(); return { sonoCheioEm: cheio && +cheio.toFixed(1), acordouEm: acordou && +acordou.toFixed(1), ate: +t.toFixed(0), hora: +g.tempo.estado().hora.toFixed(1), luz: +g.tempo.estado().luzSolar.toFixed(2), sono: s.sono, vida: s.vida, fome: s.fome, aviso: aviso() }; });
  console.log('vida inicial', vida, JSON.stringify(r)); res.push(r); await j.fechar();
}
console.log(`ESPERADO: de dia, com o sono cheio, acorda sozinha nas duas. OBTIDO: inteira acorda em ${res[0].acordouEm} s; ferida, sono cheio desde ${res[1].sonoCheioEm} s, acordou: ${res[1].acordouEm ?? 'NÃO, segue DORMINDO aos ' + res[1].ate + ' s'}`); process.exit(0);
