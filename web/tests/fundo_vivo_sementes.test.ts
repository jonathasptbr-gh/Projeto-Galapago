import { afterAll, describe, expect, it } from 'vitest';
import { fundoDoLago, type FundoDoLago } from '../src/sim/mapa/fundo_lago';
import { MOLE, fundoVivoDoChunk, troncosDoLago, type FundoVivo } from '../src/sim/mapa/fundo_vivo';
import type { Bacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baciasDoRelevo } from '../src/sim/mapa/relevo';

const L = 16;
const SEMENTES = Array.from({ length: 30 }, (_, k) => (k ? 1 + 977 * k : 42));
const vistos: Record<FundoDoLago, number> = { lodo: 0, folhas: 0, plantas: 0, pedra: 0 };

/** O fundo dos chunks que o lago toca. */
function fundoDo(b: Bacia, s: number): FundoVivo[] {
  const r = b.raioLago + 2, out: FundoVivo[] = [];
  for (let cx = Math.floor((b.lagoX - r) / L); cx <= Math.floor((b.lagoX + r) / L); cx++) for (let cz = Math.floor((b.lagoZ - r) / L); cz <= Math.floor((b.lagoZ + r) / L); cz++) {
    const f = fundoVivoDoChunk(cx, cz, s);
    if (f) out.push(f);
  }
  return out;
}

/** O que há no fundo do lago: triângulos, vértices de planta, vértices rentes ao leito (folha e seixo) e o que barra quem nada. */
function conta(fs: readonly FundoVivo[]): { tri: number; moles: number; rentes: number; barra: number } {
  const n = { tri: 0, moles: 0, rentes: 0, barra: 0 };
  for (const f of fs) {
    n.tri += f.indices.length / 3;
    n.barra += f.barreiras.length / 5;
    for (let i = 0; i < f.fundo.length; i += 3) if (f.fundo[i + 2] >= MOLE) n.moles++; else if (f.fundo[i] > 0.01 && f.fundo[i] < 0.03 && f.normais[(i / 3) * 4 + 1] === 127) n.rentes++;
  }
  return n;
}

describe('o fundo de cada lago, em trinta sementes', () => {
  it.each(SEMENTES)('semente %i: cada lago tem o que é do fundo dele, e pouco', (s) => {
    for (const b of baciasDoRelevo(-200, -200, 400, 400, s)) {
      const fundo = fundoDoLago(b, s), meio = aguaComBordaEm(b.lagoX, b.lagoZ, s).agua;
      // No lago quase seco não cabe planta nem pedra.
      if (!meio || meio.nivel - alturaProcedural(b.lagoX, b.lagoZ, s) < 0.25) continue;
      const n = conta(fundoDo(b, s)), troncos = troncosDoLago(b, s).length;
      if (process.env.CONTAGEM) console.log('LAGO', s, fundo + (b.pantano ? ' (pântano)' : ''), `raio ${b.raioLago.toFixed(1)}`, JSON.stringify({ ...n, troncos }));
      vistos[fundo]++;
      // A janela mostra um ou dois lagos, e o teto dela são 82 mil triângulos.
      expect(n.tri).toBeLessThan(20000);
      expect(troncos).toBeLessThanOrEqual({ lodo: 4, folhas: 2, plantas: 0, pedra: 0 }[fundo]);
      if (fundo === 'plantas') expect(n.moles).toBeGreaterThan(0);
      if (fundo === 'folhas') expect(n.rentes).toBeGreaterThan(20);
      if (fundo === 'pedra') expect(n.barra).toBeGreaterThan(0);
      // Uma pedra que barra a cada 5 u² de lago, no máximo; no campo, nada barra.
      if (fundo === 'pedra' || fundo === 'plantas') expect(n.barra).toBeLessThanOrEqual(fundo === 'pedra' ? (Math.PI * b.raioLago ** 2) / 5 : 0);
    }
  }, 60_000);

  afterAll(() => {
    // Os fundos comuns apareceram: a conta acima não passou por falta de lago. Num pedaço da suíte (`-t`) há poucos lagos.
    if (Object.values(vistos).reduce((n, v) => n + v, 0) > 100) expect(Math.min(vistos.lodo, vistos.folhas, vistos.plantas)).toBeGreaterThan(5);
  });
});
