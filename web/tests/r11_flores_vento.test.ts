import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GLSL_FLOR_VENTO, PORTE_FLOR, balancoDaFlor, faseDaFlor, ritmoDaFlor, soproNaFlor,
} from '../src/sim/flor_vento';
import { PORTES, balancoDaPonta } from '../src/sim/vento_porte';
import { SOPRO_PONTA_TETO, SOPRO_VIDA_ARVORE, dadosDoSopro, soproNaPonta } from '../src/sim/sopro';
import { lerGrama } from '../src/sim/vegetacao';
import superficie from '../src/data/superficie.json';
import { GLSL_RASTEIRA_VENTO } from '../src/cenario_vivo_view';
import { FLORES_VENTO, definirFloresNoVento, uFloresNoVento } from '../src/flores_vento_view';

const A = { x: 10, y: 10 };
const B = { x: 13, y: 10 };
function sopro(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, A, B, idade, 2.2);
  return d;
}
/** A série (passo 1/60 s) do deslocamento z da ponta de uma flor de `h` m a `r` m da linha do bote. */
function serie(h: number, r: number, f = (d: Float32Array, x: number, z: number) => soproNaFlor(d, x, z, h).z): number[] {
  const v: number[] = [];
  for (let t = 0; t < SOPRO_VIDA_ARVORE + 0.2; t += 1 / 60) v.push(f(sopro(t), 11.5, 10 + r));
  return v;
}

describe('R11 — flores no vento', () => {
  it('a flor balança com a amplitude e o ritmo do capim da mesma altura, no mesmo ponto', () => {
    expect(PORTE_FLOR).toBe(PORTES.capim);
    // A cerda da grama anda uVentoAmp (o `vento` da grama) × h: o mesmo da flor.
    expect(lerGrama((superficie as { visual: unknown }).visual).vento).toBeCloseTo(PORTE_FLOR.flexivel, 6);
    for (const h of [0.08, 0.14, 0.27, 0.4]) {
      expect(ritmoDaFlor(h)).toBeCloseTo(PORTES.capim.ritmo / Math.sqrt(h), 9);
      for (const [x, z] of [[3, 7], [41.2, -5.5]]) {
        for (const t of [0, 0.4, 1.3, 7.9]) {
          for (const [forca, rajada, brisa] of [[0.2, 0, 0.8], [0.6, 0.9, -0.3], [1.8, 0.4, 1.2]]) {
            const grama = balancoDaPonta(PORTES.capim, h, forca, t, x, faseDaFlor(x, z), rajada, brisa, z);
            expect(balancoDaFlor(h, forca, t, x, z, x, rajada, brisa, z)).toBe(grama);
          }
        }
      }
    }
    // Lei da altura: a flor baixa anda menos e mais rápido que a alta.
    expect(ritmoDaFlor(0.14)).toBeGreaterThan(ritmoDaFlor(0.4));
    expect(Math.abs(balancoDaFlor(0.14, 0.6, 1, 0, 0, 0, 1))).toBeLessThan(Math.abs(balancoDaFlor(0.4, 0.6, 1, 0, 0, 0, 1)));
  });

  it('o shader da flor repete a conta do capim (mesmo porte, mesma fase)', () => {
    expect(GLSL_FLOR_VENTO).toContain(`${PORTES.capim.flexivel.toFixed(3)} * fh * ventoPorte(p, p.x * 0.45 + p.y * 0.33, ${PORTES.capim.ritmo.toFixed(3)} / sqrt(max(fh, 0.050)), fh)`);
    const grama = readFileSync(new URL('../src/grama_view.ts', import.meta.url), 'utf8');
    // A cerda usa a mesma fase (x·0,45 + z·0,33) e a flor da grama passa pela conta do R11.
    expect(grama).toContain('gramaBase.x * 0.45 + gramaBase.z * 0.33');
    expect(grama).toContain('float florVento = ventoFlor(florMundo, florH);');
    expect(grama).toContain('soproFlor(florMundo, florH) : soproPonta(florMundo, florH)');
    expect(GLSL_RASTEIRA_VENTO).toContain('florEmpurra(rasteiraBase.xz, rasteiraH) * (uFloresNoVento * rasteiraPeso)');
  });

  it('no sopro do bote a flor curva pela mola (sem salto) e volta', () => {
    for (const h of [0.14, 0.27]) {
      for (const r of [1, 2.5, 4]) {
        const v = serie(h, r);
        const pico = Math.max(...v.map(Math.abs));
        expect(pico, `h ${h} r ${r}`).toBeGreaterThan(0.02 * h);
        expect(pico).toBeLessThanOrEqual(SOPRO_PONTA_TETO * h + 1e-9);
        // Começa parada.
        expect(Math.abs(v[0]) + Math.abs(v[1])).toBeLessThan(1e-3 * pico + 1e-9);
        // Sem salto: nenhum quadro anda mais que 15 % do pico; a subida leva ≥ 0,15 s.
        let passo = 0;
        for (let i = 1; i < v.length; i++) passo = Math.max(passo, Math.abs(v[i] - v[i - 1]));
        expect(passo / pico, `h ${h} r ${r}`).toBeLessThan(0.15);
        const i10 = v.findIndex((x) => Math.abs(x) >= 0.1 * pico);
        const iP = v.findIndex((x) => Math.abs(x) === pico);
        expect((iP - i10) / 60, `h ${h} r ${r}`).toBeGreaterThan(0.15);
        // Volta: um pouco do outro lado, e assenta.
        const volta = Math.min(...v);
        expect(volta).toBeLessThan(0);
        expect(volta).toBeGreaterThan(-0.5 * pico);
        expect(Math.abs(v[v.length - 1])).toBeLessThan(0.05 * pico);
        // O pico da flor vem depois da crista que passa pelo capim (o tempinho).
        const g = serie(h, r, (d, x, z) => soproNaPonta(d, x, z, h).z);
        const iG = g.findIndex((x) => Math.abs(x) === Math.max(...g.map(Math.abs)));
        expect(iP).toBeGreaterThan(iG);
      }
    }
  });

  it('OFF não move', () => {
    const v = serie(0.2, 2, (d, x, z) => soproNaFlor(d, x, z, 0.2, false).z);
    expect(v.every((x) => x === 0)).toBe(true);
    definirFloresNoVento(false);
    expect(uFloresNoVento.value).toBe(0);
    expect(FLORES_VENTO.ligado).toBe(false);
    definirFloresNoVento(true);
    expect(uFloresNoVento.value).toBe(1);
  });
});
