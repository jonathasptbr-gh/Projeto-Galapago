// R2-1 com SOBREVIVÊNCIA: sede gasta em 20 s com o dedo parado depois de chegar, contra 20 s sem dedo. ESPERADO: quase igual.
import { abrir } from './base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(1000);
const sede = () => j.ev(() => JSON.parse(__GALAPAGO__.registro()).sobrevivencia).then((s) => [s.sede, s.fome, s.sono]);
const N = +(process.argv[3] ?? 6);
for (const segura of [false, true]) {
  await j.toca('touchStart', [[206, 600, 1]]); for (let k = 1; k <= N; k++) { await j.toca('touchMove', [[206 + k * 4, 600 - k * 8, 1]]); await j.passar(17); }
  const m = await j.ev(() => __GALAPAGO__.corpo.totalTraco() / 32);
  if (!segura) await j.toca('touchEnd', []);
  await j.amostrar(8000, 33); const s0 = await sede(), a = await j.amostrar(20000, 33), s1 = await sede(); let d = 0, g = 0; for (let i = 1; i < a.length; i++) { d += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); const q = a[i][2] - a[i - 1][2]; g += Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); }
  console.log(segura ? 'dedo na tela' : 'dedo solto  ', 'traço', m.toFixed(1), 'm; em 20 s: andou', d.toFixed(1), 'm, girou', (g * 57.3).toFixed(0), 'graus; [sede,fome,sono]', s0, '→', s1);
  if (segura) await j.toca('touchEnd', []); await j.amostrar(1500, 33); }
console.log(j.erros); await j.fechar(); process.exit(0);
