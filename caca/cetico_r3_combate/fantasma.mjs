import { abrir, fim } from '../r3_combate/base.mjs';
// Herbívoro posto em fuga pelo tiro; traço feito até ele. Passo a passo: some, e a marca do fim do traço? Conta também o anel desenhado.
const j = await abrir({ semente: +(process.argv[2] ?? 13), pref: { 'galapago-hab-fogo': '1' } }); const i = +(process.argv[3] ?? 2); await j.passar(1000);
await j.ev((b) => T.clicar(b), i === 2 ? 'chamarHerbivoro' : 'chamarCarnivoro'); await j.passar(200);
for (let k = 0; k < 10 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); k++) { await j.tocarBicho(i); await j.passar(400); }
await j.toqueEm(20, 440); let esp = i === 2 ? 'herbivoro' : 'carnivoro';
for (let k = 0; k < 60; k++) { await j.passar(50); const c = (await j.perigo()).c[esp]; if (c?.estado === 'fugir') break; }
await j.passar(+(process.argv[4] ?? 1500)); await j.eventos(); const r = await j.tracarAte(i, 240, 300, 16);
console.log('ponta do traço a', r?.d, 'm dele | mira final', await j.ev(() => __GALAPAGO__.corpo.miraFinalId));
console.log(JSON.stringify(await j.ev(async (i) => { const g = __GALAPAGO__, c = g.corpo; let some = null, fimRota = null, sem = 0, per = 0, m = 0, reta = null; const ev = [];
  for (let k = 0; k < 900; k++) { const a = { x: c.pos.x, y: c.pos.y }, o = { ...g.origem }; __caca.quadro(1000 / 60); if (k % 8 === 0) await new Promise((r) => setTimeout(r));
    const d = Math.hypot(c.pos.x / 32 + g.origem.x - a.x / 32 - o.x, c.pos.y / 32 + g.origem.y - a.y / 32 - o.y); const vivo = !!T.bicho(i);
    if (!vivo && some === null) some = k / 60; if (!c.emRota() && fimRota === null) { fimRota = k / 60; reta = 0; }
    if (!vivo && c.miraFinalId) { sem++; if (c._perseguindo) { per++; m += d; } }
    for (const x of T.ev.splice(0)) if (/mira|golpe|rota:fim|acerto/.test(x[1])) ev.push((k / 60).toFixed(2) + ' ' + x[1]); }
  return { some, fimRota, quadrosMarcaSemBicho: sem, perseguindo: per, metros: +m.toFixed(2), ev }; }, i))); await fim(j);
