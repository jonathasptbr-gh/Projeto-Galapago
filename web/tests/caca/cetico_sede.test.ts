// CÉTICO CORPO-3 + CORPO-5. Sede: as Necessidades reais zeradas; sementes novas. Barrada: contrafactual de zerar `_desvios`.
import { expect, test } from 'vitest';
import { distance, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { SUPERFICIE } from '../../src/sim/mundo';
import { cena, DT, livre, novoCorpo, PX } from './corpo_apoio';
const SEM = (process.env.SEM ?? '5,99').split(',').map(Number), N = Number(process.env.N ?? 40);
function traco(r: Rng, p: Vec2): Vec2[] {
  const n = 40 + Math.floor(r.next() * 90), t = [{ ...p }]; let a = r.range(0, 6.283), g = 0;
  for (let i = 0; i < n; i++) { g = g * 0.9 + r.range(-0.05, 0.05); a += g; const u = t[t.length - 1]; t.push({ x: u.x + Math.cos(a) * 6, y: u.y + Math.sin(a) * 6 }); }
  return t;
}
test('sede e barrada', () => {
  MONTANHA.ligada = true; const S: any = {}, B: any = { tracos: 0, paradas: 0, livrePerto: 0, comBote: 0, comZera: 0, comZeraChega: 0, desviosCheios: 0, redesenha: 0 }, ex: string[] = [];
  for (const s of SEM) { const mt = primeiraMontanha(s);
    for (const [X, Z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260], [mt.cumes[0].x, mt.cumes[0].z], [mt.x + 260, mt.z + 200]]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (let k = 0; k < N; k++) for (const seco of [false, true]) {
        const r = new Rng(s * 555 + k), p = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX }, b = novoCorpo(c, p) as any;
        if (!livre(b, m, p)) continue; if (seco) { b.bloqueio.pular = b.bloqueio.correr = true; b.fatorVelocidade = 0.6; }
        const t = traco(r, p); if (!b.tracar(t, m, true).startsWith('ok')) continue; b.dedoNoTraco = false; if (!seco) B.tracos++;
        let ref = { ...b.pos }, rt = 0, T = 0;
        for (; T < 60 && b.emRota() && T - rt < 8; T += DT) { b.passo(DT, m); for (const e of b.drenarEventos()) if (/^pulo:(degrau|obstaculo|encosta)/.test(e)) { const q = (seco ? 'zerada ' : 'cheia ') + e.split(':')[1]; S[q] = (S[q] ?? 0) + 1; } if (distance(b.pos, ref) > 12) { ref = { ...b.pos }; rt = T; } }
        if (seco || !b.emRota() || T - rt < 8) continue;
        B.paradas++; const mc = b._mundoDoPasso(m); let onde = -1;
        for (let d = 8; d <= 64 && b.rotaT + d + 64 < b.totalRota; d += 4) { const q = b._pontoEmRota(b.rotaT + d); if (distance(q, b.pos) > 6 && !b._ocupado(q, mc) && mc.caminhoLivre(b.pos, q, SUPERFICIE) && mc.caminhoLivre(q, b._pontoEmRota(b.rotaT + d + 64), SUPERFICIE)) { onde = d; break; } }
        if (onde < 0) continue; B.livrePerto++; if (b._desvios >= 36) B.desviosCheios++;
        const s0 = b.rotaT, dv = b._desvios, p0 = { ...b.pos };
        // conserto: esquece os desvios gastos uma vez e segue
        b._desvios = 0; b._desvioLado = 0; b._desvioAngulo = 0; b._desvioRef = 0; b._desvioInicioS = b.rotaT;
        for (let q = 0; q < 12 && b.emRota(); q += DT) b.passo(DT, m);
        const andou = distance(b.pos, p0) / PX; if (andou > 2) B.comZera++; if (!b.emRota()) B.comZeraChega++;
        ex.push(`s${s} k${k} (${(c.ox + p0.x / PX).toFixed(1)}, ${(c.oz + p0.y / PX).toFixed(1)}) traço ${(s0 / PX).toFixed(1)}/${(b.totalRota / PX).toFixed(1)} livre a ${(onde / PX).toFixed(1)} desvios ${dv}; zerando anda ${andou.toFixed(1)} u, rota ${b.emRota()}`);
      } } }
  console.log(JSON.stringify(S), JSON.stringify(B), '\n' + ex.slice(0, 12).join('\n')); expect(1).toBe(1);
}, 3e6);
