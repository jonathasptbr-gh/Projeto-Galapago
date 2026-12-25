import { describe, expect, it } from 'vitest';
import { aguaEm, esquecerBacias, trocarMemoriaHidro } from '../src/sim/mapa/hidrografia';
import { chaveDoMundo } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { Rng } from '../src/sim/rng';

/**
 * A água de um ponto não depende do estado das memórias (2026-12-14): a mesma
 * grade de 16 u (10 000 pontos), consultada com as bacias frias, quente e em
 * ordem embaralhada, dá exatamente os mesmos números. Antes, a primeira
 * consulta de `contextoDoLado` devolvia o Float64 da conta e as seguintes o
 * Float32 guardado (~1e-9 u em ~0,5% dos pontos).
 */
function valores(x: number, z: number, s: number): number[] {
  const a = aguaEm(x, z, s, baseJogo);
  const out = [a.chao, a.borda];
  if (a.agua) for (const v of Object.values(a.agua)) if (typeof v === 'number') out.push(v);
  const b = aguaComBordaEm(x, z, s);
  out.push(b.borda, b.agua ? b.agua.nivel : -1, alturaProcedural(x, z, s));
  return out;
}

describe('esquecerBacias', () => {
  it.each([42, 7, 2024])('esquece também a última vizinhança consultada (semente %i)', (s) => {
    aguaEm(10, 20, s, baseJogo);
    const quente = trocarMemoriaHidro();
    trocarMemoriaHidro(quente);
    const antes = [...quente.caches.get(chaveDoMundo(s))!.values()];
    expect(antes.length).toBeGreaterThan(0);
    esquecerBacias();
    // O mesmo ponto: as bacias que o alcançam são todas descritas de novo.
    aguaEm(10, 20, s, baseJogo);
    const fria = trocarMemoriaHidro();
    trocarMemoriaHidro(fria);
    const depois = [...(fria.caches.get(chaveDoMundo(s))?.values() ?? [])];
    expect(depois).toHaveLength(antes.length);
    for (const b of depois) expect(antes).not.toContain(b);
  });
});

describe.each([42, 7, 2024])('água igual com cache frio, quente e em qualquer ordem, semente %i', (s) => {
  // Em casos seguidos, na ordem: junto, passa do limite de tempo num runner lento.
  const pontos: Array<[number, number]> = [];
  for (let i = 0; i < 10_000; i++) pontos.push([(i % 100) * 16 - 800, Math.floor(i / 100) * 16 - 800]);
  const frio: number[][] = [];

  it.each([0, 1, 2, 3])('a frio, quarto %i: todo ponto dá números', (quarto) => {
    if (quarto === 0) esquecerBacias();
    for (const [x, z] of pontos.slice(quarto * 2500, (quarto + 1) * 2500)) frio.push(valores(x, z, s));
    expect(frio).toHaveLength((quarto + 1) * 2500);
    // Longe da água a borda é infinita.
    expect(frio.flat().some(Number.isNaN)).toBe(false);
  });

  it('quente, os mesmos números', () => {
    expect(pontos.map(([x, z]) => valores(x, z, s))).toEqual(frio);
  });

  it('embaralhada e de novo a frio, os mesmos números', () => {
    // Embaralhada e de novo fria: cada rio é revisitado por outro caminho.
    const rng = new Rng(s);
    const ordem = pontos.map((_, i) => i);
    for (let i = ordem.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    }
    esquecerBacias();
    for (const i of ordem) expect(valores(pontos[i][0], pontos[i][1], s), `${pontos[i]}`).toEqual(frio[i]);
  });
});
