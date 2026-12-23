// O dedo ainda desenhando enquanto ela anda: devagar (ela alcança o dedo), com sólidos em volta, com bicho no caminho.
// Imprime medidas; roda igual na `base` e na `atual`.
import { it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
const PX = 32, DT = 1 / 60;
type V = { x: number; y: number };
const d = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y);
function campo(arv: Colisor[] = []) { const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 60 }, () => ','.repeat(60)), objetos: [] } as never, terrenosJson as unknown as Terrenos); colisoresDe(m).definir('arvores', arv); colisoresDe(m).definir('flora', []); return m; }
const novo = (s: number, em: V) => { const c = new Corpo(acoesJson as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { ...em }; return c; };
/** dedo a `v` m/s pelos cantos `via`; escala = câmera lenta. */
function vivo(c: Corpo, m: Mundo, via: V[], v: number, alvos: any[] = [], extra = 20, lenta = 0.35) {
  const pts: V[] = [{ ...via[0] }]; let seg = 1, p = { ...via[0] }, parada = 0, quadros = 0, novas = 0, batidas = 0, and = 0, gira = 0, ant: V | null = null, t = 0, trancos = 0, velAnt = 0;
  for (; ;) {
    let falta = v * DT * PX; const tem = seg < via.length;
    while (falta > 0 && seg < via.length) { const r = d(p, via[seg]); if (r <= falta) { p = { ...via[seg++] }; falta -= r; } else { p = { x: p.x + (via[seg].x - p.x) / r * falta, y: p.y + (via[seg].y - p.y) / r * falta }; falta = 0; } }
    if (tem) pts.push({ ...p });
    c.tracar(pts, m, pts.length === 2, alvos);
    const q = { ...c.pos }; c.passo(DT * (tem ? lenta : 1), m, alvos); const e = c.drenarEventos();
    for (const x of e) { if (x === 'rota:nova') novas++; if (x.startsWith('batida:')) batidas++; }
    const g = d(c.pos, q), vel = g / PX / (DT * (tem ? lenta : 1)); and += g; if (tem) { quadros++; if (t > 0.5 && g < 0.01) parada++; if (t > 0.5 && velAnt > 1 && vel < velAnt * 0.6) trancos++; }
    velAnt = vel;
    if (g > 0.02) { const h = { x: (c.pos.x - q.x) / g, y: (c.pos.y - q.y) / g }; if (ant && h.x * ant.x + h.y * ant.y < -0.2) gira++; ant = h; }
    t += DT; if (!tem && !c.emRota() && !c.emInercia()) break; if (!tem && (extra -= DT) < 0) return { sem: true, parada, quadros, novas, batidas, and, gira, fim: d(c.pos, via[via.length - 1]) / PX, trancos };
  }
  return { sem: false, parada, quadros, novas, batidas, and, gira, fim: d(c.pos, via[via.length - 1]) / PX, trancos };
}
const m2 = (x: number, y: number): V => ({ x: x * PX, y: y * PX });
it('1: dedo devagar, ela alcança o dedo', () => {
  for (const v of [0.4, 0.8, 1.2, 2, 4]) { let par = 0, qd = 0, nov = 0, gi = 0, fim = 0, tr = 0; const N = 20; for (let s = 1; s <= N; s++) { const r = new Rng(s), via = [m2(30, 30), m2(30 + r.range(3, 6), 30 + r.range(-3, 3)), m2(30 + r.range(5, 9), 30 + r.range(-6, 6))]; const o = vivo(novo(s, via[0]), campo(), via, v); par += o.parada; qd += o.quadros; nov += o.novas; gi += o.gira; fim = Math.max(fim, o.fim); tr += o.trancos; }
    console.log(`DEDO ${v} m/s: quadros parada ${(100 * par / qd).toFixed(1)} %; rotas novas por traço ${(nov / N).toFixed(1)}; inversões ${(gi / N).toFixed(2)}; trancos (queda >40% da velocidade num quadro) ${(tr / N).toFixed(1)}; pior distância do fim ${fim.toFixed(2)} m`); }
});
it('2: bicho no caminho do dedo devagar: batidas por traço', () => {
  for (const v of [0.4, 0.8, 1.2, 2, 4]) { const n: number[] = []; for (let s = 1; s <= 20; s++) { const via = [m2(30, 30), m2(38, 30)], a = [{ id: 'reativo:1', pos: m2(34, 30.2), raio: 16, tipo: 'reativo', travavel: true, vel: { x: 0, y: 0 }, base: m2(34, 30.2), hp: 1 }]; const o = vivo(novo(s, via[0]), campo(), via, v, a as any); n.push(o.batidas); } console.log(`BATIDAS com o dedo a ${v} m/s: ${n.join(',')}`); }
});
it('3: sólidos em volta, dedo vivo, vários ritmos: rota sem fim em 20 s depois do dedo parar', () => {
  for (const [dens, v] of [[10, 1.5], [10, 6], [25, 1.5], [25, 6]] as const) { let sem = 0, longe = 0; const N = 150, ex: number[] = []; for (let s = 1; s <= N; s++) { const r = new Rng(s * 7 + dens), arv: Colisor[] = []; for (let k = 0; k < dens; k++) { const a = m2(r.range(20, 40), r.range(20, 40)); if (d(a, m2(30, 30)) < 1.2 * PX) continue; arv.push({ tipo: r.next() < 0.6 ? 'arvore' : 'pedra', a, b: { ...a }, raio: r.range(0.2, 0.5) * PX, altura: 5 } as Colisor); }
      const via = [m2(30, 30)]; for (let k = 0; k < 2 + (s % 3); k++) via.push(m2(r.range(22, 38), r.range(22, 38))); const o = vivo(novo(s, via[0]), campo(arv), via, v); if (o.sem) { sem++; ex.push(s); } else if (o.fim > 2) longe++; }
    console.log(`SÓLIDOS ${dens}, dedo ${v} m/s: ${N} traços; sem fim ${sem} (${ex.slice(0, 6)}); acabou a mais de 2 m do fim ${longe}`); }
});
