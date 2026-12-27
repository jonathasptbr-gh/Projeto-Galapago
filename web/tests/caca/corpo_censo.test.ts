import { expect, test } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import type { Vec2 } from '../../src/sim/vec';
import { cena, dentroDe, DT, livre, novoCorpo, PX } from './corpo_apoio';
const SEM = (process.env.SEM ?? '42,7').split(',').map(Number), N = Number(process.env.N ?? 60), V = Number(process.env.V ?? 0);
const FASES = [[1, 1], [0.5, 0.7]];
function traco(r: Rng, p: Vec2): Vec2[] {
  const n = 30 + Math.floor(r.next() * 90), t = [{ ...p }]; let a = r.range(0, 6.283), g = 0;
  for (let i = 0; i < n; i++) { g = g * 0.9 + r.range(-0.05, 0.05); a += g; const u = t[t.length - 1]; t.push({ x: u.x + Math.cos(a) * 6, y: u.y + Math.sin(a) * 6 }); }
  return t;
}
test('censo', () => {
  MONTANHA.ligada = true;
  const tot: Record<string, number> = {}, ex: string[] = [];
  const soma = (k: string, e = ''): void => { tot[k] = (tot[k] ?? 0) + 1; if (e && (tot[k] <= 6)) ex.push(`${k}: ${e}`); };
  for (const s of SEM) {
    const mt = primeiraMontanha(s), c0 = mt.cumes[0] as unknown as { x: number; z: number };
    const lugares: [string, number, number][] = [['origem', 0, 0], ['longe', 300, -260], ['pe', mt.x + 420, mt.z], ['encosta', mt.x - 200, mt.z + 120], ['encosta2', mt.x + 60, mt.z - 260], ['cume', c0?.x ?? mt.x, c0?.z ?? mt.z]];
    for (const [nome, X, Z] of lugares) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const [porte, vel] of FASES) for (let k = 0; k < N; k++) {
        const r = new Rng(s * 1000 + k * 7 + Math.round(porte * 10));
        const p0 = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX };
        const b = novoCorpo(c, p0, porte); b.fatorVelocidade = vel; b.rng = new Rng(k + 1);
        if (!livre(b, m, p0)) continue;
        const t = traco(r, p0);
        const correr = k % 3 === 0;
        const rot = `s${s} ${nome} porte ${porte} k${k}${correr ? ' correndo' : ''}`;
        if (!b.tracar(t, m, true).startsWith('ok')) { soma('curto'); continue; }
        b.dedoNoTraco = false; soma('tracos');
        if (correr) b.comandar({ acao: 'segurar' }, m);
        let T = 0, ref = { ...b.pos }, refT = 0, y = m.apoioEm(b.pos), dec = y, decP = { ...b.pos }, caiu = '';
        const onde = (): string => `${rot} t${T.toFixed(1)} em (${(c.ox + b.pos.x / PX).toFixed(2)}, ${(c.oz + b.pos.y / PX).toFixed(2)}) s ${b.rotaT.toFixed(0)}/${b.totalRota.toFixed(0)}`;
        while (b.emRota() && T < 60) {
          const antes = { ...b.pos };
          b.passo(DT, m); T += DT;
          const ev = b.drenarEventos();
          if (!Number.isFinite(b.pos.x + b.pos.y + b.z)) soma('NaN', onde());
          const an = Math.hypot(b.pos.x - antes.x, b.pos.y - antes.y);
          if (an > 14) soma('salto', `${an.toFixed(1)}px ${ev} ${onde()}`);
          if (ev.includes('pulo:on')) { dec = m.apoioEm(antes); decP = antes; caiu = ev.filter((e) => e.startsWith('pulo:') && e !== 'pulo:on' && e !== 'pulo:auto').join(); }
          if (ev.includes('esbarrao:arvore')) soma('esbarrao');
          if (ev.includes('pulo:off')) {
            soma('pouso ' + caiu);
            const d = dentroDe(b, m, b.pos, 1);
            if (d) soma('POUSO DENTRO ' + d.tipo, `${caiu} ${onde()} alt ${d.altura.toFixed(2)} raio ${(d.raio / PX).toFixed(2)}`);
            if (dec - m.apoioEm(b.pos) > 1.2) soma('pouso fundo', `${(dec - m.apoioEm(b.pos)).toFixed(2)} ${caiu} ${onde()}`);
            if (m.falesiaEm(b.pos)) soma('pouso na falesia', `${caiu} ${onde()}`);
            if (Math.hypot(b.pos.x - decP.x, b.pos.y - decP.y) < 4) soma('pulo volta', `${caiu} ${onde()}`);
          }
          if (Math.hypot(b.pos.x - ref.x, b.pos.y - ref.y) > 24) { ref = { ...b.pos }; refT = T; }
          if (T - refT > 3) {
            const bar = b.barrado() || b._saida?.length === 0;
            const fal = m.falesiaEm(b.pos);
            if (bar && !fal) {
              const mc = b._mundoDoPasso(m); let motivo = 'colisor', passa = '';
              const q = b._pontoEmRota(b.rotaT + 8), q2 = b._pontoEmRota(b.rotaT + 24);
              if (mc.falesiaEm(q) || mc.falesiaEm(q2) || mc.falesiaEm(b._pontoEmRota(b.rotaT + 16))) motivo = 'falesia';
              if (b._primeiroBloqueio(b.pos, q2, mc).tipo) motivo = 'falesia';
              for (let s = b.rotaT + 12; s < Math.min(b.totalRota, b.rotaT + 200); s += 8) if (!b._ocupado(b._pontoEmRota(s), mc) && mc.caminhoLivre(b.pos, b._pontoEmRota(s), 'superficie' as never)) { passa = ' COM RETA LIVRE'; break; }
              soma('barrada ' + motivo + passa, onde() + ` dist ao traco ${Math.hypot(b.pos.x - b._pontoEmRota(b.rotaT).x, b.pos.y - b._pontoEmRota(b.rotaT).y).toFixed(0)} saida ${b._saida?.length}`);
            }
            soma(bar ? (fal ? 'parada na falesia' : 'barrada') : 'MARCHA PARADA', bar && !fal ? '' : onde() + ` pulos ${b.noAr()}`); break;
          }
        }
        if (T >= 60) soma('60s', onde());
        else if (!b.emRota()) soma('chegou');
      }
      if (V) console.log(s, nome, JSON.stringify(tot));
    }
  }
  expect(tot.NaN).toBeUndefined();
  console.log(JSON.stringify(tot, null, 1) + '\n' + ex.join('\n'));
}, 3_000_000);
