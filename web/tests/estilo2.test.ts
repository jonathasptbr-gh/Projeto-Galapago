import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { LEITURA_FUNDO, LEITURA_PADRAO, trocarUma } from '../src/estilo_imagem';
import { Estilo2, fragmentoXbr } from '../src/estilo2';
import { LEITURA_XBR, LINHA_BRUMA, PALETA, etapasPintura, fragmentoFinalPintura, fragmentoPintura } from '../src/estilo_pintura';
import type { GanchoEstiloImagem, Pipeline } from '../src/render';

describe('ESTILO2: trechos de shader', () => {
  const render = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
  const base = `varying vec2 vUv;\nconst vec3 LUMA = vec3(1.0);\nvoid main(){ ${LEITURA_FUNDO} ${LEITURA_PADRAO}\n  gl_FragColor = vec4(srgb, 1.0);\n}`;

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

  it('no passe final de verdade, nada usa o vUv antes de o alvo pequeno o declarar', () => {
    const daqui = render.indexOf(`void main() {\n          ${LEITURA_FUNDO}`);
    expect(daqui).toBeGreaterThan(0);
    const f = fragmentoXbr(`varying vec2 vUv;\n${render.slice(daqui, render.indexOf('gl_FragColor = vec4(srgb, 1.0);'))}`);
    const corpo = f.slice(f.indexOf('vec2 texelCont'));
    expect(corpo.search(/\bvUv\b/)).toBe(corpo.indexOf('vec2 vUv = ') + 5);
    expect(f.slice(0, f.indexOf('vec2 texelCont'))).not.toMatch(/\bvUv\b/);
  });

  it('trocarUma: exata, uma ocorrência só', () => {
    expect(trocarUma('a X b', 'X', 'Y')).toBe('a Y b');
    expect(() => trocarUma('nada', 'X', 'Y')).toThrow();
    expect(() => trocarUma('X X', 'X', 'Y')).toThrow();
  });
});

describe('AC11a: pintura', () => {
  const render = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
  const base = `varying vec2 vUv;\nconst vec3 LUMA = vec3(1.0);\nvoid main() { ${LEITURA_FUNDO} ${LEITURA_PADRAO}\n  ${LINHA_BRUMA}\n  gl_FragColor = vec4(srgb, 1.0);\n}`;

  it('a linha da bruma lisa existe uma vez no render.ts', () => {
    expect(render.split(LINHA_BRUMA).length - 1).toBe(1);
  });

  it('passe final: xBR lendo o alvo pintado, sem a bruma lisa', () => {
    const f = fragmentoFinalPintura(base);
    expect(f).toContain('uniform sampler2D tPintura;');
    expect(f).toContain('texture2D(tPintura, (e + vec2(dx, dy) + 0.5) / uResolution)');
    expect(f).not.toContain(LEITURA_XBR);
    expect(f).not.toContain(LINHA_BRUMA);
    expect(f).toContain('float bruma = 0.0;');
  });

  it('sair do Artístico solta o alvo da pintura; voltar faz outro com os mesmos materiais', () => {
    const cena = new THREE.WebGLRenderTarget(240, 520);
    const p = {
      uniforms: {} as Record<string, THREE.IUniform>,
      fragmentoFinal: base,
      instalarEstilo: vi.fn((g: GanchoEstiloImagem | null) => g?.aoRedimensionar(cena)),
    };
    const estilo = new Estilo2(p as unknown as Pipeline, new THREE.Vector3());
    const alvo = (): THREE.Texture | null => p.uniforms.tPintura.value as THREE.Texture | null;
    const soltar = vi.spyOn(THREE.RenderTarget.prototype, 'dispose');
    estilo.usar('pintura');
    const material = estilo.pintura!.material;
    const primeiro = alvo();
    expect(primeiro).not.toBeNull();
    estilo.usar('normal');
    expect(alvo()).toBeNull();
    expect(soltar).toHaveBeenCalledTimes(1);
    estilo.usar('normal');
    expect(soltar).toHaveBeenCalledTimes(1);
    estilo.usar('pintura');
    expect(alvo()).not.toBeNull();
    expect(alvo()).not.toBe(primeiro);
    expect(estilo.pintura!.material).toBe(material);
    expect(p.instalarEstilo.mock.lastCall![0]!.material).toBe(material);
    soltar.mockRestore();
  });

  it('paleta própria: rampas do fundo ao claro, sem rosa nem magenta', () => {
    for (const [nome, rampa] of Object.entries(PALETA)) {
      const luma = rampa.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
      for (let i = 1; i < luma.length; i++) expect(luma[i], `${nome} ${i}`).toBeGreaterThan(luma[i - 1]);
      for (const [r, g, b] of rampa) expect(r > g && b > g, `${nome} ${r},${g},${b}`).toBe(false);
    }
    // Copa e chão bem separados no meio da rampa (a massa da copa sai do campo).
    const dif = PALETA.copa[2].map((x, i) => Math.abs(x - PALETA.chao[2][i]));
    expect(Math.max(...dif)).toBeGreaterThan(0.15);
  });

  it('passe da pintura: raio no programa, preso em 1–3', () => {
    expect(fragmentoPintura(2)).toContain('#define RAIO 2');
    expect(fragmentoPintura(9)).toContain('#define RAIO 3');
    expect(fragmentoPintura(0)).toContain('#define RAIO 1');
  });

  it('sem rosa: a sombra fria nunca sobe o vermelho e a luz quente nunca sobe o azul', () => {
    const f = fragmentoPintura(2);
    const vetor = (nome: string) => {
      const m = f.match(new RegExp(`const vec3 ${nome} = vec3\\(([^)]*)\\) / ([0-9.]+);`));
      expect(m).not.toBeNull();
      const [r, g, b] = m![1].split(',').map(Number);
      const k = Number(m![2]);
      return { r: r / k, g: g / k, b: b / k, luma: (0.2126 * r + 0.7152 * g + 0.0722 * b) / k };
    };
    const frio = vetor('FRIO');
    const quente = vetor('QUENTE');
    const longe = vetor('LONGE');
    for (const v of [frio, quente, longe]) expect(v.luma).toBeCloseTo(1, 2);
    expect(frio.r).toBeLessThan(1);
    expect(frio.b).toBeGreaterThan(frio.g);
    expect(quente.b).toBeLessThan(1);
    expect(quente.r).toBeGreaterThan(quente.g);
    // Magenta = vermelho e azul acima do verde: nenhum dos três é.
    for (const v of [frio, quente, longe]) expect(v.r > v.g && v.b > v.g).toBe(false);
  });
});

describe('AC11a: etapa da GPU', () => {
  it('sem a pintura ligada, nenhuma etapa a mais', () => {
    expect(etapasPintura({ estiloImagem: null } as unknown as Pipeline)).toEqual([]);
  });
});
