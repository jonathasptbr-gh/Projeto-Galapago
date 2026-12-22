import { abrir, fim } from './base.mjs';
// O traço termina no caçador que foge; ele vai embora (ausente) no meio. Esperado: marca do fim do traço sai com ele. Obtido: quadros com a marca, a perseguição e o golpe num bicho que não existe.
const j = await abrir({ semente: +(process.argv[2] ?? 7), pref: { 'galapago-hab-fogo': '1' } });
await j.passar(1000);
await j.ev(() => { T.clicar('motivoTeste'); T.clicar('motivoTeste'); T.clicar('chamarCarnivoro'); }); await j.passar(200);
for (let i = 0; i < 12 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { await j.tocarBicho(1); await j.passar(400); }
await j.toqueEm(20, 440); await j.passar(+(process.argv[3] ?? 2200)); // o tiro o põe em fuga
await j.eventos();
console.log('traço', (await j.tracarAte(1, 240, 300, 14))?.d, 'marca do toque', await j.ev(() => __GALAPAGO__.corpo.marcaId));
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, out = []; let sem = 0, semRota = 0, semPer = 0, anel = 0, golpe = null, andou = 0;
  for (let k = 0; k < 900; k++) { const p0 = { ...c.pos }; __caca.quadro(1000 / 60); if (k % 8 === 0) await new Promise((r) => setTimeout(r));
    const ev = T.ev.splice(0).map((x) => x[1]).filter((x) => /mira|golpe|rota|acerto/.test(x)); const vivo = !!T.bicho(1);
    if (!vivo && c.miraFinalId) { sem++; if (c.emRota()) semRota++; if (c._perseguindo) { semPer++; andou += Math.hypot(c.pos.x - p0.x, c.pos.y - p0.y) / 32; } }
    if (ev.length) out.push(`${(k / 60).toFixed(2)}s vivo=${vivo} ${ev.join(' ')}`); }
  return { quadrosComMarcaSemBicho: sem, emRota: semRota, perseguindoNinguem: semPer, metrosPerseguindoNinguem: andou, out }; });
console.log(JSON.stringify(r, null, 1));
await fim(j);
