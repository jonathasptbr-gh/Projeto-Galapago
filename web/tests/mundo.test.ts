import { describe, expect, it } from 'vitest';
import { type Terrenos, Mundo, SUPERFICIE, SUBSOLO } from '../src/sim/mundo';
import { alfaCobertura } from '../src/sim/visibilidade';
import terrenosJson from '../src/data/terrenos.json';
import { type Vec2, v2 } from '../src/sim/vec';

const terrenos = terrenosJson as unknown as Terrenos;

function mundo(celulas: string[], subsolo: string[] = [], objetos: object[] = []): Mundo {
  return Mundo.criar({ celula_px: 32, celulas, subsolo, objetos: objetos as never }, terrenos);
}

const c = (x: number, y: number): Vec2 => v2(x * 32 + 16, y * 32 + 16);

describe('mundo lógico', () => {
  it('bloqueia água, rocha e tronco', () => {
    const m = mundo([',~,#,,'], [], [{ tipo: 'arvore', celula: [5, 0] }]);
    expect(m.podeAndar({ x: 0, y: 0 }, { x: 1, y: 0 }, SUPERFICIE)).toBe(false);
    expect(m.podeAndar({ x: 2, y: 0 }, { x: 3, y: 0 }, SUPERFICIE)).toBe(false);
    expect(m.podeAndar({ x: 4, y: 0 }, { x: 5, y: 0 }, SUPERFICIE)).toBe(false);
  });

  it('respeita a altura da rampa', () => {
    const m = mundo([',^,/^']);
    expect(m.podeAndar({ x: 0, y: 0 }, { x: 1, y: 0 }, SUPERFICIE)).toBe(false);
    expect(m.podeAndar({ x: 2, y: 0 }, { x: 3, y: 0 }, SUPERFICIE)).toBe(true);
    expect(m.podeAndar({ x: 3, y: 0 }, { x: 4, y: 0 }, SUPERFICIE)).toBe(true);
  });

  it('pula o canal e sobe um nível', () => {
    const m = mundo([',,~~,,', ',,~~^^']);
    let p = m.pouso(c(1, 0), c(4, 0), 84, SUPERFICIE);
    expect(m.celulaDe(p)).toEqual({ x: 4, y: 0 });
    p = m.pouso(c(1, 0), c(5, 0), 84, SUPERFICIE);
    expect(m.celulaDe(p).x).toBeLessThanOrEqual(4);
    expect(m.pousoValido(c(1, 1), c(4, 1), SUPERFICIE)).toBe(true);
    p = m.pouso(c(1, 0), v2(c(2, 0).x + 10, c(2, 0).y), 84, SUPERFICIE);
    expect(m.andavel(m.celulaDe(p), SUPERFICIE)).toBe(true);
  });

  it('escava, anda no túnel e sobe', () => {
    const m = mundo([':,,,:'], ['=====']);
    expect(m.podeEscavar({ x: 0, y: 0 }, SUPERFICIE)).toBe(true);
    expect(m.podeEscavar({ x: 1, y: 0 }, SUPERFICIE)).toBe(false);
    expect(m.escavar({ x: 0, y: 0 }, SUPERFICIE)).toBe(SUBSOLO);
    expect(m.podeAndar({ x: 0, y: 0 }, { x: 1, y: 0 }, SUBSOLO)).toBe(true);
    expect(m.podeEscavar({ x: 4, y: 0 }, SUBSOLO)).toBe(true);
    expect(m.podeEscavar({ x: 2, y: 0 }, SUBSOLO)).toBe(false);
  });

  it('distingue objeto de terreno', () => {
    const m = mundo([',~,#,'], [], [{ tipo: 'arvore', celula: [4, 0] }]);
    expect(m.bloqueio({ x: 0, y: 0 }, SUPERFICIE)).toBe('');
    expect(m.bloqueio({ x: 1, y: 0 }, SUPERFICIE)).toBe('terreno');
    expect(m.bloqueio({ x: 3, y: 0 }, SUPERFICIE)).toBe('terreno');
    expect(m.bloqueio({ x: 4, y: 0 }, SUPERFICIE)).toBe('objeto');
    expect(m.bloqueio({ x: 0, y: 0 }, SUBSOLO)).toBe('terreno');
  });

  it('só considera caminho livre até a água', () => {
    const m = mundo([',,,~~,,']);
    expect(m.caminhoLivre(c(0, 0), c(2, 0), SUPERFICIE)).toBe(true);
    expect(m.caminhoLivre(c(0, 0), c(4, 0), SUPERFICIE)).toBe(false);
  });

  it('alfa da copa', () => {
    expect(alfaCobertura(0, 40)).toBeCloseTo(0.28, 3);
    expect(alfaCobertura(200, 40)).toBeCloseTo(1, 3);
    const meio = alfaCobertura(52, 40);
    expect(meio).toBeGreaterThan(0.28);
    expect(meio).toBeLessThan(1);
  });
});
