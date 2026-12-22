// R2SEQ-1 (cético): toque real; modos: parado | treme (±1 px) | solta (controle: dedo sai ao fim do traço). ESPERADO: depois de chegar, 0 m/s.
import { abrir } from '../r2_sequencias/base.mjs';
const [sem, modo, dx] = [+process.argv[2], process.argv[3], +(process.argv[4] ?? -3)];
const j = await abrir({ semente: sem, largura: 390, altura: 780 }); await j.passar(1500);
let x = 200, y = 560; await j.toca('touchStart', [[x, y, 1]]); await j.passar(33);
for (let k = 0; k < 14; k++) { x += dx; y -= 7; await j.toca('touchMove', [[x, y, 1]]); await j.passar(33); }
if (modo === 'solta') await j.toca('touchEnd', []);
let cheg = -1;
for (let s = 0; s < 18; s++) { const a = [];
  for (let q = 0; q < 4; q++) { if (modo === 'treme') await j.toca('touchMove', [[x + (q % 2), y, 1]]); a.push(...await j.amostrar(250)); }
  let d = 0, g = 0, re = 0; for (let i = 1; i < a.length; i++) { d += Math.hypot(a[i][0] - a[i-1][0], a[i][1] - a[i-1][1]); g += Math.abs(Math.atan2(Math.sin(a[i][2]-a[i-1][2]), Math.cos(a[i][2]-a[i-1][2]))); if (a[i][4] < a[i-1][4] - 5) re++; }
  if (cheg < 0 && (re || !a.at(-1)[3])) cheg = s;
  console.log(sem, modo, `s${s}`, 'andou', d.toFixed(2), 'm giro', (g*57.3).toFixed(0), 'recomeços', re, 'rota', a.at(-1)[3]);
  if (cheg >= 0 && s >= cheg + 3) break; }
console.log(j.erros); await j.fechar(); process.exit(0);
