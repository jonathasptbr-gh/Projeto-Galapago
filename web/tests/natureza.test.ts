import { describe, expect, it } from 'vitest';
import {
  ALTURA, LARGURA, agua, arvores, celulaLocal, clareira, mundoDict, rioX, terrenoCelula, trilhaX, vau,
} from '../src/sim/natureza';
import { type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';
import terrenosJson from '../src/data/terrenos.json';

const terrenos = terrenosJson as unknown as Terrenos;

describe('mapa NATUREZA', () => {
  it('tem 46×62 células e um terreno válido', () => {
    const d = mundoDict();
    expect(d.celulas).toHaveLength(ALTURA);
    expect(d.celulas.every((l) => l.length === LARGURA)).toBe(true);
    const m = Mundo.criar(d, terrenos);
    expect(m.validar()).toEqual([]);
    expect(m.andavel({ x: d.inicio[0], y: d.inicio[1] }, SUPERFICIE)).toBe(true);
    expect(m.andavel({ x: d.adversarios[0].celula[0], y: d.adversarios[0].celula[1] }, SUPERFICIE)).toBe(true);
  });

  it('é determinístico com a mesma semente', () => {
    expect(mundoDict(42)).toEqual(mundoDict(42));
    expect(arvores(42)).toEqual(arvores(42));
  });

  it('tem rio, trilha, clareira e vaus no lugar', () => {
    const z = -12;
    expect(agua(rioX(z), z)).toBe(true);
    expect(terrenoCelula(celulaLocal(rioX(z), z))).toBe('~');
    expect(terrenoCelula(celulaLocal(trilhaX(z), z))).toBe('p');
    expect(clareira(-12, 6)).toBe(true);
    expect(vau(-27.5)).toBeGreaterThan(0.5);
  });

  it('gera árvores, troncos e um início livre', () => {
    const d = mundoDict();
    expect((d.objetos ?? []).filter((o) => o.tipo === 'arvore').length).toBeGreaterThan(50);
    expect((d.objetos ?? []).filter((o) => o.tipo === 'tronco').length).toBeGreaterThan(0);
    const m = Mundo.criar(d, terrenos);
    expect(m.validar()).toEqual([]);
  });
});
