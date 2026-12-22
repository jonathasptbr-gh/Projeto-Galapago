import { abrir, fim } from './base.mjs';
// Caçar a presa: adulta, correndo (segurar), traços repetidos que terminam nela. argv: semente, controle(1 = sem o golpe do fim do traço na presa)
const controle = process.argv[3] === '1';
const j = await abrir({ semente: +(process.argv[2] ?? 7) });
for (let i = 0; i < +(process.argv[4] ?? 2); i++) await j.ev(() => T.clicar('faseTeste'));
if (controle) await j.ev(() => { const c = __GALAPAGO__.corpo, f = c._marcarAlvoNoFim.bind(c); c._marcarAlvoNoFim = (al, p) => f(al.filter((a) => a.id !== 'reativo:0'), p); });
for (let k = 0; k < 100 && !(await j.ev(() => T.bicho(0))); k++) await j.passar(1000, 33);
await j.ev(() => T.clicar('reporNecessidades') ).catch(() => {});
await j.eventos();
const med = () => j.ev(() => { const b = T.bicho(0), c = __GALAPAGO__.corpo; return b ? Math.hypot(b.x - c.pos.x, b.y - c.pos.y) / 32 : null; });
let t = 0, golpes = 0, pegou = false; const dist = [];
for (let v = 0; v < 25 && !pegou; v++) {
  await j.tracarAte(0, 120, 300, 14); 
  await j.toque('touchStart', [[120, 400, 2]]);
  for (let k = 0; k < 12; k++) { await j.passar(100); t += 0.1; const d = await med(); const e = (await j.eventos()).map((x) => x[1]);
    if (e.some((x) => x === 'golpe_final:reativo:0')) { golpes++; dist.push(+(d ?? 0).toFixed(2)); }
    if (d === null) { pegou = true; break; } if (!(await j.ev(() => __GALAPAGO__.corpo.emRota() || __GALAPAGO__.corpo._perseguindo))) break; }
  await j.toque('touchEnd', []);
}
const p = await j.perigo();
console.log(controle ? 'CONTROLE (sem golpe do fim na presa)' : 'JOGO', '| pegou', JSON.stringify(p.s.comeu), 'em', t.toFixed(1), 's | golpes dados NELA sem pegar:', golpes, 'a', dist.join(' '), 'm | fase', (await j.ev(() => T.reg().sobrevivencia.fase)), 'presa', JSON.stringify(p.presa));
await fim(j);
