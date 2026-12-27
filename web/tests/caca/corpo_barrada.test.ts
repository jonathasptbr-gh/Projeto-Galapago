// CORPO: barrada numa quina de falésia com o traço livre logo à frente. Controle: o MESMO resto do traço, redesenhado dali, anda?
import { expect, test } from 'vitest';
import { distance, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { cena, DT, livre, novoCorpo, PX, SUPERFICIE } from './corpo_apoio';
const SEM = (process.env.SEM ?? '42,7,1,2024').split(',').map(Number), N = Number(process.env.N ?? 60);
function traco(r: Rng, p: Vec2): Vec2[] {
  const n = 30 + Math.floor(r.next() * 90), t = [{ ...p }]; let a = r.range(0, 6.283), g = 0;
  for (let i = 0; i < n; i++) { g = g * 0.9 + r.range(-0.05, 0.05); a += g; const u = t[t.length - 1]; t.push({ x: u.x + Math.cos(a) * 6, y: u.y + Math.sin(a) * 6 }); }
  return t;
}
test('barrada com o traço livre à frente', () => {
  MONTANHA.ligada = true;
  let tracos = 0, barradas = 0, livres = 0, retoma = 0, reta = 0; const ex: string[] = [], dist: number[] = [];
  for (const s of SEM) {
    const mt = primeiraMontanha(s);
    for (const [X, Z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260], [mt.cumes[0].x, mt.cumes[0].z], [mt.x + 260, mt.z + 200]]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const [porte, vel] of [[1, 1], [0.5, 0.7]]) for (let k = 0; k < N; k++) {
        const r = new Rng(s * 1000 + k * 7 + Math.round(porte * 10)), p0 = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX };
        const b = novoCorpo(c, p0, porte); b.fatorVelocidade = vel; b.rng = new Rng(k + 1);
        if (!livre(b, m, p0) || !b.tracar(traco(r, p0), m, true).startsWith('ok')) continue;
        b.dedoNoTraco = false; tracos++;
        let ref = { ...b.pos }, refT = 0, T = 0;
        for (; T < 90 && b.emRota(); T += DT) { b.passo(DT, m); if (distance(b.pos, ref) > 12) { ref = { ...b.pos }; refT = T; } if (T - refT > 20) break; }
        if (!b.emRota() || T - refT <= 20) continue;
        barradas++;
        const mc = b._mundoDoPasso(m); let onde = -1;
        for (let d = 8; d <= 64 && b.rotaT + d + 96 < b.totalRota; d += 4) {
          const p = b._pontoEmRota(b.rotaT + d);
          let ok = distance(p, b.pos) > 6 && !b._ocupado(p, mc) && mc.caminhoLivre(b.pos, p, SUPERFICIE);
          for (let q = 0; ok && q < 96; q += 12) ok = mc.caminhoLivre(b._pontoEmRota(b.rotaT + d + q), b._pontoEmRota(b.rotaT + d + q + 12), SUPERFICIE);
          if (ok) { onde = d; break; }
        }
        if (onde < 0) continue;
        livres++; dist.push(onde / PX);
        // o resto do traço, a partir do ponto livre, como quem o redesenha dali
        const resto: Vec2[] = [{ ...b.pos }]; for (let q = b.rotaT + onde; q <= b.totalRota; q += 6) resto.push(b._pontoEmRota(q));
        const b2 = novoCorpo(c, b.pos, porte); b2.fatorVelocidade = vel; b2.tracar(resto, m, true); b2.dedoNoTraco = false;
        let longe = 0; for (let t = 0; t < 20 && b2.emRota(); t += DT) { b2.passo(DT, m); longe = Math.max(longe, distance(b2.pos, b.pos)); }
        if (longe > 64) retoma++;
        if (ex.length < 12) ex.push(`s${s} porte ${porte} k${k}: parada 20 s em (${(c.ox + b.pos.x / PX).toFixed(2)}, ${(c.oz + b.pos.y / PX).toFixed(2)}), traço ${(b.rotaT / PX).toFixed(1)}/${(b.totalRota / PX).toFixed(1)} u, livre ${(onde / PX).toFixed(1)} u adiante; redesenhado dali anda ${(longe / PX).toFixed(1)} u | desvios ${b._desvios} contorno ${b._alvoVisivel(b.pos, mc).contorno}`);
      }
    }
  }
  console.log(`traços ${tracos} | barradas (20 s sem sair) ${barradas} | com reta livre até o traço a menos de 2 u adiante e 3 u de traço livre depois ${livres} | dessas, o mesmo resto redesenhado anda > 2 u: ${retoma}\n` + ex.join('\n')); void reta;
  expect(tracos).toBeGreaterThan(100);
}, 3_000_000);
