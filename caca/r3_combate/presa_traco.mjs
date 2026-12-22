import { abrir, fim } from './base.mjs';
// O traço que termina EM CIMA da presa. Esperado: ela a alcança cansada e come. 
const j = await abrir({ semente: +(process.argv[2] ?? 7) });
let n = 0;
for (let k = 0; k < 100 && !(await j.ev(() => T.bicho(0))); k++) await j.passar(1000, 33);
console.log('presa', JSON.stringify((await j.perigo()).presa), JSON.stringify((await j.perigo()).s));
for (let v = 0; v < 3; v++) {
  await j.eventos(); const r = await j.tracarAte(0); console.log('traço', v, 'ponta a', r?.d);
  let minimo = 9;
  for (let k = 0; k < 40; k++) { await j.passar(200);
    const d = await j.ev(() => { const b = T.bicho(0), c = __GALAPAGO__.corpo; return b ? { d: Math.hypot(b.x - c.pos.x, b.y - c.pos.y) / 32, rota: c.emRota(), per: c._perseguindo } : null; });
    const e = (await j.eventos()).map((x) => x[1]).filter((x) => !x.startsWith('sprint'));
    const p = await j.perigo();
    console.log(k, d && d.d.toFixed(2), d?.rota, d?.per, p.presa?.estado, JSON.stringify(p.s.comeu), e.join(' '));
    if (!d) break; if (e.some((x) => x.startsWith('golpe_final') || x === 'mira_final:perde')) { await j.passar(600); const d2 = await j.ev(() => { const b = T.bicho(0), c = __GALAPAGO__.corpo; return b && Math.hypot(b.x - c.pos.x, b.y - c.pos.y) / 32; }); console.log('  0,6 s depois do golpe: a presa segue viva a', d2, 'm'); break; } }
}
await fim(j);
