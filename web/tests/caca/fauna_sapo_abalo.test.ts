import { it, expect } from 'vitest';
import { Microfauna, type ContextoMicro } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo } from '../../src/mundo_chunks';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
/** Sapo assustado mergulha; na volta, ela pula/dá um bote perto (abalo). Onde ele fica morando depois? Controle: sem o abalo. */
it('sapo × abalo na volta', { timeout: 900000 }, () => {
  const res: Record<string, number[]> = { com: [], sem: [] }; const ex: string[] = []; let longe = { com: 0, sem: 0 } as Record<string, number>, fundo = { com: 0, sem: 0 } as Record<string, number>;
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3]) {
    const [ox, oz] = origemDoSelo(s); let feitos = 0;
    for (let r = 0; r < 400 && feitos < 3; r += 12) for (let k = 0; k < 12 && feitos < 3; k++) {
      const a = k * 0.52, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b0 = aguaComBordaEm(x, z, s); if (!b0.agua || b0.borda < 0.5) continue;
      const w = mundoReal(x, z, s), ctx = { estacao: 1, noite: false, dias: 0, come: () => false, comFome: false } as ContextoMicro;
      const m = { ...w.m, lama: (px: number, pz: number) => { const b = w.borda(px, pz).borda; return b < 0 && b > -0.8 ? 1 : 0; } };
      const p = new Microfauna(s); p.refazer(x, z, m, ctx); const alvos = [...p.bichos.values()].filter((b) => b.esp === 'sapo').slice(0, 2); if (!alvos.length) continue; feitos++;
      for (const alvo of alvos) for (const modo of ['com', 'sem']) for (const atraso of [0.2, 0.5, 1, 1.6]) {
        const mf = new Microfauna(s); mf.refazer(x, z, m, ctx); const casa = { x: alvo.casaX, z: alvo.casaZ }; let ult = 'livre', volta = -1, deu = false;
        for (let t = 0; t < 120; t += 1 / 30) {
          const b = mf.bichos.get(alvo.id); if (!b) break;
          if (ult === 'escondido' && b.estado !== 'escondido' && volta < 0) volta = t; ult = b.estado;
          const ab = modo === 'com' && !deu && volta >= 0 && t > volta + atraso; if (ab) deu = true;
          const perto = t < 1.5;
          mf.passo(1 / 30, { x: casa.x + (perto ? 1.5 : 7), z: casa.z, movendo: perto, correndo: false, noAr: false, nadando: false, escondida: false }, ctx, m, null, { abalos: ab ? [{ tipo: 'pouso', x: b.x + 1, z: b.z }] : [] });
        }
        const b = mf.bichos.get(alvo.id); if (!b || volta < 0) continue;
        const d = Math.hypot(b.casaX - casa.x, b.casaZ - casa.z); res[modo].push(d); if (d > 0.5) longe[modo]++; if (m.prof(b.casaX, b.casaZ) > 0.3) fundo[modo]++;
        if (d > 0.5 && ex.length < 8) ex.push(`${modo} ${s} ${b.id} casa (${casa.x.toFixed(1)},${casa.z.toFixed(1)}) -> (${b.casaX.toFixed(1)},${b.casaZ.toFixed(1)}) prof ${m.prof(b.casaX, b.casaZ).toFixed(2)} borda ${m.borda!(b.casaX, b.casaZ).toFixed(1)} ${b.estado}`);
      }
    }
  }
  console.log('casos', res.com.length, res.sem.length, 'casa mudou >0,5', JSON.stringify(longe), 'casa em água >0,3', JSON.stringify(fundo), '\n', ex.join('\n ')); expect(1).toBe(1);
});
