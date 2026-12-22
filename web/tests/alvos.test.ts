import { describe, expect, it } from 'vitest';
import { empurrar, montar, porId, posDe, reage, sincronizar } from '../src/sim/alvos';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import terrenosJson from '../src/data/terrenos.json';
import { Boneco } from './boneco';

const terrenos = terrenosJson as unknown as Terrenos;

function mundo(): Mundo {
  const rows = Array.from({ length: 6 }, () => ','.repeat(10));
  return Mundo.criar({ celula_px: 32, celulas: rows }, terrenos);
}

function boneco(x: number, y: number): Boneco {
  const b = new Boneco();
  b.pos = { x, y };
  return b;
}

describe('alvos', () => {
  it('monta alvos dos objetos e resolve por id', () => {
    const m = mundo();
    const objetos = [
      { tipo: 'arvore', celula: [2, 2] as [number, number] },
      { tipo: 'tronco', celula: [8, 2] as [number, number] },
    ];
    const out = montar(objetos, [], m);
    expect(out).toHaveLength(2);
    expect(out[0].id).toBe('arvore:2,2');
    // B34: árvore não é alvo da rota (só obstáculo).
    expect(out[0].travavel).toBe(false);
    expect(out[1].travavel).toBe(false);
    expect(posDe(out, 'arvore:2,2')).toEqual({ x: m.centro({ x: 2, y: 2 }).x, y: m.centro({ x: 2, y: 2 }).y + 6 });
  });

  it('a busca por id segue a lista: a nova, a que cresce no lugar e o primeiro de um id repetido', () => {
    const m = mundo();
    const obj = [{ tipo: 'arvore', celula: [2, 2] as [number, number] }, { tipo: 'arvore', celula: [2, 2] as [number, number] }];
    const a = montar(obj, [boneco(10, 10)], m), b = montar(obj, [boneco(90, 90)], m);
    for (const l of [a, b, a]) {
      expect(porId(l, 'reativo:0')).toBe(l[2]);
      expect(porId(l, 'arvore:2,2')).toBe(l[0]);
      expect(porId(l, 'reativo:1')).toBeNull();
    }
    a.push({ ...a[2], id: 'reativo:1' });
    expect(porId(a, 'reativo:1')).toBe(a[3]);
    a.length = 2;
    expect(porId(a, 'reativo:0')).toBeNull();
  });

  it('sincroniza o alvo reativo que se move', () => {
    const m = mundo();
    const b = boneco(100, 100);
    const out = montar([], [b], m);
    expect(posDe(out, 'reativo:0').x).toBe(100);
    b.pos = { x: 150, y: 120 };
    sincronizar(out, [b]);
    expect(posDe(out, 'reativo:0').x).toBe(150);
  });

  it('árvore não reage; o alvo reativo reage e é empurrado', () => {
    const m = mundo();
    const out = montar([{ tipo: 'arvore', celula: [2, 2] as [number, number] }], [], m);
    expect(reage(out[0])).toBe(false);
    expect(empurrar(out, 'arvore:2,2', { x: 1, y: 0 }, 20)).toBe(false);

    const b = boneco(100, 48);
    const out2 = montar([], [b], m);
    expect(reage(out2[0])).toBe(true);
    expect(empurrar(out2, 'reativo:0', { x: 1, y: 0 }, 30)).toBe(true);
    for (let i = 0; i < 20; i++) b.passo(1 / 30, m);
    expect(b.pos.x).toBeGreaterThan(115);
  });
});
