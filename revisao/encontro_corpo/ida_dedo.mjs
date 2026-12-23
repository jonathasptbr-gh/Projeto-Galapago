// O dedo ficou na tela no fim do traço; vem a fome e ela vai ao fruto sozinha. Ela chega? Controle: o mesmo, soltando o dedo.
import { abrir, save } from './apoio.mjs';
const sem = +(process.argv[2] ?? 42), dia = +(process.argv[3] ?? 63);
for (const solta of [false, true]) {
  const j = await abrir(sem, save(sem, { fome: .9 }, {}, dia * 86400 + 9 * 3600)); await j.passar(500);
  await j.toque('touchStart', [[150, 330, 1]]); for (let i = 1; i <= 8; i++) { await j.toque('touchMove', [[150 + i * 3, 330 - i * 5, 1]]); await j.passar(33); }
  if (solta) await j.toque('touchEnd', []);
  await j.passar(4000, 33); await j.ev(() => { clic('baixarFomeSono'); EV.splice(0); });
  let idas = 0, ant = null, and = 0, p = await j.ev(() => P()), comeu = null;
  for (let k = 0; k < 60; k++) { await j.passar(500, 33); const e = await j.ev(() => { const s = S(); return { ida: s.ida, alvo: s.instintoAlvo && 1, p: P(), rota: __GALAPAGO__.corpo.emRota(), comeu: s.comeu, av: aviso(), novas: EV.splice(0).filter((x) => x === 'rota:nova').length }; }); idas += e.novas; and += Math.hypot(e.p[0] - p[0], e.p[1] - p[1]); p = e.p; if (e.comeu?.fruta && comeu === null) { comeu = (k + 1) * .5; break; } if (k < 6) console.log(solta ? 'solto' : 'dedo ', (k + 1) * .5, JSON.stringify(e).slice(0, 230)); }
  console.log(`== ${solta ? 'SOLTOU' : 'DEDO NA TELA'}: comeu em ${comeu} s; rotas novas ${idas}; andou ${and.toFixed(1)} m`); await j.fechar();
}
process.exit(0);
