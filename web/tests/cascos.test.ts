/** OS CASCOS NO CHÃO: que chão guarda a marca, a fundura pelo peso e pelo chão, como elas somem e o capim que cede em volta. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import dados from '../../dados/cascos.json';
import { GramaPisada } from '../src/grama_pisada';
import { medidasDe } from '../src/sim/animal';
import { Cascos, chaoDoCasco, fundura, type SobOCasco } from '../src/sim/cascos';

const { casco, kg } = medidasDe('bisao'), bisao = casco!, peso = kg!;
const sob = (m: Partial<SobOCasco>): SobOCasco => ({ lama: 0, laje: false, rocha: 0, solta: 0, areia: 0, capim: false, ...m });
const onde = { x: 0, y: 0, z: 0, rumo: 0, sobe: [0, 0] as const, cor: [0.3, 0.2, 0.1] as const };

describe('o chão que guarda a marca', () => {
  it('nenhum na pedra nem na rocha, com o que for por cima', () => {
    for (const por of [{}, { lama: 1 }, { solta: 1 }, { areia: 1 }, { capim: true }]) {
      expect(chaoDoCasco(sob({ laje: true, ...por }))).toBeNull();
      expect(chaoDoCasco(sob({ rocha: 1, ...por }))).toBeNull();
    }
  });
  it('mais fundo na lama que na terra, e mais na terra que no cascalho', () => {
    const f = (m: Partial<SobOCasco>): number => fundura(bisao, peso, chaoDoCasco(sob(m))!, false).fundo;
    expect(f({ lama: 1 })).toBeGreaterThan(f({}));
    expect(f({})).toBeGreaterThan(f({ solta: 1 }));
  });
  it('empurrando é mais fundo, e o mais pesado afunda mais', () => {
    expect(fundura(bisao, peso, 'terra', true).fundo).toBeGreaterThan(fundura(bisao, peso, 'terra', false).fundo);
    expect(fundura(bisao, peso * 2, 'terra', false).fundo).toBeGreaterThan(fundura(bisao, peso, 'terra', false).fundo);
  });
  it('só o bisão tem casco que marca', () => {
    expect(medidasDe('lobo').casco).toBeUndefined();
  });
});

describe('a vida da marca', () => {
  it('nunca passa do limite: sai a mais velha', () => {
    const c = new Cascos(4);
    for (let i = 0; i < 9; i++) c.marcar(bisao, peso, 'terra', false, { ...onde, x: i });
    expect(c.lista.map((m) => m.x)).toEqual([5, 6, 7, 8]);
  });
  it('cai à metade na hora dela, e some bem antes na chuva', () => {
    const horas = (chuva: number): number => {
      const c = new Cascos();
      c.marcar(bisao, peso, 'terra', false, onde);
      let h = 0;
      while (c.lista.length && h < 999) { c.passo(360, chuva); h += 0.1; }
      return h;
    };
    const c = new Cascos();
    c.marcar(bisao, peso, 'terra', false, onde);
    c.passo(dados.chao.terra.dura_h * 3600, 0);
    expect(c.lista[0].forca).toBeCloseTo(0.5, 5);
    expect(horas(1)).toBeLessThan(horas(0) / 5);
  });
});

describe('o capim em volta', () => {
  const lote = () => {
    const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), 3), t = new THREE.Matrix4();
    [0, 0.25, 2].forEach((x, i) => m.setMatrixAt(i, t.makeTranslation(x, 0, 0)));
    return { m, tamanho: (i: number): number => m.instanceMatrix.array[i * 16], malhas: [m] };
  };
  const marca = { id: 1, x: 0, z: 0, rumo: 0, longo: 0.11, largo: 0.1, forca: 1 };
  it('encolhe perto, não longe, e volta inteiro quando a marca sai', () => {
    const l = lote(), g = new GramaPisada();
    g.entra(l);
    g.ver([marca]);
    expect(l.tamanho(0)).toBeLessThan(0.1);
    expect(l.tamanho(1)).toBeGreaterThan(l.tamanho(0));
    expect(l.tamanho(1)).toBeLessThan(1);
    expect(l.tamanho(2)).toBe(1);
    g.ver([{ ...marca, forca: 0.3 }]);
    expect(l.tamanho(0)).toBeGreaterThan(0.4);
    g.ver([]);
    expect([0, 1, 2].map(l.tamanho)).toEqual([1, 1, 1]);
  });
  it('o fio arrancado com o torrão não volta', () => {
    const l = lote(), g = new GramaPisada();
    g.entra(l);
    g.ver([marca]);
    l.m.instanceMatrix.array.fill(0, 0, 12);
    g.ver([]);
    expect(l.tamanho(0)).toBe(0);
  });
  it('o pedaço de mundo que chega depois já vem pisado', () => {
    const l = lote(), g = new GramaPisada();
    g.ver([marca]);
    g.entra(l);
    expect(l.tamanho(0)).toBeLessThan(0.1);
  });
});
