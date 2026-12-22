import { abrir, fim } from '../r3_combate/base.mjs';
// Mesmo gesto (toque de tiro + traço) com o traço DURANTE a carga e DEPOIS do disparo; e com FOGO desligada.
for (const fogo of ['1', '0']) { const j = await abrir({ semente: 13, pref: { 'galapago-hab-fogo': fogo } }); await j.passar(1000);
  const fome = () => j.ev(() => T.reg().sobrevivencia.fome);
  for (const atraso of [400, 1100]) { await j.ev(() => { T.clicar('reporNecessidades'); T.clicar('chamarHerbivoro'); }); await j.passar(200);
    for (let i = 0; i < 8 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { await j.tocarBicho(2); await j.passar(400); }
    await j.eventos(); const a = await fome(); await j.toqueEm(30, 430); await j.passar(atraso);
    await j.toque('touchStart', [[240, 300, 1]]); for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[240 - k * 8, 300 + k * 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(1200);
    const e = (await j.eventos()).map((x) => x[1]); console.log(`FOGO ${fogo} | traço ${atraso} ms depois | fome ${a} -> ${await fome()} | disparos ${e.filter((x) => x === 'tiro:disparo').length} | ${e.join(' ')}`); }
  await j.fechar().catch(() => {}); if (fogo === '1') { continue; } process.exit(0); }
