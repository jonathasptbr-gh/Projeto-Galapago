/** O peso sentido (docs/guias/forca.md): a alavanca de quem pega uma coisa comprida por um ponto, e onde o tronco equilibra. */
import { describe, expect, it } from 'vitest';
import { FORMA_CORTADA } from '../src/sim/caidos_malha';
import { medidasDe } from '../src/sim/animal';
import { golpear, passoCom, pesoNoPonto, type Solta } from '../src/sim/empurrao';
import { centroDeMassa, pesoSentido } from '../src/sim/peso_sentido';
import { Rng } from '../src/sim/rng';
import { centroDoTronco, erguido, pesoDoTronco, pesoNaBoca, troncoSolto } from '../src/sim/tronco_levado';
import { troncoDe } from './apoio/solta';

const SEMENTES = [1, 7, 23, 42, 99, 314], ANTIGOS = ['', '_1', '_2', '_3'];
describe('a alavanca', () => {
  it('200 kg pela ponta são 100, e pelo meio, 200', () => {
    expect([0, 2, 4].map((s) => pesoSentido(200, 4, 2, s))).toEqual([100, 200, 100]);
  });
  it.each(SEMENTES)('sobe sem salto até o centro de massa e desce dele; a ponta grossa pesa mais que a fina, e as duas somam o todo; semente %i', (sem) => {
    const r = new Rng(sem), L = r.range(2, 8), c = L * r.range(0.3, 0.48), kg = r.range(20, 900), em = (s: number): number => pesoSentido(kg, L, c, s);
    for (let s = 0, era = em(0); s <= L; s += L / 400) {
      const agora = em(s);
      expect(Math.abs(agora - era)).toBeLessThan(kg * 0.02);
      expect(agora).toBeLessThanOrEqual(kg + 1e-9);
      if (s > 0) expect(s <= c ? agora >= era : agora <= era || s - L / 400 < c).toBe(true);
      era = agora;
    }
    expect(em(c)).toBeCloseTo(kg, 9);
    expect(em(0)).toBeGreaterThan(em(L));
    expect(em(0) + em(L)).toBeCloseTo(kg, 9);
  });
  it('a compacta pesa inteira, e fora das pontas vale a ponta', () => {
    expect([pesoSentido(80, 0, 0, 0), pesoSentido(80, 0, 0, 3), pesoSentido(80, 4, 2, 9), pesoSentido(80, 4, 2, -9)]).toEqual([80, 80, 40, 40]);
  });
});
describe('o centro de massa', () => {
  it('no meio do fuste reto, e a um quarto da base no cone', () => {
    expect(centroDeMassa([[[0, 0, 0, 0.2], [4, 0, 0, 0.2]]])).toBeCloseTo(2, 9);
    expect(centroDeMassa([[[0, 0, 0, 0.2], [4, 0, 0, 0]]])).toBeCloseTo(1, 9);
  });
  it.each(ANTIGOS)('todo antigo (%s) é mais pesado do lado da raiz; cresce com ele', (n) => {
    const it0 = { ...troncoDe(new Rng(3), 90, { x: 0, z: 0 }), malha: `Troncos_caidos${n}` }, { vara: { L } } = troncoSolto(it0), c = centroDoTronco(it0);
    expect(c / L).toBeGreaterThan(0.3);
    expect(c / L).toBeLessThan(0.5);
    expect(centroDoTronco({ ...it0, escala: it0.escala.map((e) => e * 2) })).toBeCloseTo(2 * c, 9);
    expect(pesoNaBoca(it0, 0)).toBeGreaterThan(pesoNaBoca(it0, L));
    expect(pesoNaBoca(it0, c)).toBeCloseTo(pesoDoTronco(it0), 9);
  });
  it('a copa o puxa para a ponta: a cortada, sem raízes, mais que a de raiz', () => {
    const de = (malha: string): number => centroDoTronco({ ...troncoDe(new Rng(3), 90, { x: 0, z: 0 }), malha, escala: [1, 1, 1] });
    expect(de(FORMA_CORTADA)).toBeGreaterThan(de('Troncos_caidos_recente_0'));
  });
});
describe('quem empurra e quem joga', () => {
  const quem = medidasDe('bisao').empurra!;
  const vara = (L: number, kg: number): Solta => ({ vara: { x: 0, z: 0, dx: 1, dz: 0, L }, raio: 0.15, kg, vx: 0, vz: 0, w: 0 });
  it('pela ponta ele anda como com metade do peso', () => {
    const s = vara(4, 600);
    expect(pesoNoPonto(s, { x: 0, z: 0.3 })).toBe(300);
    expect(passoCom(quem, pesoNoPonto(s, { x: 4, z: 0 }), false)).toBe(passoCom(quem, 300, false));
    expect(pesoNoPonto(vara(0, 600), { x: 0.2, z: 0.1 })).toBe(600);
  });
  it.each([0, 0.9, 2, 3.3, 4])('na cabeçada, o ponto batido (a %s m da raiz) sai na velocidade que o peso dali deixa', (x) => {
    const s = vara(4, 600), v = 6, M = 700;
    golpear(s, { x, z: 0 }, { x: 0, z: 1 }, v, M);
    // A do meio, mais a do giro até ali.
    expect(s.vz - s.w * (2 - x)).toBeCloseTo((v * M) / (M + pesoNoPonto(s, { x, z: 0 })), 6);
  });
});
describe('como sobe', () => {
  it.each(SEMENTES)('pela ponta, só ela sobe e a outra fica no chão; pelo meio, sobe inteiro; semente %i', (sem) => {
    const r = new Rng(sem), L = r.range(2, 8), c = L * r.range(0.35, 0.5), chao = { y: r.range(-3, 3), sobe: r.range(-0.3, 0.3) }, h = (a: { y: number; sobe: number }, s: number): number => a.y + a.sobe * s;
    for (const s of [0, L * 0.1, L * 0.9, L]) {
      const a = erguido(chao, L, c, s, 0.3), longe = s < c ? L : 0;
      expect(h(a, s)).toBeCloseTo(h(chao, s) + 0.3, 9);
      expect(h(a, longe)).toBeCloseTo(h(chao, longe), 9);
      for (let k = 0; k <= 10; k++) expect(h(a, (L * k) / 10)).toBeGreaterThanOrEqual(h(chao, (L * k) / 10) - 1e-9);
    }
    const a = erguido(chao, L, c, c + 0.05 * L, 0.3);
    for (const s of [0, L / 2, L]) expect(h(a, s)).toBeCloseTo(h(chao, s) + 0.3, 9);
  });
});
