import { abrir, fim } from '../r3_combate/base.mjs';
// Herbívoro, FOGO desligada: golpe do fim do traço antes e depois do rosnado. Espia que tipo de golpe chega ao caçador pela vida.
const j = await abrir({ semente: +(process.argv[2] ?? 13) }); const i = +(process.argv[3] ?? 2), esp = i === 2 ? 'herbivoro' : 'carnivoro', bt = i === 2 ? 'chamarHerbivoro' : 'chamarCarnivoro';
await j.passar(1000);
for (const rosna of [false, true]) {
  await j.ev((b) => T.clicar(b), bt); await j.passar(300);
  if (rosna) { for (let k = 0; k < 6 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); k++) { await j.tocarBicho(i); await j.passar(400); } await j.toqueEm(20, 440); await j.passar(1200); console.log('toque:', (await j.eventos()).map((x) => x[1]).join(' ')); }
  await j.eventos(); let ok = false;
  for (let t = 0; t < 3 && !ok; t++) { await j.tracarAte(i); let a = (await j.perigo());
    for (let k = 0; k < 120; k++) { await j.passar(100); const b = await j.perigo(); const e = (await j.eventos()).map((x) => x[1]).filter((x) => !x.startsWith('rota'));
      if (e.some((x) => /batida|golpe_final/.test(x))) { const c0 = a.c[esp], c = b.c[esp]; console.log(rosna ? 'DEPOIS' : 'ANTES', 'marca de fogo', await j.ev(() => __GALAPAGO__.corpo.tiroComElemento), '| vida', c0?.vida, '->', c?.vida, '|', c0?.estado, '->', c?.estado, '| fome dela', a.s.fome, '->', b.s.fome, '|', e.join(' ')); if (e.some((x) => /golpe_final/.test(x))) { ok = true; break; } } a = b; if (await j.ev(() => !__GALAPAGO__.corpo.emRota() && !__GALAPAGO__.corpo.miraFinalId)) break; } }
  if (!ok) console.log(rosna, 'sem golpe final');
}
await fim(j);
