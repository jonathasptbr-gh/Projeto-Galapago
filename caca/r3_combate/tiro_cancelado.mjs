import { abrir, fim } from './base.mjs';
// FOGO ligado: toca para atirar e, durante a carga (0,5 s), sai andando pelo traço (ou segura). Quanto de fome sai e quantos tiros saem.
const j = await abrir({ semente: 7, pref: { 'galapago-hab-fogo': '1' } });
await j.passar(1000);
const novo = async () => { await j.ev(() => T.clicar('chamarCarnivoro')); await j.passar(200); await j.ev(() => { if (__GALAPAGO__.corpo.marcaId !== 'reativo:1') return 0; }); for (let i = 0; i < 6 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { await j.tocarBicho(1); await j.passar(400); } await j.eventos(); };
const fome = () => j.ev(() => JSON.parse(__GALAPAGO__.registro()).sobrevivencia.fome);
const caso = async (nome, f) => { await j.ev(() => T.clicar('reporNecessidades')); await novo(); const a = await fome(); await f(); await j.passar(1500); const ev = (await j.eventos()).map((x) => x[1]); const b = await fome();
  console.log(nome, '| fome', a, '->', b, '| tiros disparados', ev.filter((e) => e === 'tiro:disparo').length, '| cargas', ev.filter((e) => e === 'carga:on').length, '|', ev.join(' ')); };
await caso('toque e espera', async () => { await j.toqueEm(20, 440); await j.passar(1200); });
await caso('nada (só o tempo)', async () => { await j.passar(1200); });
for (const atraso of [350, 500, 650]) await caso(`toque e traço ${atraso} ms depois`, async () => { await j.toqueEm(20, 440); await j.passar(atraso);
  await j.toque('touchStart', [[120, 300, 1]]); for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[120 - k * 8, 300 + k * 8, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(900); });
await caso('toque e segurar', async () => { await j.toqueEm(20, 440); await j.passar(200); await j.toque('touchStart', [[120, 420, 1]]); await j.passar(700); await j.toque('touchEnd', []); await j.passar(400); });
await caso("toque e espera (2)", async () => { await j.toqueEm(20, 440); await j.passar(1200); });
await fim(j);
