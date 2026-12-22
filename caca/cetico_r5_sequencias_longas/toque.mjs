// Deita por TOQUE REAL na criatura (sem save dormindo), 8 h, sono 45 % da caixa. Controle: vida 1. Ferida: 0,75. Depois um toque deve acordar.
import { abrir, save } from '../r5_sequencias_longas/base.mjs';
const sem = +(process.argv[2] ?? 5);
for (const vida of [1, .75]) {
  const j = await abrir({ semente: sem, pref: { 'galapago-vida-v1': save(sem, { vida, fome: vida * .7, sede: vida * .7, sono: vida * .45 }, { viuDia: true }, {}, 9 * 86400 + 8 * 3600) } });
  const toca = async () => { const p = await j.ev(() => { const r = __GALAPAGO__.world.wolf.root.position; return telaDe(r.x, r.z); }); await j.toque('touchStart', [p]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(600); return j.ev(() => [aviso(), S().dormindo]); };
  await j.passar(500);
  let d; for (let i = 0; i < 6; i++) { d = await toca(); if (d[1]) break; await j.passar(700); }
  const r = await j.ev(async () => { let t = 0, cheio = null, ac = null, q = 0; while (t < 150) { __caca.quadro(50); t += .05; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (q % 10) continue; const s = S(); if (cheio === null && s.sono >= s.vida - .002) cheio = t; if (!s.dormindo) { ac = t; break; } } const s = S(); return { cheio, ac, t, hora: __GALAPAGO__.tempo.estado().hora, sono: s.sono, vida: s.vida, fome: s.fome, sede: s.sede }; });
  console.log('vida', vida, 'deitou', JSON.stringify(d), JSON.stringify(r)); if (r.ac === null) console.log('  toque depois:', JSON.stringify(await toca()));
  await j.fechar();
}
process.exit(0);
