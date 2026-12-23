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
    expect(antes.length).toBeGreaterThanOrEqual(9);
    esquecerBacias();
    // O mesmo ponto: as nove bacias em volta são descritas de novo.
    aguaEm(10, 20, s, baseJogo);
    const fria = trocarMemoriaHidro();
    trocarMemoriaHidro(fria);
    const depois = [...(fria.caches.get(chaveDoMundo(s))?.values() ?? [])];
    expect(depois).toHaveLength(9);
    for (const b of depois) expect(antes).not.toContain(b);
  });
});

describe('água igual com cache frio, quente e em qualquer ordem', () => {
  const pontos: Array<[number, number]> = [];
  for (let i = 0; i < 10_000; i++) pontos.push([(i % 100) * 16 - 800, Math.floor(i / 100) * 16 - 800]);
  /** A resposta fria de cada semente, uma vez para os três casos dela (a conta é cara: em casos separados, longe do limite de tempo). */
  const frios = new Map<number, number[][]>();
  const frioDe = (s: number): number[][] => {
    let f = frios.get(s);
    if (!f) {
      esquecerBacias();
      f = pontos.map(([x, z]) => valores(x, z, s));
      frios.set(s, f);
    }
    return f;
  };

  it.each([42, 7, 2024])('semente %i: fria', (s) => expect(frioDe(s)).toHaveLength(pontos.length));

  it.each([42, 7, 2024])('semente %i: quente', (s) => {
    const frio = frioDe(s), quente = pontos.map(([x, z]) => valores(x, z, s));
    expect(quente).toEqual(frio);
  });

  it.each([42, 7, 2024])('semente %i: fria e embaralhada', (s) => {
    const frio = frioDe(s);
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
