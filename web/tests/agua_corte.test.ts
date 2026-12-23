import { describe, expect, it } from 'vitest';
import { atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { rotuloPedraFundura } from '../src/testes_versao';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { obstaculosNaAgua, obstaculosNoCorte } from '../src/sim/agua_fluidez';
import { FORMA_PEDRA } from '../src/sim/agua_corte';
import { encontroRioLago, pedraPorFundura, type Capsula } from '../src/sim/agua_esteira';
import { compilar } from './apoio/shader';

/** A pedra e o tronco marcam a água pela seção na linha d'água; e os lugares dos botões das pedras. */

const ALTURA_PEDRA = FORMA_PEDRA.Rochas.alto;
type V4 = { x: number; y: number; z: number; w: number };
const lago = (nivel: number) => (): unknown => ({ nivel });

describe('a seção na linha d\'água', () => {
  it('a pedra meio afundada manda a seção ao shader: círculo menor e a força no tamanho da direção', () => {
    const { uniforms: u } = compilar(materialAguaRasa());
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 3, z: -2, escala: [s, s, s], giro: 0 };
    const [inteira] = obstaculosNaAgua([{ ...pedra, y: 0.01 }], lago(0));
    const [meia] = obstaculosNaAgua([{ ...pedra, y: -0.75 * H }], lago(0));
    expect(meia.cap!.r).toBeCloseTo(inteira.cap!.r * Math.sqrt(1 - 0.75 ** 2), 6);
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosNoCorte([inteira, meia]) });
    const seg = u.uAguaObstSeg.value as V4[], fl = u.uAguaObstFlu.value as V4[];
    expect(u.uAguaObstN.value).toBe(2);
    expect(fl[1].w).toBeCloseTo(meia.cap!.r, 10);
    expect(fl[1].w).toBeLessThan(0.7 * inteira.cap!.r);
    expect(seg[1]).toMatchObject({ x: meia.cap!.ax, y: meia.cap!.az, z: meia.cap!.bx, w: meia.cap!.bz });
    expect(Math.hypot(fl[0].x, fl[0].y)).toBeCloseTo(1, 6);
    expect(Math.hypot(fl[1].x, fl[1].y)).toBeCloseTo(meia.forca!, 6);
  });

  it('submersa, ou quase, não vai ao shader', () => {
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [s, s, s], giro: 0 };
    const raso = obstaculosNaAgua([{ ...pedra, y: -H - 0.02 }], lago(0));
    expect(raso).toHaveLength(1);
    expect(raso[0].fervura).toBeGreaterThan(0);
    expect(obstaculosNoCorte(raso)).toEqual([]);
    const fundo = obstaculosNaAgua([{ ...pedra, y: -H - 2 }], lago(0));
    expect(obstaculosNoCorte(fundo)).toEqual([]);
    const { uniforms: u } = compilar(materialAguaRasa());
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosNoCorte(raso) });
    expect(u.uAguaObstN.value).toBe(0);
    const [encosta] = obstaculosNaAgua([{ ...pedra, y: -H + 0.01 }], lago(0));
    expect(encosta.forca!).toBeLessThan(0.2);
    expect(obstaculosNoCorte([encosta])).toEqual([]);
  });

  it('tronco inclinado: o contorno só no trecho que cruza a água; o ponto da escolha é o meio da seção', () => {
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', giro: 0, x: 0, z: 0, escala: [1, 1, 1], y: 0.3, inclina: [0.35, 1, 0] };
    const agua = (x: number): unknown => (x > 1 ? { nivel: 0 } : null);
    const [o] = obstaculosNoCorte(obstaculosNaAgua([tronco], agua));
    const c = o.cap;
    const tg = Math.tan(0.35);
    expect(c.ax).toBeGreaterThan(0.3 / tg);
    expect(c.bx).toBeLessThan(0.86 / tg);
    expect(o.x).toBeCloseTo((c.ax + c.bx) / 2, 10);
  });
});

describe('lugares das pedras', () => {
  it('pedraPorFundura: a meia (força perto de 0,5) e a submersa (maior fervura); céu aberto vence', () => {
    const cap: Capsula = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.3 };
    const lista = [
      { cap, pedra: true, forca: 0.95 },
      { cap, pedra: true, forca: 0.45 },
      { cap: { ...cap, ax: 9, bx: 9 }, pedra: true, forca: 0.7 },
      { cap, pedra: true, fervura: 0.3 },
      { cap, pedra: false, forca: 0.5 },
    ];
    expect(pedraPorFundura(lista, 'meia')).toBe(lista[1]);
    expect(pedraPorFundura(lista, 'meia', (x) => x > 5)).toBe(lista[2]);
    expect(pedraPorFundura(lista, 'submersa')).toBe(lista[3]);
    expect(pedraPorFundura([lista[0]], 'submersa')).toBeNull();
    expect(rotuloPedraFundura('meia', 0.36)).toBe("LEVAR À PEDRA MEIO AFUNDADA: 36% FORA D'ÁGUA");
  });

  it('encontroRioLago: o lago mais perto a até 4 u de um rio; o turvo só sem claro; nenhum = null', () => {
    // Rio em x ≥ 10 (z ∈ [0, 4]); lago claro em 0 < x ≤ 7 (z ∈ [−6, 6]).
    const agua = (x: number, z: number): { tipo: 'lago' | 'rio'; turvo?: number } | null =>
      x >= 10 && z >= 0 && z <= 4 ? { tipo: 'rio' } : x <= 7 && x > 0 && z >= -6 && z <= 6 ? { tipo: 'lago' } : null;
    const r = encontroRioLago(agua, 0, 0, 20)!;
    expect(r.lago[0]).toBeGreaterThanOrEqual(6);
    expect(Math.hypot(r.rio[0] - r.lago[0], r.rio[1] - r.lago[1])).toBeLessThanOrEqual(4);
    expect(agua(...r.rio)!.tipo).toBe('rio');
    // Só turvo junto ao rio: serve.
    const turvo = (x: number, z: number) => (x >= 10 && z >= 0 && z <= 4 ? { tipo: 'rio' as const } : x <= 7 && x > 5 && Math.abs(z) < 6 ? { tipo: 'lago' as const, turvo: 1 } : null);
    expect(encontroRioLago(turvo, 0, 0, 20)?.lago[0]).toBeGreaterThan(5);
    // Rio em x ≥ 10 (z ∈ [0, 14]); turvo perto (z ∈ [0, 4], ~7 u) e claro longe (z ∈ [10, 14], ~13 u), os dois junto ao rio: vence o claro.
    const dois = (x: number, z: number): { tipo: 'lago' | 'rio'; turvo?: number } | null =>
      x >= 10 && z >= 0 && z <= 14 ? { tipo: 'rio' } : x > 5 && x <= 8 && z >= 0 && z <= 4 ? { tipo: 'lago', turvo: 1 }
        : x > 5 && x <= 8 && z >= 10 && z <= 14 ? { tipo: 'lago' } : null;
    const claro = encontroRioLago(dois, 0, 0, 20)!;
    expect(claro.lago[1]).toBeGreaterThanOrEqual(10);
    expect(dois(...claro.lago)!.turvo ?? 0).toBe(0);
    expect(encontroRioLago(() => ({ tipo: 'lago' }), 0, 0, 10)).toBeNull();
  });

  it('encontroRioLago no mapa real (semente do mundo 20261130): há encontro a ≤ 120 m de (10,5; −78,5)', () => {
    const r = encontroRioLago((x, z) => aguaFixaEm(x, z, 20261130), 10.5, -78.5)!;
    expect(r).not.toBeNull();
    expect(Math.hypot(r.lago[0] - 10.5, r.lago[1] + 78.5)).toBeLessThanOrEqual(120);
    expect(aguaFixaEm(...r.lago, 20261130)?.tipo).toBe('lago');
    expect(aguaFixaEm(...r.rio, 20261130)?.tipo).toBe('rio');
  });
});
