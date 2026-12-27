// CORPO: censo do bote no mundo real; e o pulo automático interrompido no ar.
import { expect, test } from 'vitest';
import { distance, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { cena, DT, dentroDe, livre, novoCorpo, PX, SUPERFICIE } from './corpo_apoio';
const SEM = (process.env.SEM ?? '42,7,1,2024').split(',').map(Number), N = Number(process.env.N ?? 300);
test('bote', () => {
  MONTANHA.ligada = true;
  const tot: Record<string, number> = {}, ex: string[] = [];
  const soma = (k: string, e = ''): void => { tot[k] = (tot[k] ?? 0) + 1; if (e && tot[k] <= 5) ex.push(`${k}: ${e}`); };
  for (const s of SEM) {
    const mt = primeiraMontanha(s);
    for (const [nome, X, Z] of [['origem', 0, 0], ['encosta', mt.x - 200, mt.z + 120], ['encosta2', mt.x + 60, mt.z - 260], ['cume', mt.cumes[0].x, mt.cumes[0].z]] as [string, number, number][]) {
      const c = cena(X, Z, s), m = c.mundo;
      for (const [porte, pulo] of [[1, 1], [0.5, 0.6]]) for (let k = 0; k < N; k++) {
        const r = new Rng(s * 1000 + k * 7 + Math.round(porte * 10)), p0 = { x: r.range(20, 60) * PX, y: r.range(20, 60) * PX };
        const b = novoCorpo(c, p0, porte); b.fatorPulo = pulo;
        if (!livre(b, m, p0)) continue;
        const a = r.range(0, 6.283); b.olhar = { x: Math.cos(a), y: Math.sin(a) };
        soma('botes');
        b.comandar({ acao: 'pular' }, m);
        let maior = 0, ev: string[] = [], y = m.apoioEm(b.pos), dy = 0, T = 0; const de = { ...b.pos };
        const onde = (): string => `${nome} s${s} porte ${porte} k${k} de (${(c.ox + de.x / PX).toFixed(2)}, ${(c.oz + de.y / PX).toFixed(2)}) rumo ${a.toFixed(2)} a (${(c.ox + b.pos.x / PX).toFixed(2)}, ${(c.oz + b.pos.y / PX).toFixed(2)})`;
        while ((b.noAr() || T === 0) && T < 10) {
          const antes: Vec2 = { ...b.pos }; b.passo(DT, m); T += DT; ev = b.drenarEventos();
          if (!b.noAr()) {
            const an = distance(b.pos, antes);
            if (an > 16) { const d = dentroDe(b, m, b._boteAte, -6); const mot = d ? d.tipo : m.falesiaEm(b._boteAte) ? 'falesia' : m.sobeDemais(de, b._boteAte) ? 'alto demais' : m.desceDemais(de, b._boteAte) ? 'fundo demais' : '?'; soma('puxada ' + mot, `${(an / PX).toFixed(2)} u num quadro (dy ${(m.apoioEm(b._boteAte) - m.apoioEm(de)).toFixed(2)}) ${onde()}`); maior = Math.max(maior, an); }
          }
          void y; void dy; y = m.apoioEm(b.pos);
        }
        const d = dentroDe(b, m, b.pos, 1);
        if (d) soma('DENTRO ' + d.tipo, onde());
        if (m.falesiaEm(b.pos)) soma('NA FALESIA', onde());
        if (distance(b.pos, de) < 8) soma('volta ao lugar');
        const des = m.apoioEm(de) - m.apoioEm(b.pos);
        if (des > 6.1) soma('desceu > 6', `${des.toFixed(1)} ${onde()}`);
        // presa? 24 rumos a pé
        const mc = b._mundoDoPasso(m); let sai = false;
        for (let g = 0; g < 24 && !sai; g++) { const w = g * Math.PI / 12; for (const L of [40]) sai ||= distance(mc.limitarSegmento(b.pos, { x: b.pos.x + Math.cos(w) * L, y: b.pos.y + Math.sin(w) * L }, SUPERFICIE), b.pos) > 12; }
        if (!sai) soma('SEM PASSO', onde());
      }
    }
  }
  console.log(JSON.stringify(tot, null, 1) + '\n' + ex.join('\n'));
  expect(tot.botes).toBeGreaterThan(50);
}, 3_000_000);
