// CÉTICO CORPO-2: bote contra parede. Contrafactual: alvoDoBote também recua por sobeDemais.
import { expect, test } from 'vitest';
import { distance, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { Mundo, SUPERFICIE } from '../../src/sim/mundo';
import { cena, DT, livre, novoCorpo, PX } from './corpo_apoio';
const SEM = (process.env.SEM ?? '5,99').split(',').map(Number), N = Number(process.env.N ?? 150);
test('bote', () => {
  MONTANHA.ligada = true; const R: any = {}, ex: string[] = [];
  const orig = Mundo.prototype.alvoDoBote;
  for (const s of SEM) { const mt = primeiraMontanha(s);
    for (const [X, Z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260], [mt.cumes[0].x, mt.cumes[0].z], [mt.x + 260, mt.z + 200]]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const modo of ['real', 'conserto']) {
        (m as any).alvoDoBote = modo === 'real' ? orig : function (this: Mundo, o: Vec2, mira: Vec2, a: number) { const r = orig.call(this, o, mira, a); return this.sobeDemais(o, r) ? this.pouso(o, r, distance(o, r), SUPERFICIE) : r; };
        for (let k = 0; k < N; k++) {
          const r = new Rng(s * 31337 + k), p = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX }, b = novoCorpo(c, p) as any;
          if (!livre(b, m, p)) continue; const a = r.range(0, 6.283); b.olhar = { x: Math.cos(a), y: Math.sin(a) };
          const o = (R[modo] ??= { botes: 0, puxada: 0, puxadaSobe: 0, max: 0, naParede: 0, fundoNaParede: 0, andou: 0, noLugar: 0 });
          b.comandar({ acao: 'pular' }, m); o.botes++; const de = { ...p }; let dentroQ = 0, T = 0, h = 0;
          while ((b.noAr() || T === 0) && T < 6) { const an = { ...b.pos }; b.passo(DT, m); T += DT;
            if (b.noAr()) { const enterra = m.apoioEm(b.pos) - m.apoioEm(de) - b.z / PX; if (m.falesiaEm(b.pos) && enterra > 0) { dentroQ++; } h = Math.max(h, m.apoioEm(b.pos) - m.apoioEm(de)); }
            else { const d = distance(an, b.pos) / PX; if (d > 0.5) { o.puxada++; if (m.sobeDemais(de, b._boteAte)) o.puxadaSobe++; o.max = Math.max(o.max, d); if (modo === 'real' && ex.length < 8) ex.push(`s${s} k${k} puxada ${d.toFixed(2)} u; alvo ${(m.apoioEm(b._boteAte) - m.apoioEm(de)).toFixed(1)} u acima; ${dentroQ} quadros na face; maior chão sob ela no voo +${h.toFixed(1)} u`); } } }
          if (dentroQ > 0) o.naParede++; o.fundoNaParede += dentroQ; o.andou += distance(b.pos, de) / PX; if (distance(b.pos, de) < 8) o.noLugar++;
        }
      } } }
  for (const k in R) { R[k].andou = +(R[k].andou / R[k].botes).toFixed(2); console.log(k, JSON.stringify(R[k])); } console.log(ex.join('\n')); expect(1).toBe(1);
}, 3e6);
