// B75, regressão: duas ou três árvores com vão por onde ela passa. Rodeando, ela segue a parede da árvore em que
// encostou por último, e não a da que tapa o traço: dá voltas nela, anda 14 m e para no aberto com a rota no meio.
// ESPERADO: ela chega (o corpo de antes, 410397fe, chega). OBTIDO: em parte dos traços ela para longe do fim e não sai mais.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe, distanciaAoEixo, type Colisor } from '../../src/sim/contato';
import { colisoresDe as colisoresDeV } from '../../../caca/r5_codigo_novo/velho_contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Corpo as CorpoV } from '../../../caca/r5_codigo_novo/velho_corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32, H = 1 / 60, N = Number(process.env.N ?? 1500);
type V = { x: number; y: number };
const rodar = (K: any, m: Mundo, pts: V[], s: number, corre: boolean) => {
  const c = new K(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { ...pts[0] }; c.tracar(pts, m, true, []);
  let t = 0, and = 0, parado = 0, seg = false;
  for (; t < 30 && c.emRota() && parado < 180; t += H) { if (corre && !seg && t > .1) { c.comandar({ acao: 'segurar', pontos: [] } as never, m, []); seg = true; } c.energia = 1; const q = c.pos; c.passo(H, m, []); const d = Math.hypot(c.pos.x - q.x, c.pos.y - q.y); and += d / P; parado = d < 1e-3 ? parado + 1 : 0; }
  const f = pts[pts.length - 1]; return { preso: c.emRota(), t, and, falta: Math.hypot(c.pos.x - f.x, c.pos.y - f.y) / P, pos: c.pos };
};
for (const [nome, qtd, forma] of [['duas árvores, traço reto', 2, 'reto'], ['duas árvores, traço em curva', 2, 'curva'], ['três árvores, traço em curva', 3, 'curva'], ['três árvores, traço em laço', 3, 'laco'], ['duas árvores, traço que vai e volta', 2, 'volta'], ['três árvores, traço que vai e volta', 3, 'volta']] as const) it(nome, () => {
  const R = new Rng(11), r = (a: number, b: number) => a + R.next() * (b - a);
  let n = 0, velho = 0, novo = 0, falta = 0, and = 0; const ex: string[] = [];
  while (n < N) {
    const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] }, terrenos as unknown as Terrenos);
    const sol: Colisor[] = []; while (sol.length < qtd) { const raio = r(.25, .55), k = { x: r(18, 22) * P, y: r(18, 22) * P }; if (sol.every((q) => Math.hypot(q.a.x - k.x, q.a.y - k.y) > q.raio + raio * P + .1 * P)) sol.push({ tipo: 'arvore', a: k, b: { ...k }, raio: raio * P, altura: 99 }); }
    let h = r(0, 6.283); const L = r(6, 11), gira = forma === 'reto' ? 0 : forma === 'curva' || forma === 'volta' ? r(-.09, .09) : (R.next() < .5 ? 1 : -1) * 6.6 / (L / .2);
    let p = { x: r(16, 24) * P, y: r(16, 24) * P }; const pts = [p]; for (let q = 0; q < L / .2; q++) { h += gira; if (forma === 'volta' && q === Math.floor(L / .2 * .6)) h += 3.1416 + r(-.25, .25); p = { x: p.x + Math.cos(h) * .2 * P, y: p.y + Math.sin(h) * .2 * P }; pts.push(p); }
    const perto = (q: V, f: number) => sol.some((k) => distanciaAoEixo(q, k) < k.raio + f * P);
    if (perto(pts[0], .6) || perto(p, .6) || !pts.some((q) => perto(q, .2)) || pts.some((q) => q.x < 3 * P || q.y < 3 * P || q.x > 37 * P || q.y > 37 * P)) continue;
    colisoresDe(m).definir('arvores', sol); colisoresDeV(m).definir('arvores', sol); colisoresDe(m).definir('flora', []); colisoresDeV(m).definir('flora', []);
    n++; const v = rodar(CorpoV, m, pts, n, false), a = rodar(Corpo, m, pts, n, false);
    if (v.preso) velho++; if (a.preso) { novo++; falta += a.falta; and += a.and; if (ex.length < 2 && !v.preso) ex.push(`  ex.: parou a ${a.falta.toFixed(1)} m do fim depois de andar ${a.and.toFixed(1)} m (antes chegava em ${v.t.toFixed(1)} s); árvores ${sol.map((k) => `${(k.a.x / P).toFixed(2)},${(k.a.y / P).toFixed(2)} r ${(k.raio / P).toFixed(2)}`).join(' | ')}; ela em ${(a.pos.x / P).toFixed(2)},${(a.pos.y / P).toFixed(2)}`); }
  }
  console.log(`${nome}: ${n} traços; não chegam: antes ${velho}, agora ${novo} (ESPERADO 0); em média param a ${(falta / Math.max(novo, 1)).toFixed(1)} m do fim, após ${(and / Math.max(novo, 1)).toFixed(1)} m\n${ex.join('\n')}`);
  expect(novo).toBe(0);
}, 110_000);
