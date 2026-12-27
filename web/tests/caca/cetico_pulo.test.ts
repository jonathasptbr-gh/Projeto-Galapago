// CÉTICO CORPO-1: por que o pouso puxa, e o que cada contrafactual faz.
import { expect, test } from 'vitest';
import { distance, normalized, sub, dot, add, mul, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { SUPERFICIE } from '../../src/sim/mundo';
import { cena, DT, dentroDe, livre, novoCorpo, PX } from './corpo_apoio';
const SEM = (process.env.SEM ?? '5,99').split(',').map(Number), N = Number(process.env.N ?? 30);
const MODOS = (process.env.MODOS ?? 'real,vel,reto,ambos').split(',');
function traco(r: Rng, p: Vec2): Vec2[] {
  const n = 30 + Math.floor(r.next() * 90), t = [{ ...p }]; let a = r.range(0, 6.283), g = 0;
  for (let i = 0; i < n; i++) { g = g * 0.9 + r.range(-0.05, 0.05); a += g; const u = t[t.length - 1]; t.push({ x: u.x + Math.cos(a) * 6, y: u.y + Math.sin(a) * 6 }); }
  return t;
}
test('pulo', () => {
  MONTANHA.ligada = true;
  const R: Record<string, Record<string, any>> = {}, ex: string[] = [];
  for (const s of SEM) {
    const mt = primeiraMontanha(s);
    for (const [X, Z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260], [mt.cumes[0].x, mt.cumes[0].z], [mt.x + 260, mt.z + 200]]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const modo of MODOS) for (let k = 0; k < N; k++) {
        const r = new Rng(s * 1000 + k * 7 + 3), p0 = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX };
        const b = novoCorpo(c, p0, 1) as any; b.rng = new Rng(k + 1);
        if (!livre(b, m, p0)) continue;
        const t = traco(r, p0), correr = k % 3 > 0;
        if (!b.tracar(t, m, true).startsWith('ok')) continue;
        b.dedoNoTraco = false;
        if (correr) b.comandar({ acao: 'segurar' }, m);
        // o rumo e a velocidade escolhidos na decolagem
        let de: Vec2 = b.pos, meta: Vec2 | null = null, tipo = '', plano = 0, puxao: string[] | null = null;
        const passo0 = b._passoComDesvio0.bind(b);
        b._passoComDesvio0 = (base: Vec2, dir: Vec2, passo: number, ...o: any[]) => {
          if (b.noAr() && meta && !b._bote && b._puloAutoVel > 0) {
            if (modo === 'vel' || modo === 'ambos') passo = b._puloAutoVel * DT;
            if (modo === 'exato') { const v = sub(meta, base), l = Math.hypot(v.x, v.y); if (l < 1e-3) return { ...meta, x: meta.x + 1e-4 }; dir = normalized(v); passo = Math.min(l, b._puloAutoVel * DT); }
            if (modo === 'reto' || modo === 'ambos') dir = normalized(sub(meta, de));
          }
          return passo0(base, dir, passo, ...o);
        };
        const val = b._validarPouso.bind(b);
        b._validarPouso = (mm: any) => { const a = { ...b.pos }; const w: string[] = []; if (mm.falesiaEm(a)) w.push('falesia'); if (mm.sobeDemais(de, a)) w.push('sobe'); if (mm.desceDemais(de, a)) w.push('desce'); val(mm); puxao = distance(a, b.pos) > 0.5 ? [...w, (distance(a, b.pos) / PX).toFixed(2)] : null; };
        let T = 0, ref = { ...b.pos }, refT = 0;
        while (b.emRota() && T < 45 && T - refT < 3) {
          const antes = { ...b.pos };
          b.passo(DT, m); T += DT;
          const ev: string[] = b.drenarEventos();
          if (ev.includes('pulo:auto')) {
            de = antes; plano = b._puloAutoVel * b._puloDur;
            tipo = (ev.find((e) => /^pulo:(degrau|obstaculo|encosta)/.test(e)) ?? '').split(':')[1] + (correr ? ' correndo' : ' trote');
            meta = null;
            if (tipo.startsWith('degrau')) { let bd = 1e9; for (let q = b.rotaT; q < Math.min(b.rotaT + 100, b.totalRota); q += 1) { const p = b._pontoEmRota(q), e = Math.abs(distance(p, de) - plano); if (e < bd - 1e-3) { bd = e; meta = p; } } }
            else meta = add(de, mul(normalized(b._dirSuave), plano));
          }
          if (ev.includes('pulo:off') && meta && plano > 0) {
            const o = ((R[modo] ??= {})[tipo] ??= { n: 0, puxada: 0, max: 0, falesia: 0, sobe: 0, desce: 0, metaValida: 0, metaValidaPuxada: 0, plano: 0, voou: 0, dentro: 0, saltoVisivel: 0, viraMax: 0, longeMeta: 0 });
            const d = distance(antes, de) / PX; o.n++; o.plano += plano / PX; o.voou += d;
            const giro = d > 0.05 ? Math.acos(Math.max(-1, Math.min(1, dot(normalized(sub(antes, de)), normalized(sub(meta, de)))))) * 57.3 : 0;
            const mv = m.pousoValido(de, meta, SUPERFICIE); if (mv) o.metaValida++;
            if (distance(antes, meta) > 16) o.longeMeta++;
            if (puxao) { const q = puxao as string[], v = Number(q[q.length - 1]); if (v > 0.375) { o.puxada++; o.max = Math.max(o.max, v); for (const w of q.slice(0, -1)) o[w]++; if (mv) o.metaValidaPuxada++; if (modo === 'real' && ex.length < 14) ex.push(`${tipo} ${q.join('/')} plano ${(plano / PX).toFixed(2)} voou ${d.toFixed(2)} giro ${giro.toFixed(0)}° s${s} k${k} (${(c.ox + de.x / PX).toFixed(1)}, ${(c.oz + de.y / PX).toFixed(1)}) metaValida ${mv}`); } }
            if (dentroDe(b, m, b.pos, 1)) o.dentro++;
            meta = null; plano = 0; puxao = null;
          }
          if (distance(b.pos, ref) > 24) { ref = { ...b.pos }; refT = T; }
        }
      }
    }
  }
  for (const [k, v] of Object.entries(R)) for (const [t, o] of Object.entries(v)) { o.plano = +(o.plano / o.n).toFixed(2); o.voou = +(o.voou / o.n).toFixed(2); delete o.viraMax; delete o.saltoVisivel; console.log(k, t, JSON.stringify(o)); }
  console.log(ex.join('\n')); expect(1).toBe(1);
}, 3_000_000);
