import { abrir, fim } from './base.mjs';
// Ela deitada (DORMINDO, ou APAGADA de sono com "apagada") e o caçador marcado encosta. Esperado: quem dorme não luta.
const apagada = process.argv[2] === 'apagada';
const j = await abrir({ semente: +(process.argv[3] ?? 7) });
await j.ev(() => T.clicar('motivoTeste')); await j.passar(500); // FOME: ele vem até ela
if (!apagada) { await j.ev(() => T.clicar('baixarFomeSono')); const t = await j.ev(() => T.tela(__GALAPAGO__.corpo.pos)); await j.toqueEm(...t); await j.passar(500); }
await j.ev(() => T.clicar('chamarCarnivoro')); await j.passar(200);
for (let i = 0; i < 12 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { await j.tocarBicho(1); await j.passar(400); } console.log('marcado:', await j.ev(() => __GALAPAGO__.corpo.marcaId));
if (apagada) await j.ev(() => { T.clicar('zerarTrecho'); T.clicar('zerarTrecho'); T.clicar('zerarTrecho'); T.clicar('reporNecessidades'); });
if (apagada) await j.ev(() => { T.clicar('zerarTrecho'); T.clicar('zerarTrecho'); T.clicar('zerarTrecho'); });
await j.passar(300);
let ant = null;
for (let k = 0; k < 70; k++) { await j.passar(200, 33); const p = await j.perigo(); const c = p.c.carnivoro; const e = (await j.eventos()).map((x) => x[1]);
  const s = `dormindo ${p.s.dormindo} apagada ${p.s.apagada} | caçador ${c ? c.estado + ' vida ' + c.vida + ' atq ' + c.ataque : 'morto'}`;
  if (s !== ant) console.log((k * 0.2).toFixed(1) + 's', s, '| fome', p.s.fome, 'vida', p.s.vida, 'sono', p.s.sono, e.join(' ')); ant = s; if (!c) break; }
await fim(j);
