// CÉTICO CORPO-1 (pedra, correndo) e CORPO-4 (interrupção no ar): onde cai e se sai sozinha. Mata/campo, sementes novas.
import { expect, test } from 'vitest';
import { distance, normalized, type Vec2 } from '../../src/sim/vec';
import { MONTANHA } from '../../src/sim/mapa/montanha';
import { cena, colisoresDe, DT, dentroDe, livre, novoCorpo, PX, distanciaAoEixo } from './corpo_apoio';
import { alturaEm as altCol } from '../../src/sim/contato';
const reta = (p: Vec2, a: number, L: number): Vec2[] => Array.from({ length: Math.ceil(L / 6) + 1 }, (_, i) => ({ x: p.x + Math.cos(a) * i * 6, y: p.y + Math.sin(a) * i * 6 }));
const med = (v: number[], q: number): number => v.length ? +[...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * q)].toFixed(2) : -1;
test('ar', () => {
  MONTANHA.ligada = false; const R: any = {}, ex: string[] = [];
  const SEM = (process.env.SEM ?? '5,99,3').split(',').map(Number);
  for (const s of SEM) for (const [X, Z] of [[0, 0], [160, -160], [-200, 90]]) {
    const c = cena(X, Z, s), m = c.mundo;
    const alvos = colisoresDe(m).lista().filter((k) => (k.tipo === 'pedra' || k.tipo === 'tronco') && !k.ponte && k.a.x > 400 && k.a.x < 2100 && k.a.y > 400 && k.a.y < 2100).slice(0, 60);
    for (const alvo of alvos) for (const a of [0.3, 1.9, 3.4, 5]) {
      const meio = { x: (alvo.a.x + alvo.b.x) / 2, y: (alvo.a.y + alvo.b.y) / 2 }, p = { x: meio.x - Math.cos(a) * 110, y: meio.y - Math.sin(a) * 110 };
      for (const nome of ['trote', 'corre', 'corre-vel', 'tiro', 'tiro-corre', 'golpe', 'traco', 'traco-segura']) for (const quando of nome.startsWith('t') && nome !== 'trote' ? [0.25, 0.45, 0.65] : [0.45]) {
        const b = novoCorpo(c, p) as any; if (!livre(b, m, p)) continue;
        if (!b.tracar(reta(p, a, 300), m, true).startsWith('ok')) continue;
        b.dedoNoTraco = false; if (nome.includes('corre')) b.comandar({ acao: 'segurar' }, m);
        if (nome === 'corre-vel') { const f = b._passoComDesvio0.bind(b); b._passoComDesvio0 = (base: Vec2, d: Vec2, q: number, ...o: any[]) => f(base, d, b.noAr() && b._puloAutoVel > 0 ? b._puloAutoVel * DT : q, ...o); }
        let no = false, feito = !/tiro|golpe|traco/.test(nome), de = p, plano = 0;
        for (let t = 0; t < 7; t += DT) {
          const an = { ...b.pos }; b.passo(DT, m); const ev: string[] = b.drenarEventos();
          if (ev.some((e) => e.startsWith('pulo:obstaculo'))) { no = true; de = an; plano = b._puloAutoVel * b._puloDur; }
          if (no && !feito && 1 - b._puloT / b._puloDur >= quando) { feito = true;
            if (nome.startsWith('tiro')) { const r = b.comandar({ acao: 'tiro', destino: b.destinoDoTraco()! }, m); if (!r.startsWith('ok')) R.recusa = (R.recusa ?? 0) + 1; }
            if (nome === 'golpe') b.levarGolpe({ x: Math.cos(a + 1.6), y: Math.sin(a + 1.6) }, 20, 0.25);
            if (nome === 'traco') b.tracar(reta(b.pos, a + 1.6, 200), m, true);
          }
          if (no && ev.includes('pulo:off')) {
            const o = (R[nome] ??= { n: 0, dentro: 0, plano: [], voou: [], sai1s: 0, sai5s: 0, presa: 0, afunda: [] }), d = dentroDe(b, m, b.pos, 1); o.n++; o.plano.push(plano / PX); o.voou.push(distance(b.pos, de) / PX);
            if (d) { o.dentro++; o.afunda.push(altCol(d, b.pos));
              let saiu = -1; for (let q = 0; q < 5; q += DT) { b.passo(DT, m); if (!dentroDe(b, m, b.pos, 1) && !b.noAr()) { saiu = q; break; } }
              if (saiu >= 0 && saiu < 1) o.sai1s++; else if (saiu >= 0) o.sai5s++; else { o.presa++; if (ex.length < 8) ex.push(`${nome} s${s} ${d.tipo} r ${(d.raio / PX).toFixed(2)} alt ${d.altura.toFixed(2)} (${(c.ox + b.pos.x / PX).toFixed(1)}, ${(c.oz + b.pos.y / PX).toFixed(1)}) rota ${b.emRota()} barrada ${b._barrado}`); } }
            break;
          }
        }
      }
    }
  }
  for (const k in R) { const o = R[k]; if (typeof o === 'number') { console.log(k, o); continue; } o.plano = [med(o.plano, 0.5), med(o.plano, 1)]; o.voou = [med(o.voou, 0.5), med(o.voou, 1)]; o.afunda = [med(o.afunda, 0.5), med(o.afunda, 1)]; console.log(k, JSON.stringify(o)); } console.log(ex.join('\n')); void normalized; void distanciaAoEixo; expect(1).toBe(1);
}, 3e6);
