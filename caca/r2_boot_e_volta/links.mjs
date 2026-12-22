import { abrir as a } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs'; import { est, curto } from './apoio.mjs';
const base = await servir();
for (const q of process.argv.slice(2)) {
  const j = await a({ base, semente: q.split('&')[0], query: q.split('&').slice(1).join('&') }).catch((e) => ({ mau: String(e).slice(0, 150) }));
  if (j.mau) { console.log(q, 'FALHOU', j.mau); continue; }
  await j.toque('touchStart', [[120, 240, 1]]); for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[120 + k * 8, 240 - k * 15, 1]]); await j.passar(33); } await j.toque('touchEnd', []); const e0 = await est(j); await j.passar(4000, 33); const e1 = await est(j);
  console.log(q, curto(e0), 'andou', Math.hypot(e1.x - e0.x, e1.z - e0.z).toFixed(2), await j.ev(() => location.search), j.erros.slice(0, 2)); await j.fechar();
}
process.exit(0);
