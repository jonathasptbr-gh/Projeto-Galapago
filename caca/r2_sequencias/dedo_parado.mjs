// R2-1: traço normal e o dedo fica na tela depois que ela chega. ESPERADO: chega ao fim e para (0 m/s, olhar parado). node dedo_parado.mjs [semente] [remendo 0|1] [passos do dedo]
import { abrir } from './base.mjs';
const [sem, rem, N] = [+(process.argv[2] ?? 42), process.argv[3] === '1', +(process.argv[4] ?? 20)];
const j = await abrir({ semente: sem, largura: 412, altura: 915 });
// remendo de prova: o traço já terminado, sem ponto novo, não é adotado de novo
if (rem) await j.ev(() => { const c = __GALAPAGO__.corpo, v = c.tracar.bind(c); let n = 0; c.tracar = (p, m, i, a) => { if (!i && !c.emRota() && p.length === n) return 'fim'; n = p.length; return v(p, m, i, a); }; });
await j.passar(1000);
const res = (n, a) => { let and = 0, giro = 0; for (let i = 1; i < a.length; i++) { and += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); const d = a[i][2] - a[i - 1][2]; giro += Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); } const L = Math.hypot(a.at(-1)[0] - a[0][0], a.at(-1)[1] - a[0][1]); console.log(n.padEnd(26), 'andou', and.toFixed(2), 'm, deslocou', L.toFixed(2), 'm, girou', (giro * 57.3).toFixed(0), 'graus, emRota', a.at(-1)[3], 'voltas ao começo da rota', a.filter((x, i) => i && x[4] < a[i - 1][4] - 5).length); };
await j.toca('touchStart', [[206, 600, 1]]);
for (let k = 1; k <= N; k++) { await j.toca('touchMove', [[206 + k * 4, 600 - k * 8, 1]]); await j.passar(17); }
console.log('traço de', (await j.ev(() => __GALAPAGO__.corpo.totalTraco() / 32)).toFixed(1), 'm');
await j.amostrar(+(process.argv[5] ?? 15000)); // tempo de sobra para chegar (em 0,35×)
for (let s = 0; s < 4; s++) res(`dedo parado, +${s} s`, await j.amostrar(1000));
await j.toca('touchEnd', []); res('no 1º s depois de soltar', await j.amostrar(1000)); res('no 2º s', await j.amostrar(1000));
console.log(j.erros); await j.fechar(); process.exit(0);
