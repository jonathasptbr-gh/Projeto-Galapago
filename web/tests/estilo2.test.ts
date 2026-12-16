import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEITURA_PADRAO } from '../src/estilo_imagem';
import { ESTILO2_INICIAL, fragmentoXbr, trocarUma } from '../src/estilo2';
import { ESTILOS2, estilo2DaUrl } from '../src/sim/estilo2';

describe('estudo ESTILO2: parâmetro do endereço', () => {
  it('sem ?estilo2= o estudo fica desligado (nada compila)', () => {
    expect(estilo2DaUrl('')).toBeNull();
    expect(estilo2DaUrl('?semente=42&debug=1')).toBeNull();
    // Nos testes não há `location`: desligado.
    expect(ESTILO2_INICIAL).toBeNull();
  });

  it('cada nome conhecido volta igual; desconhecido liga o estudo no Normal', () => {
    for (const n of ESTILOS2) expect(estilo2DaUrl(`?estilo2=${n}`)).toBe(n);
    expect(estilo2DaUrl('?estilo2=')).toBe('normal');
    expect(estilo2DaUrl('?estilo2=pixel9')).toBe('normal');
  });

  it('só o xBR e o Normal sobraram (aquarela e chão pintado descartados)', () => {
    expect([...ESTILOS2]).toEqual(['normal', 'xbr']);
    expect(estilo2DaUrl('?estilo2=aquarela')).toBe('normal');
    expect(estilo2DaUrl('?estilo2=chao')).toBe('normal');
  });
});

describe('estudo ESTILO2: trechos de shader', () => {
  const render = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
  const base = `varying vec2 vUv;\nconst vec3 LUMA = vec3(1.0);\nvoid main(){ ${LEITURA_PADRAO}\n  gl_FragColor = vec4(srgb, 1.0);\n}`;

  it('as âncoras do passe final existem uma vez no render.ts', () => {
    expect(render.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(render.split('gl_FragColor = vec4(srgb, 1.0);').length - 1).toBe(1);
  });

  it('xBR: troca a leitura pela ampliação e mantém o centro do texel para névoa e feixes', () => {
    const f = fragmentoXbr(base.replace('void main(){', 'void main() {'));
    expect(f).toContain('vec3 col = xbr(texelCont);');
    expect(f).toContain('vec2 vUv = (texelPx + 0.5) / uResolution;');
    expect(f).not.toContain(LEITURA_PADRAO);
  });

  it('trocarUma: exata, uma ocorrência só', () => {
    expect(trocarUma('a X b', 'X', 'Y')).toBe('a Y b');
    expect(() => trocarUma('nada', 'X', 'Y')).toThrow();
    expect(() => trocarUma('X X', 'X', 'Y')).toThrow();
  });
});
