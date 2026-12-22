import { abrir, fim } from './base.mjs';
// Traço que termina em cima do caçador, FOGO desligado (o padrão). Esperado: esbarrão (0,05 de vida, ele não foge por fogo) e nada de fome.
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ semente: sem });
console.log('FOGO guardado:', await j.ev(() => localStorage.getItem('galapago-hab-fogo')), '(null = desligada)');
await j.passar(1000);
await j.ev((m) => { for (let i = 0; i < m; i++) T.clicar('motivoTeste'); T.clicar('chamarCarnivoro'); }, +(process.argv[3] ?? 0)); await j.passar(300);
const v0 = (await j.perigo()); console.log('antes', JSON.stringify(v0.c.carnivoro), v0.s.fome);
await j.eventos();
const r = await j.tracarAte(1); console.log('ponta do traço a', r?.d, 'm dele');
for (let k = 0; k < 40; k++) { await j.passar(200); const p = await j.perigo(); const e = (await j.eventos()).map((x) => x[1]); const c = p.c.carnivoro;
  const pos = await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; return [(g.origem.x + c.pos.x / 32).toFixed(1), (g.origem.y + c.pos.y / 32).toFixed(1), c.emRota(), c._barrado, c.miraFinalId, c._perseguindo, c.hesitarS, c.atordoadoT.toFixed(2)].join(',') });
  console.log(k, c && `${c.estado}/${c.motivo} (${c.x},${c.z}) vida ${c.vida} atq ${c.ataque}`, 'fome', p.s.fome, 'vida', p.s.vida, pos, e.join(' '));
  if (e.some((x) => x.startsWith('golpe_final'))) break; }
await fim(j);
