// CÉTICO FAUNA-2: tempestade no máximo por 12 min (pior que o clima real), sementes novas: algum pássaro/rato do chão em água acima de ALAGADO_M?
import { it, expect } from 'vitest';
import { ALAGADO_M, Microfauna, type ContextoMicro } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo } from '../../src/mundo_chunks';
import { bolsoesDaJanela, chover } from '../../src/sim/chuva_agua';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
it('cheia', { timeout: 3e6 }, () => {
  const h = [0, 0, 0, 0, 0]; let total = 0, sobe = 0; const ids = new Set<string>(), ex: string[] = [];
  for (const s of [13, 21, 8, 55, 77]) {
    const [ox, oz] = origemDoSelo(s); let c = { x: ox + 40, z: oz + 40 };
    fora: for (let r = 0; r < 500; r += 8) for (let k = 0; k < 16; k++) { const a = k * 0.39 + 0.2, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b = aguaComBordaEm(x, z, s); if (b.agua && b.borda > 1) { c = { x, z }; break fora; } }
    const w = mundoReal(c.x, c.z, s); bolsoesDaJanela(w.agua, { x: w.ox, y: w.oz }, s);
    const m = { ...w.m, cheia: () => w.agua.sobeCheia }, mf = new Microfauna(s); let passo = 0;
    for (let t = 0; t < 1000; t += 1 / 20) {
      chover(w.agua, t < 720 ? 1 : 0, 1 / 20, passo++); w.agua.passo(1 / 20); sobe = Math.max(sobe, w.agua.sobeCheia);
      mf.passo(1 / 20, { x: c.x, z: c.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, { estacao: 1, noite: false, dias: 0, come: () => false, comFome: false } as ContextoMicro, m, null, {});
      if (passo % 20) continue;
      for (const b of mf.bichos.values()) { if ((b.esp !== 'passaro' && b.esp !== 'rato') || b.estado === 'escondido' || b.trajeto || b.poleiroY !== null) continue; total++;
        const p = m.prof(b.x, b.z); h[p < 0.03 ? 0 : p < 0.05 ? 1 : p < 0.1 ? 2 : p <= ALAGADO_M ? 3 : 4]++; if (p > ALAGADO_M) { ids.add(`${s}/${b.id}`); if (ex.length < 6) ex.push(`${s} ${b.id} t${t.toFixed(0)} ${p.toFixed(2)}`); } }
    }
  }
  console.log(`bicho·s ${total}; prof <3 | 3-5 | 5-10 | 10-15 | >15 cm: ${h.join(' | ')}; cheia máx ${sobe.toFixed(3)}; acima do limite ${[...ids].join(' ')}\n${ex.join('\n')}`); expect(1).toBe(1);
});
