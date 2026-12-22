// Correndo com ÁGUA (corrida travada, dedo já solto), a TROCA DA LUA abre o painel e pausa o jogo.
// ESPERADO: pausada, a fome não muda e nenhuma água cai. Controle: a mesma cena com ÁGUA desligada.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
const base = await servir(); const semente = Number(process.argv[2] ?? 42);
for (const agua of (process.argv[4] ?? '1,0').split(',')) {
  const j = await abrir({ semente, base, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-agua': agua, 'galapago-hab-fogo': '0' } });
  await j.passar(500);
  const est = () => j.ev(() => { const g = __GALAPAGO__, s = JSON.parse(g.registro()).sobrevivencia, c = g.corpo; let soma = 0; const a = g.agua; const cx = Math.floor(c.pos.x / 32), cy = Math.floor(c.pos.y / 32); let perto = 0, n = 0; for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) { const v = a.agua[y * a.largura + x]; if (a.rios.has(y * a.largura + x)) continue; perto += v; if (v > .02) n++; } return { fome: +s.fome.toFixed(4), sede: +s.sede.toFixed(4), painel: s.painelLua, sprint: c.correndo(), rota: c.emRota(), aguaPerto_m3: +perto.toFixed(3), celulasMolhadas: n, prof: +a.agua[cy * a.largura + cx].toFixed(3), pos: [+(c.pos.x / 32).toFixed(2), +(c.pos.y / 32).toFixed(2)] }; });
  // traço longo, depois segurar (corre) e arrastar o mesmo dedo (trava) e soltar
  const sx = Number(process.argv[3] ?? -3), n1 = 30; const traco = async (id, n = n1) => { for (let k = 1; k <= n; k++) { await j.toque('touchMove', [[120 + k * sx, 300 - k * 6, id]]); await j.passar(17); } };
  await j.toque('touchStart', [[120, 300, 1]]); await traco(1); await j.toque('touchEnd', []); await j.passar(500);
  await j.toque('touchStart', [[120, 300, 2]]);
  for (let k = 0; k < 12; k++) { await new Promise((r) => setTimeout(r, 60)); await j.passar(60); }
  console.log(`ÁGUA=${agua} segurando`, JSON.stringify(await est()));
  await traco(2); await j.toque('touchEnd', []); await j.passar(200);
  const corre = await est(); console.log('dedo solto, correndo', JSON.stringify(corre));
  await j.ev(() => document.getElementById('pularLua').click()); await j.passar(100);
  const a = await est(); console.log('painel aberto ', JSON.stringify(a));
  await j.passar(20000); const b = await est(); console.log('20 s de pausa ', JSON.stringify(b));
  console.log(`>>> ÁGUA=${agua}: fome ESPERADO igual, OBTIDO ${a.fome} -> ${b.fome}; água em volta ${a.aguaPerto_m3} -> ${b.aguaPerto_m3}`);
  console.log(j.erros.slice(0, 2)); await j.fechar();
}
process.exit(0);
