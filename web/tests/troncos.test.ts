/** O TRONCO QUE SE ARRASTA (`sim/tronco_levado`): peso, como segue a boca, onde não passa e como se deita. Lugares sorteados por semente. */
import { describe, expect, it } from 'vitest';
import { eixoDaCaida, formasDeCaidas, ponteDeCaidas, type ItemCaida } from '../src/sim/caidas';
import { FORMA_CORTADA, PREFIXO_RECENTE } from '../src/sim/caidos_malha';
import { colisoresDaFlora } from '../src/sim/contato';
import { ESCALA_CAIDO } from '../src/sim/flora_plano';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { FICAM, apoiar, bateEm, chaveDoTronco, emCimaDe, itemEm, pesoDoTronco, pesoNaBoca, seguirABoca, varaDe, type Vara } from '../src/sim/tronco_levado';

const SEMENTES = [1, 7, 23, 42, 99, 314];
const { leva_kg: LEVA, maximo_kg: MAXIMO } = golpesDe('lobo').carrega!;
const tronco = (r: Rng, malha = 'Troncos_caidos_2', escala = 1): ItemCaida =>
  ({ tipo: 'tronco_caido', malha, x: r.range(-50, 50), y: 0, z: r.range(-50, 50), giro: r.range(0, Math.PI * 2), escala: [escala, escala, escala] });
const noPonto = (v: Vara, t: number) => ({ x: v.x + v.dx * v.L * t, z: v.z + v.dz * v.L * t });

describe('o peso', () => {
  it('os antigos pequenos ela leva; os maiores, a recente e a cortada, não', () => {
    const r = new Rng(1);
    for (const m of ['Troncos_caidos', 'Troncos_caidos_1', 'Troncos_caidos_2', 'Troncos_caidos_3']) {
      const s = ESCALA_CAIDO[m] ?? 1;
      expect(pesoDoTronco(tronco(r, m, 0.7 * s))).toBeLessThan(LEVA);
      expect(pesoDoTronco(tronco(r, m, 1.15 * s))).toBeGreaterThan(LEVA);
    }
    for (const m of [`${PREFIXO_RECENTE}_0`, FORMA_CORTADA]) expect(pesoNaBoca(tronco(r, m, 0.65), 0)).toBeGreaterThan(MAXIMO);
  });
  it('dobrar o tamanho pesa oito vezes', () => {
    const r = new Rng(2), a = tronco(r);
    expect(pesoDoTronco({ ...a, escala: [2, 2, 2] }) / pesoDoTronco(a)).toBeCloseTo(8, 5);
  });
});

describe('seguir a boca', () => {
  it.each(SEMENTES)('o ponto mordido vai na boca, a vara não estica, a ponta longa só segue e nunca entra no corpo; semente %i', (s) => {
    const r = new Rng(s);
    for (let caso = 0; caso < 12; caso++) {
      let v = varaDe(tronco(r));
      const t = r.next(), L = v.L, boca = noPonto(v, t);
      let rumo = r.range(0, Math.PI * 2);
      for (let k = 0; k < 1000; k++) {
        rumo += r.range(-0.03, 0.03);
        const dir = { x: Math.cos(rumo), z: Math.sin(rumo) };
        boca.x += dir.x * 0.03;
        boca.z += dir.z * 0.03;
        v = seguirABoca(v, t, boca, dir);
        const p = noPonto(v, t);
        expect(Math.hypot(p.x - boca.x, p.z - boca.z)).toBeLessThan(1e-9);
        expect(v.L).toBe(L);
        expect(Math.hypot(v.dx, v.dz)).toBeCloseTo(1, 9);
        const longe = noPonto(v, t < 0.5 ? 1 : 0), ang = Math.acos(Math.max(-1, Math.min(1, ((longe.x - boca.x) * -dir.x + (longe.z - boca.z) * -dir.z) / Math.hypot(longe.x - boca.x, longe.z - boca.z))));
        expect(ang).toBeGreaterThan(0.41);
      }
      // Depois de 30 m, ela vem atrás.
      const longe = noPonto(v, t < 0.5 ? 1 : 0);
      expect((longe.x - boca.x) * Math.cos(rumo) + (longe.z - boca.z) * Math.sin(rumo)).toBeLessThan(0);
    }
  });
});

describe('onde não passa', () => {
  it.each(SEMENTES)('não entra em árvore nem pedra, e da que já tocava sai; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 40; k++) {
      const v = varaDe(tronco(r)), t = r.next(), p = noPonto(v, t), lado = r.chance(0.5) ? 1 : -1, raio = 0.14, rb = r.range(0.1, 0.6);
      const em = (d: number) => ({ ax: p.x - v.dz * lado * d, az: p.z + v.dx * lado * d, bx: p.x - v.dz * lado * d, bz: p.z + v.dx * lado * d, raio: rb });
      const andar = (d: number): Vara => ({ ...v, x: v.x - v.dz * lado * d, z: v.z + v.dx * lado * d });
      const fora = em(raio + rb + 0.05);
      expect(bateEm(v, andar(0.02), raio, [fora])).toBe(false);
      expect(bateEm(v, andar(0.1), raio, [fora])).toBe(true);
      const dentro = em(raio + rb - 0.05);
      expect(bateEm(v, andar(0.02), raio, [dentro])).toBe(true);
      expect(bateEm(v, andar(-0.02), raio, [dentro])).toBe(false);
      // Atravessado no meio de outro tronco.
      const a = noPonto(v, 0.5);
      expect(bateEm(andar(3), v, raio, [{ ax: a.x - v.dz, az: a.z + v.dx, bx: a.x + v.dz, bz: a.z - v.dx, raio: 0.1 }])).toBe(true);
    }
  });
});

describe('deitar', () => {
  it.each(SEMENTES)('nenhum ponto do chão passa da linha dele, e ela encosta; parede não serve; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 40; k++) {
      const v = varaDe(tronco(r)), a = r.range(0.05, 0.25), f = r.range(0.5, 2), q = r.range(0, 6);
      const chao = (x: number, z: number): number => a * Math.sin(x * f + q) + a * Math.cos(z * f);
      const p = apoiar(v, chao)!;
      expect(p).not.toBeNull();
      let menor = Infinity;
      for (let i = 0; i < 10; i++) {
        const u = (v.L * i) / 9, folga = p.y + p.sobe * u - chao(v.x + v.dx * u, v.z + v.dz * u);
        expect(folga).toBeGreaterThan(-1e-9);
        menor = Math.min(menor, folga);
      }
      expect(menor).toBeLessThan(1e-9);
      expect(apoiar(v, (x, z) => 1.2 * ((x - v.x) * v.dx + (z - v.z) * v.dz))).toBeNull();
    }
  });
  it.each(SEMENTES)('o item no lugar novo tem o eixo da vara e a inclinação do apoio, e sobre o vão é ponte; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 20; k++) {
      const de = tronco(r), { L } = varaDe(de), ang = r.range(0, Math.PI * 2), sobe = r.range(-0.2, 0.2);
      const v: Vara = { x: r.range(-9, 9), z: r.range(-9, 9), dx: Math.cos(ang), dz: Math.sin(ang), L };
      const ao = (x: number, z: number): number => (x - v.x) * v.dx + (z - v.z) * v.dz;
      // Uma vala de 1,2 m no meio dele.
      const chao = (x: number, z: number): number => (Math.abs(ao(x, z) - L / 2) < 0.6 ? -1 : 0) + sobe * ao(x, z);
      const a = apoiar(v, chao)!, it = itemEm(de, v, a), e = eixoDaCaida(it), [f] = formasDeCaidas([it]);
      expect(a.sobe).toBeCloseTo(sobe, 6);
      expect([it.x, it.z, e.dx, e.dz]).toEqual([v.x, v.z, expect.closeTo(v.dx, 9), expect.closeTo(v.dz, 9)]);
      expect((f.y1 - f.y0) / e.horiz).toBeCloseTo(sobe, 5);
      const mx = v.x + v.dx * L / 2, mz = v.z + v.dz * L / 2;
      expect(ponteDeCaidas([f], mx, mz, chao, () => 0)).not.toBeNull();
      expect(ponteDeCaidas([f], mx, mz, (x, z) => sobe * ao(x, z), () => 0)).toBeNull();
      expect(emCimaDe(f, mx, mz, 0)).toBe(true);
    }
  });
});

it('as listas da janela perdem só o que saiu', () => {
  const r = new Rng(3), itens = Array.from({ length: 12 }, (_, k) => tronco(r, k % 2 ? 'Troncos_caidos_2' : 'Troncos_caidos_1'));
  const fora = new Set([chaveDoTronco(itens[3].x, itens[3].z)]), resto = itens.filter((_, k) => k !== 3);
  expect(formasDeCaidas(itens).filter((f) => FICAM.formas(f, fora))).toEqual(formasDeCaidas(resto));
  expect(colisoresDaFlora(itens).filter((c) => FICAM.colisores(c, fora))).toEqual(colisoresDaFlora(resto));
});
