// CORPO: o pulo automático cai no ponto que escolheu? E, barrada, há caminho livre logo à frente?
import { expect, test } from 'vitest';
import { distance, normalized, sub, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { cena, DT, dentroDe, livre, novoCorpo, PX, SUPERFICIE } from './corpo_apoio';
const SEM = (process.env.SEM ?? '42,7,1,2024').split(',').map(Number), N = Number(process.env.N ?? 90);
function traco(r: Rng, p: Vec2): Vec2[] {
  const n = 30 + Math.floor(r.next() * 90), t = [{ ...p }]; let a = r.range(0, 6.283), g = 0;
  for (let i = 0; i < n; i++) { g = g * 0.9 + r.range(-0.05, 0.05); a += g; const u = t[t.length - 1]; t.push({ x: u.x + Math.cos(a) * 6, y: u.y + Math.sin(a) * 6 }); }
  return t;
}
const med = (v: number[], q: number): string => v.length ? [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * q)].toFixed(2) : '-';
test('pulo automático: escolhido x real', () => {
  MONTANHA.ligada = true;
  const q: Record<string, { n: number; plano: number[]; real: number[]; puxao: number[]; volta: number; fundo: number; dentro: number }> = {}, ex: string[] = [], perto: string[] = [], pula: string[] = [];
  let tracos = 0, barradas = 0, tdesce = 0;
  for (const s of SEM) {
    const mt = primeiraMontanha(s);
    for (const [X, Z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260], [mt.cumes[0].x, mt.cumes[0].z], [mt.x + 260, mt.z + 200]]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const [porte, vel] of [[1, 1], [0.5, 0.7]]) for (let k = 0; k < N; k++) {
        const r = new Rng(s * 1000 + k * 7 + Math.round(porte * 10)), p0 = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX };
        const b = novoCorpo(c, p0, porte); b.fatorVelocidade = vel; b.rng = new Rng(k + 1);
        if (!livre(b, m, p0)) continue;
        const t = traco(r, p0), correr = k % 2 === 0;
        if (!b.tracar(t, m, true).startsWith('ok')) continue;
        b.dedoNoTraco = false; tracos++;
        if (correr) b.comandar({ acao: 'segurar' }, m);
        let T = 0, ref = { ...b.pos }, refT = 0, de = b.pos, plano = 0, tipo = '', y0 = 0, pulos: number[] = [];
        while (b.emRota() && T < 60) {
          const antes = { ...b.pos };
          b.passo(DT, m); T += DT;
          const ev = b.drenarEventos(), onde = `s${s} porte ${porte}${correr ? ' correndo' : ' trote'} k${k} t${T.toFixed(1)} (${(c.ox + b.pos.x / PX).toFixed(2)}, ${(c.oz + b.pos.y / PX).toFixed(2)})`;
          if (ev.includes('pulo:auto')) { pulos.push(T); de = antes; y0 = m.apoioEm(de); plano = b._puloAutoVel * b._puloDur; tipo = (ev.find((e) => /^pulo:(degrau|obstaculo|encosta)/.test(e)) ?? '').split(':').slice(0, 2).join(':') + (correr ? ' correndo' : ' trote'); }
          if (ev.includes('pulo:off') && plano > 0) {
            const o = (q[tipo] ??= { n: 0, plano: [], real: [], puxao: [], volta: 0, fundo: 0, dentro: 0 });
            const an = distance(b.pos, antes), v = b._puloDur ? plano : 0;
            o.n++; o.plano.push(plano / PX); o.real.push(distance(antes, de) / PX);
            if (an > 12) { o.puxao.push(an / PX); if (ex.length < 12) ex.push(`${tipo}: escolheu ${(v / PX).toFixed(2)} u, voou ${(distance(antes, de) / PX).toFixed(2)} u e foi puxada ${(an / PX).toFixed(2)} u num quadro — ${onde}`); }
            if (distance(b.pos, de) < 6) o.volta++;
            if (tipo.startsWith('pulo:degrau') && y0 - m.apoioEm(b.pos) > b.limitesContato().desce + 0.05) o.fundo++;
            if (dentroDe(b, m, b.pos, 1)) o.dentro++;
            plano = 0;
          }
          if (distance(b.pos, ref) > 24) { ref = { ...b.pos }; refT = T; pulos = []; }
          if (T - refT > 4) {
            if (pulos.length > 2) pula.push(`${pulos.length} pulos no lugar: ${onde}`);
            if (b.barrado() && !b.noAr()) {
              barradas++;
              const mc = b._mundoDoPasso(m);
              for (let d = 8; d <= 64 && b.rotaT + d + 40 < b.totalRota; d += 4) {
                const p = b._pontoEmRota(b.rotaT + d), p2 = b._pontoEmRota(b.rotaT + d + 40);
                if (distance(p, b.pos) > 6 && !b._ocupado(p, mc) && mc.caminhoLivre(b.pos, p, SUPERFICIE) && mc.caminhoLivre(p, p2, SUPERFICIE)) { perto.push(`${onde} livre a ${(d / PX).toFixed(1)} u no traço (rotaT ${b.rotaT.toFixed(0)}/${b.totalRota.toFixed(0)}, dista ${distance(p, b.pos).toFixed(0)} px) desvios ${b._desvios}`); break; }
              }
            }
            break;
          }
        }
        tdesce += T;
      }
    }
  }
  console.log(`traços ${tracos}, barradas ${barradas}`);
  for (const [k, o] of Object.entries(q)) console.log(`${k}: ${o.n} pulos | escolheu (u) med ${med(o.plano, 0.5)} máx ${med(o.plano, 1)} | voou med ${med(o.real, 0.5)} máx ${med(o.real, 1)} | puxada > 12 px: ${o.puxao.length} (máx ${med(o.puxao, 1)} u) | volta à decolagem ${o.volta} | mais fundo que o limite ${o.fundo} | dentro de sólido ${o.dentro}`);
  console.log(ex.join('\n')); console.log(`pulando no lugar ${pula.length}\n` + pula.slice(0, 8).join('\n')); console.log(`barrada com o traço livre à frente ${perto.length}\n` + perto.slice(0, 14).join('\n'));
  expect(tracos).toBeGreaterThan(100); void normalized; void sub;
}, 3_000_000);
