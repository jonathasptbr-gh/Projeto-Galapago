import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEITURA_PADRAO } from '../src/estilo_imagem';
import { FORCA_NITIDEZ, GLSL_NITIDEZ, LINHA_NITIDEZ, pedeFxaa } from '../src/nitidez';

describe('AC4: nitidez no passe final', () => {
  it('a força é a do operador: o RCAS cheio', () => {
    expect(FORCA_NITIDEZ).toBe(1);
  });

  it('a ALTA em 720p (1,75) tem FXAA; com 2 pixels por pixel CSS, não', () => {
    expect([1, 1.75, 2, 3].map(pedeFxaa)).toEqual([true, true, false, false]);
  });

  it('a linha entra logo depois da leitura da cena, e o Pixel/estilo2 recebem o passe sem ela', () => {
    const fonte = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
    // A leitura que o Pixel 1/3 e o estilo2 trocam continua única e intacta.
    expect(fonte.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(fonte).toMatch(/fxaa\(vUv\) : texture2D\(tScene, vUv\)\.rgb;\n\s*\$\{LINHA_NITIDEZ\}/);
    expect(fonte).toContain("fragmentShader.replace(LINHA_NITIDEZ, '')");
    // A força é zerada quando o material do passe não é o do Normal.
    expect(fonte).toContain('OTIM.nitidezFinal && this.quad.material === this.material ? FORCA_NITIDEZ : 0');
  });

  it('o RCAS usa só o que o passe final já declara', () => {
    expect(GLSL_NITIDEZ).toContain('uniform float uNitidez;');
    expect(GLSL_NITIDEZ).not.toMatch(/uniform sampler2D|uniform vec2 uResolution/);
    // O limite do FSR 1 (RCAS_LIMIT = 0,25 − 1/16).
    expect(GLSL_NITIDEZ).toContain('-0.1875');
    expect(LINHA_NITIDEZ).toContain('uNitidez > 0.0');
  });
});
