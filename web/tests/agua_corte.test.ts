import { describe, expect, it } from 'vitest';
import { atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { obstaculosNaAgua, obstaculosNoCorte } from '../src/sim/agua_fluidez';
import { FORMA_PEDRA } from '../src/sim/agua_corte';
import { compilar } from './apoio/shader';

/** A pedra e o tronco marcam a água pela seção na linha d'água. */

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

