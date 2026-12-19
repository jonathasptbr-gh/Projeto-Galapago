import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLSL_FLOR_VENTO, PORTE_FLOR } from '../src/sim/flor_vento';
import { PORTES } from '../src/sim/vento_porte';
import { lerGrama } from '../src/sim/vegetacao';
import superficie from '../src/data/superficie.json';
import { GLSL_RASTEIRA_VENTO } from '../src/cenario_vivo_view';

describe('R11 — flores no vento', () => {
  it('a flor balança com a amplitude do capim da mesma altura', () => {
    expect(PORTE_FLOR).toBe(PORTES.capim);
    // A cerda da grama anda uVentoAmp (o `vento` da grama) × h: o mesmo da flor.
    expect(lerGrama((superficie as { visual: unknown }).visual).vento).toBeCloseTo(PORTE_FLOR.flexivel, 6);
  });

  it('o shader da flor repete a conta do capim (mesmo porte, mesma fase)', () => {
    expect(GLSL_FLOR_VENTO).toContain(`${PORTES.capim.flexivel.toFixed(3)} * fh * ventoPorte(p, p.x * 0.45 + p.y * 0.33, ${PORTES.capim.ritmo.toFixed(3)} / sqrt(max(fh, 0.050)), fh)`);
    const grama = readFileSync(new URL('../src/grama_view.ts', import.meta.url), 'utf8');
    // A cerda usa a mesma fase (x·0,45 + z·0,33) e a flor da grama passa pela conta do R11.
    expect(grama).toContain('gramaBase.x * 0.45 + gramaBase.z * 0.33');
    expect(grama).toContain('float florVento = ventoFlor(florMundo, florH);');
    expect(grama).toContain('vec2 florSopro = soproFlor(florMundo, florH);');
    expect(GLSL_RASTEIRA_VENTO).toContain('florEmpurra(rasteiraBase.xz, rasteiraH) * rasteiraPeso');
  });
});
